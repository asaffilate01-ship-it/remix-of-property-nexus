import assert from "node:assert/strict";
import test from "node:test";
import {matchPublishedProperties,type MatchListing} from "../src/lib/property-matching.ts";

const records:MatchListing[]=[
 {id:"best",slug:"best-home",title:"Home",purpose:"sale",status:"published",price:290000,currency:"GBP",bedrooms:3,bathrooms:2,city:"Luton",postcode:"LU1 1AA",propertyType:"house",features:["Garden","Parking"],verified:true},
 {id:"over",slug:"over-budget",title:"Over budget",purpose:"sale",status:"published",price:490000,currency:"GBP",bedrooms:4,bathrooms:3,city:"Luton",postcode:"LU1 1BB",propertyType:"house"},
 {id:"under-offer",slug:"not-available",title:"Under offer",purpose:"sale",status:"under_offer",price:200000,currency:"GBP",bedrooms:3,city:"Luton",propertyType:"house"},
 {id:"rent",slug:"rental",title:"Rental",purpose:"rent",status:"published",price:1200,currency:"GBP",bedrooms:2,bathrooms:1,city:"Luton",propertyType:"flat",features:["Lift"]},
 {id:"different-currency",slug:"eur",title:"Euro asking",purpose:"sale",status:"published",price:250000,currency:"EUR",bedrooms:3,city:"Luton",propertyType:"house"},
];

test("sale property matching uses hard filters then explainable scores",()=>{
 const m=matchPublishedProperties({intent:"sale",city:"Luton",maxPriceGBP:350000,minBedrooms:3,
  propertyType:"house",preferredFeatures:["Garden","Parking"]},records);
 assert.deepEqual(m.map(x=>x.listing.id),["best"]);
 assert.ok(m[0].score>=75);
 assert.ok(m[0].reasons.some(x=>x.includes("Within your purchase budget")));
 assert.ok(m[0].reasons.some(x=>x.includes("Preferred features")));
});

test("rent prices are monthly and never compared with purchase asking prices",()=>{
 const m=matchPublishedProperties({intent:"rent",maxPriceGBP:1400,minBedrooms:2},records);
 assert.deepEqual(m.map(x=>x.listing.id),["rent"]);
 assert.ok(m[0].reasons.some(x=>x.includes("monthly rent")));
});
test("commercial listings can have a sales purpose",()=>{
 const p:MatchListing={id:"c",slug:"shop",title:"Shop",purpose:"sale",status:"published",price:190000,currency:"GBP",propertyType:"commercial"};
 assert.equal(matchPublishedProperties({intent:"commercial"},[p]).length,1);
});
test("unknown listing states, currencies and POA never get imaginary scores",()=>{
 const a=matchPublishedProperties({intent:"sale"},[{id:"x",slug:"x",title:"POA",status:"published",purpose:"sale",price:null,currency:"GBP"}]);
 assert.equal(a.length,0);
 assert.equal(matchPublishedProperties({intent:"sale"},records).length,2); // both published GBP sale listings, without a budget filter
});
test("invalid, contradictory and overlarge input fails closed",()=>{
 assert.throws(()=>matchPublishedProperties({intent:"sale",maxPriceGBP:-20},records));
 assert.throws(()=>matchPublishedProperties({intent:"rent",minBedrooms:2.4},records));
 assert.throws(()=>matchPublishedProperties({intent:"sale",preferredFeatures:Array(20).fill("Parking")},records));
 assert.throws(()=>matchPublishedProperties({intent:"sale"},records,200));
});

test("negative feature descriptions do not count as confirmed amenities",()=>{
 const p={...records[0],features:["No parking","Garden"]};
 const [m]=matchPublishedProperties({intent:"sale",preferredFeatures:["Parking","Garden"]},[p]);
 assert.ok(m.reasons.includes("Preferred features: garden"));
 assert.ok(m.reasons.includes("Not confirmed: parking"));
});
test("room listings match HMO searches",()=>{
 const p:MatchListing={...records[3],purpose:null,listing_type:"room",is_hmo:false};
 assert.equal(matchPublishedProperties({intent:"hmo"},[p]).length,1);
});

import { parseAiSearchTool, literalMarketplaceTerm, hasMarketplaceFeatures } from "../src/lib/ai-property-search.ts";
test("AI search only accepts a single expected tool and consistent filters", () => {
  const call = (value: unknown) => [{ function: { name: "apply_filters", arguments: JSON.stringify(value) } }];
  const valid = parseAiSearchTool(call({category:"rent",city:"Luton",max_price:1400,beds:2}), "flat in Luton");
  assert.equal(valid.mode, "ai");
  assert.equal(valid.filters.max_price, 1400);
  for (const value of [{min_price:3000,max_price:1500}, {category:"anything"}, {postcode:"invalid postcode"}, {beds:1.5}, {summary:"Found a million properties"}, {city:"Luton", unexpected:true}]) {
    const result = parseAiSearchTool(call(value), "flat in Luton");
    assert.equal(result.mode, "keyword");
    assert.deepEqual(result.filters, {q:"flat in Luton"});
  }
  assert.equal(parseAiSearchTool([{function:{name:"other_tool",arguments:"{}"}}], "test").mode, "keyword");
  assert.equal(parseAiSearchTool([...call({city:"Luton"}), ...call({city:"London"})], "test").mode, "keyword");
});
test("literal marketplace search strips query grammar and matches actual amenities", () => {
  assert.equal(literalMarketplaceTerm("  St. Albans,  AL1 (home) %_ * "), "St Albans AL1 home");
  assert.equal(literalMarketplaceTerm("King's Road"), "King's Road");
  assert.throws(() => literalMarketplaceTerm("%_*"), /valid search term/);
  assert.equal(hasMarketplaceFeatures(["Garden","No parking"], ["Parking"]), false);
  assert.equal(hasMarketplaceFeatures([" Garden ", "PARKING"], ["garden", "parking"]), true);
});

test("property matching uses exact postcode district boundaries and required recorded features",()=>{
 const a={...records[0],id:"a",postcode:"LU1 1AA",features:["Garden","Parking"]};
 const b={...a,id:"b",postcode:"LU10 1AA"};
 const c={...a,id:"c",features:["Garden","No parking"]};
 assert.deepEqual(matchPublishedProperties({intent:"sale",postcodePrefix:"LU1",requiredFeatures:["Parking"]},[a,b,c]).map(x=>x.listing.id),["a"]);
 assert.deepEqual(matchPublishedProperties({intent:"sale",postcodePrefix:"LU1 1AA"},[a,{...a,id:"d",postcode:"LU1 1AB"}]).map(x=>x.listing.id),["a"]);
 assert.throws(()=>matchPublishedProperties({intent:"sale",postcodePrefix:"invalid"},[a]),/postcode/);
});
test("commercial transaction types are separate and POA cannot rank as a numeric price",()=>{
 const sale:MatchListing={...records[0],id:"c-sale",propertyType:"commercial"};
 const rent:MatchListing={...sale,id:"c-rent",purpose:"rent",price:1200};
 assert.deepEqual(matchPublishedProperties({intent:"commercial",commercialPurpose:"sale",maxPriceGBP:350000},[sale,rent]).map(x=>x.listing.id),["c-sale"]);
 assert.throws(()=>matchPublishedProperties({intent:"commercial",maxPriceGBP:350000},[sale,rent]),/transaction|sale or rent/);
 assert.equal(matchPublishedProperties({intent:"sale"},[sale]).length,0);
 assert.equal(matchPublishedProperties({intent:"sale"},[{...records[0],price_qualifier:"poa"}]).length,0);
});
