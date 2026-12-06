/// <reference types="google.maps" />
import { useEffect, useRef, useState } from "react";
import { MarkerClusterer, type Marker } from "@googlemaps/markerclusterer";
import { listingPriceDisplay } from "@/lib/marketplace-presentation";
import { loadGoogleMaps } from "@/lib/googleMaps";
import {MAX_SEARCH_AREA_POINTS,validAreaPolygon,createSearchArea} from "@/lib/search-area";

export type MapBounds = { north: number; south: number; east: number; west: number };
export type MapPoint = { lat: number; lng: number };

type Listing = {
  id: string;
  slug: string;
  title: string;
  city: string | null;
  price: number | null;
  currency: string;
  price_qualifier?:string|null;
  latitude?: number | null;
  longitude?: number | null;
  postcode?: string | null;
};

export function GoogleListingsMap({
  listings,
  onMarkerClick,
  activeId,
  onHoverListing,
  onSearchArea,
  onPolygonChange,
  polygon,
  searchBounds,
}: {
  listings: Listing[];
  onMarkerClick?: (l: Listing) => void;
  /** Listing currently hovered in the results list — its pin is highlighted. */
  activeId?: string | null;
  onHoverListing?: (id: string | null) => void;
  /** Called with the visible viewport when the user taps "Search this area". */
  onSearchArea?: (bounds: MapBounds) => void;
  /** Called when the user finishes (or clears) a draw-a-search shape. */
  onPolygonChange?: (path: MapPoint[] | null) => void;
  polygon?: MapPoint[] | null;
  searchBounds?:MapBounds|null;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const mapRef = useRef<google.maps.Map | null>(null);
  const markersRef = useRef<Map<string, google.maps.Marker>>(new Map());
  const clustererRef = useRef<MarkerClusterer | null>(null);
  const infoRef = useRef<google.maps.InfoWindow | null>(null);
  const drawingRef = useRef<google.maps.Polyline | null>(null);
  const shapeRef = useRef<google.maps.Polygon | null>(null);
  const listenersRef = useRef<google.maps.MapsEventListener[]>([]);
  const markerClickRef = useRef(onMarkerClick);
  const hoverRef = useRef(onHoverListing);
  const polygonChangeRef = useRef(onPolygonChange);
  const [err, setErr] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [drawing, setDrawing] = useState(false);
  const [moved, setMoved] = useState(false);
  const [points,setPoints]=useState<MapPoint[]>([]);
  const [drawError,setDrawError]=useState("");
  const areaRef=useRef({polygon,searchBounds});areaRef.current={polygon,searchBounds};
  const savedBoundsRef=useRef<google.maps.Rectangle|null>(null);

  markerClickRef.current = onMarkerClick;
  hoverRef.current = onHoverListing;
  polygonChangeRef.current = onPolygonChange;

  // --- Map init + markers -------------------------------------------------
  useEffect(() => {
    let cancelled = false;
    const withGeo = listings.filter(l=>typeof l.latitude==="number"&&typeof l.longitude==="number"&&Number.isFinite(l.latitude)&&Number.isFinite(l.longitude)&&Math.abs(l.latitude)<=90&&Math.abs(l.longitude)<=180);
    loadGoogleMaps()
      .then(() => {
        if (cancelled || !ref.current || !window.google) return;
        if (!mapRef.current) {
          mapRef.current = new google.maps.Map(ref.current, {
            center: { lat: 54.5, lng: -2.5 },
            zoom: 6,
            mapTypeControl: false,
            streetViewControl: true,
            fullscreenControl: true,
            clickableIcons: false,
            gestureHandling: "cooperative",
          });
          infoRef.current = new google.maps.InfoWindow();
          mapRef.current.addListener("dragend", () => setMoved(true));
          mapRef.current.addListener("zoom_changed", () => setMoved(true));
        }
        setReady(true);

        clustererRef.current?.clearMarkers();
        markersRef.current.forEach((m) => m.setMap(null));
        markersRef.current = new Map();

        const bounds = new google.maps.LatLngBounds();
        const created: Marker[] = [];
        withGeo.forEach((l) => {
          const pos = { lat: Number(l.latitude), lng: Number(l.longitude) };
          const price=listingPriceDisplay(l);
          const m = new google.maps.Marker({
            position: pos,
            title: l.title,
            icon: pinIcon(false),
            label: price.amount!==null
              ? {
                  text: priceShort(price.amount, price.currency??""),
                  className: "gabley-pin",
                  color: "#fff",
                  fontSize: "11px",
                  fontWeight: "600",
                }
              : undefined,
          });
          m.addListener("click", () => {
            const html = `<div style="font-family:inherit;max-width:220px"><div style="font-weight:600;font-size:13px;margin-bottom:2px">${escapeHtml(l.title)}</div><div style="font-size:11px;color:#666">${escapeHtml(l.city ?? "")}</div><div style="font-weight:700;color:#0a7d49;margin-top:4px">${escapeHtml(price.text)}</div><a href="/marketplace/${encodeURIComponent(l.slug)}" style="display:inline-block;margin-top:6px;font-size:12px;color:#2563eb">View listing →</a></div>`;
            infoRef.current!.setContent(html);
            infoRef.current!.open({ anchor: m, map: mapRef.current! });
            markerClickRef.current?.(l);
          });
          m.addListener("mouseover", () => hoverRef.current?.(l.id));
          m.addListener("mouseout", () => hoverRef.current?.(null));
          markersRef.current.set(l.id, m);
          created.push(m);
          bounds.extend(pos);
        });

        if (!clustererRef.current) {
          clustererRef.current = new MarkerClusterer({ map: mapRef.current, markers: created });
        } else {
          clustererRef.current.addMarkers(created);
        }

        if(areaRef.current.polygon||areaRef.current.searchBounds){/* preserve applied area rather than refit to each page */}
        else if (withGeo.length === 1) {
          mapRef.current.setCenter(bounds.getCenter());
          mapRef.current.setZoom(14);
        } else if (withGeo.length > 1) {
          mapRef.current.fitBounds(bounds, 48);
        }
        setMoved(false);
      })
      .catch((e) => setErr(e.message));
    return () => {
      cancelled = true;
    };
  }, [listings]);

  // --- Hover highlight ----------------------------------------------------
  useEffect(() => {
    markersRef.current.forEach((m, id) => {
      const active = id === activeId;
      m.setIcon(pinIcon(active));
      m.setZIndex(active ? 999 : undefined);
    });
  }, [activeId]);

  // Click/tap vertices rather than relying on desktop mouse dragging.
  useEffect(()=>{
    const instance=mapRef.current;
    if(!ready||!instance||!drawing)return;
    const listener=instance.addListener("click",(event:google.maps.MapMouseEvent)=>{
      if(!event.latLng)return;
      const next={lat:event.latLng.lat(),lng:event.latLng.lng()};
      setPoints(previous=>previous.length>=MAX_SEARCH_AREA_POINTS?previous:[...previous,next]);
      setDrawError("");
    });
    return()=>listener.remove();
  },[drawing,ready]);
  useEffect(()=>{
    drawingRef.current?.setMap(null);drawingRef.current=null;
    if(!drawing||!ready||!mapRef.current)return;
    drawingRef.current=new google.maps.Polyline({map:mapRef.current,path:points,strokeColor:"#0a7d49",strokeWeight:3,clickable:false});
    return()=>{drawingRef.current?.setMap(null);drawingRef.current=null;};
  },[points,drawing,ready]);
  useEffect(()=>{
    const instance=mapRef.current;
    if(!ready||!instance)return;
    shapeRef.current?.setMap(null);shapeRef.current=null;
    savedBoundsRef.current?.setMap(null);savedBoundsRef.current=null;
    if(polygon?.length){
      shapeRef.current=new google.maps.Polygon({map:instance,paths:polygon,strokeColor:"#0a7d49",strokeWeight:2,fillColor:"#0a7d49",fillOpacity:.1,clickable:false});
      const bounds=new google.maps.LatLngBounds();polygon.forEach(point=>bounds.extend(point));instance.fitBounds(bounds,32);
    }else if(searchBounds){
      savedBoundsRef.current=new google.maps.Rectangle({map:instance,bounds:searchBounds,strokeColor:"#0a7d49",strokeWeight:2,fillColor:"#0a7d49",fillOpacity:.08,clickable:false});
      instance.fitBounds(searchBounds,32);
    }
    setMoved(false);
    return()=>{shapeRef.current?.setMap(null);savedBoundsRef.current?.setMap(null);shapeRef.current=null;savedBoundsRef.current=null;};
  },[ready,polygon,searchBounds]);
  function finishDraw(){
    try{
      if(!validAreaPolygon(points))throw new Error("Choose 3–64 distinct points forming a non-overlapping boundary.");
      const area=createSearchArea({kind:"polygon",points});
      if(area.kind!=="polygon")return;
      polygonChangeRef.current?.(area.points);setDrawing(false);setPoints([]);setDrawError("");
    }catch(e){setDrawError(e instanceof Error?e.message:"Invalid shape.");}
  }

  if (err) {
    return (
      <div className="w-full h-full flex items-center justify-center text-sm text-muted-foreground p-4 text-center">
        {err}
      </div>
    );
  }

  return (
    <div className="relative w-full h-full">
      <div ref={ref} className="w-full h-full" />

      {ready && (onPolygonChange || onSearchArea) && (
        <div className="pointer-events-none absolute inset-x-0 top-3 flex flex-wrap items-center justify-center gap-2 px-3">
          {onPolygonChange&&(drawing?<div className="pointer-events-auto max-w-full space-y-2 rounded-xl border bg-card p-2 shadow-lg"><p className="px-1 text-xs">Tap the map to add corners ({points.length}/{MAX_SEARCH_AREA_POINTS})</p><div className="flex flex-wrap gap-1"><button type="button" className="min-h-11 rounded-md bg-primary px-3 text-xs text-primary-foreground" disabled={points.length<3} onClick={finishDraw}>Finish area</button><button type="button" className="min-h-11 rounded-md border px-3 text-xs" disabled={!points.length} onClick={()=>{setPoints(p=>p.slice(0,-1));setDrawError("");}}>Undo</button><button type="button" className="min-h-11 rounded-md border px-3 text-xs" onClick={()=>{setDrawing(false);setPoints([]);setDrawError("");}}>Cancel</button></div>{drawError&&<p role="alert" className="text-xs text-destructive">{drawError}</p>}</div>:<button type="button" className="pointer-events-auto min-h-11 rounded-full border bg-card px-3 text-xs font-semibold shadow-lg" onClick={()=>{setPoints([]);setDrawError("");setDrawing(true);}}>Draw {polygon?"new area":"a search"}</button>)}
          {onSearchArea && moved && !drawing && (
            <button
              type="button"
              onClick={() => {
                const b = mapRef.current?.getBounds();
                if (!b) return;
                const ne = b.getNorthEast();
                const sw = b.getSouthWest();
                onSearchArea({ north: ne.lat(), south: sw.lat(), east: ne.lng(), west: sw.lng() });
                setMoved(false);
              }}
              className="pointer-events-auto min-h-11 rounded-full bg-primary px-3.5 py-2 text-xs font-semibold text-primary-foreground shadow-lg hover:opacity-95"
            >
              Search this area
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function pinIcon(active: boolean): google.maps.Symbol {
  return {
    path: google.maps.SymbolPath.CIRCLE,
    scale: active ? 18 : 14,
    fillColor: active ? "#c4653a" : "#0a7d49",
    fillOpacity: 1,
    strokeColor: "#ffffff",
    strokeWeight: 2,
  };
}

function priceShort(p: number, currency: string): string {
  const sym =
    currency === "GBP" || !currency
      ? "£"
      : currency === "EUR"
        ? "€"
        : currency === "USD"
          ? "$"
          : "";
  if (p >= 1_000_000) return `${sym}${(p / 1_000_000).toFixed(p % 1_000_000 === 0 ? 0 : 1)}m`;
  if (p >= 1_000) return `${sym}${Math.round(p / 1_000)}k`;
  return `${sym}${p}`;
}

function escapeHtml(s: string): string {
  return s.replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!,
  );
}
