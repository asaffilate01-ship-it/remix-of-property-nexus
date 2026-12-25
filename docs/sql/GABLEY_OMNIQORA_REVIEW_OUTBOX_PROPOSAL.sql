-- Review-only proposal. Convert into manifest-pinned migration only after
-- staging verification. No operational dispatch, customer message, or payment.
BEGIN;
CREATE TABLE public.property_review_bindings (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 agency_id uuid NOT NULL REFERENCES public.agencies(id) ON DELETE RESTRICT,
 omniqora_tenant_id uuid NOT NULL,
 active boolean NOT NULL DEFAULT false,
 expires_at timestamptz NOT NULL,
 UNIQUE(id,agency_id), UNIQUE(agency_id)
);
CREATE TABLE public.property_review_outbox (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 agency_id uuid NOT NULL,
 mapping_id uuid NOT NULL,
 order_id uuid NOT NULL REFERENCES public.work_orders(id) ON DELETE RESTRICT,
 order_version timestamptz NOT NULL,
 requested_by uuid NOT NULL,
 occurred_at timestamptz NOT NULL DEFAULT date_trunc('milliseconds',now()),
 state text NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','received','blocked')),
 receipt_id uuid,
 lease_token uuid,
 lease_expires_at timestamptz,
 attempts integer NOT NULL DEFAULT 0 CHECK(attempts>=0),
 FOREIGN KEY(mapping_id,agency_id) REFERENCES public.property_review_bindings(id,agency_id) ON DELETE RESTRICT,
 UNIQUE(agency_id,order_id,order_version),
 CHECK((state='received')=(receipt_id IS NOT NULL))
);
ALTER TABLE public.property_review_bindings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.property_review_outbox ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.property_review_bindings,public.property_review_outbox FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE ON public.property_review_bindings TO service_role;
GRANT SELECT,INSERT,UPDATE ON public.property_review_outbox TO service_role;
-- Source creation requires explicit review, current role, agency and matching
-- version. Only agent/landlord roles are enabled; admin needs a separate MFA gate.
CREATE FUNCTION public.stage_gabley_property_review(p_order uuid,p_version timestamptz) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
DECLARE o public.work_orders%ROWTYPE; b public.property_review_bindings%ROWTYPE; review_id uuid;
BEGIN
 IF auth.uid() IS NULL OR NOT EXISTS(SELECT 1 FROM public.profiles p WHERE p.id=auth.uid() AND p.primary_role IN ('agent','landlord')) THEN
  RAISE EXCEPTION 'Review permission required';
 END IF;
 SELECT * INTO o FROM public.work_orders WHERE id=p_order AND updated_at=p_version FOR SHARE;
 IF NOT FOUND OR o.agency_id IS NULL OR o.property_id IS NULL OR o.status IN ('completed','cancelled') OR o.priority='emergency'
 OR public.is_agency_member(o.agency_id,auth.uid()) IS NOT TRUE
 OR NOT EXISTS(SELECT 1 FROM public.properties p WHERE p.id=o.property_id AND p.agency_id=o.agency_id)
 THEN RAISE EXCEPTION 'Work order unavailable'; END IF;
 SELECT * INTO b FROM public.property_review_bindings WHERE agency_id=o.agency_id AND active AND expires_at>now() FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Review binding unavailable'; END IF;
 INSERT INTO public.property_review_outbox(agency_id,mapping_id,order_id,order_version,requested_by)
 VALUES(o.agency_id,b.id,o.id,o.updated_at,auth.uid())
 ON CONFLICT(agency_id,order_id,order_version) DO NOTHING RETURNING id INTO review_id;
 IF review_id IS NULL THEN
  SELECT id INTO review_id FROM public.property_review_outbox WHERE agency_id=o.agency_id AND order_id=o.id AND order_version=o.updated_at AND mapping_id=b.id;
 END IF;
 IF review_id IS NULL THEN RAISE EXCEPTION 'Review unavailable'; END IF;
 RETURN review_id;
END;
$$;
REVOKE ALL ON FUNCTION public.stage_gabley_property_review(uuid,timestamptz) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.stage_gabley_property_review(uuid,timestamptz) TO authenticated;
-- No worker is scheduled. Implement a service-only atomic claim and fenced
-- acknowledgement (same id, mapping, lease token and unexpired lease), recheck
-- grant + role + work order version, cap attempts and quarantine stale rows.
COMMIT;
