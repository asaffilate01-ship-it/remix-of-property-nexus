-- Review-only proposal. Convert into manifest-pinned migration only after
-- staging verification. No operational dispatch, customer message, or payment.
BEGIN;
CREATE TABLE public.property_review_bindings (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 agency_id uuid NOT NULL REFERENCES public.agencies(id) ON DELETE RESTRICT,
 omniqora_tenant_id uuid NOT NULL,
 active boolean NOT NULL DEFAULT false,
 expires_at timestamptz NOT NULL,
 UNIQUE(id,agency_id,omniqora_tenant_id), UNIQUE(agency_id)
);
CREATE TABLE public.property_review_outbox (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 agency_id uuid NOT NULL,
 mapping_id uuid NOT NULL,
 omniqora_tenant_id uuid NOT NULL,
 order_id uuid NOT NULL REFERENCES public.work_orders(id) ON DELETE RESTRICT,
 order_version timestamptz NOT NULL,
 requested_by uuid NOT NULL,
 occurred_at timestamptz NOT NULL DEFAULT date_trunc('milliseconds',now()),
 state text NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','received','blocked')),
 receipt_id uuid,
 lease_token uuid,
 lease_expires_at timestamptz,
 attempts integer NOT NULL DEFAULT 0 CHECK(attempts BETWEEN 0 AND 8),
 next_attempt_at timestamptz NOT NULL DEFAULT now(),
 block_reason text CHECK(block_reason IN ('stale_source','retry_exhausted')),
 CHECK((lease_token IS NULL)=(lease_expires_at IS NULL)),
 CHECK((state='blocked')=(block_reason IS NOT NULL)),
 CHECK(state='pending' OR lease_token IS NULL),
 FOREIGN KEY(mapping_id,agency_id,omniqora_tenant_id) REFERENCES public.property_review_bindings(id,agency_id,omniqora_tenant_id) ON DELETE RESTRICT,
 UNIQUE(agency_id,order_id,order_version),
 CHECK((state='received')=(receipt_id IS NOT NULL))
);
ALTER TABLE public.property_review_bindings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.property_review_outbox ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.property_review_bindings,public.property_review_outbox FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE ON public.property_review_bindings TO service_role;
REVOKE ALL ON public.property_review_outbox FROM service_role;
GRANT SELECT ON public.property_review_outbox TO service_role;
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
 INSERT INTO public.property_review_outbox(agency_id,mapping_id,omniqora_tenant_id,order_id,order_version,requested_by)
 VALUES(o.agency_id,b.id,b.omniqora_tenant_id,o.id,o.updated_at,auth.uid())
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
-- Every worker operation revalidates the exact source, actor and immutable destination.
CREATE FUNCTION public.gabley_review_is_current(q public.property_review_outbox)
RETURNS boolean LANGUAGE sql SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS(
   SELECT 1 FROM public.property_review_bindings b
   JOIN public.work_orders o ON o.id=q.order_id AND o.agency_id=q.agency_id
   JOIN public.properties p ON p.id=o.property_id AND p.agency_id=q.agency_id
   JOIN public.profiles u ON u.id=q.requested_by
   WHERE b.id=q.mapping_id AND b.agency_id=q.agency_id AND b.omniqora_tenant_id=q.omniqora_tenant_id
     AND b.active AND b.expires_at>clock_timestamp()
     AND o.updated_at=q.order_version AND o.status NOT IN ('completed','cancelled') AND o.priority<>'emergency'
     AND u.primary_role IN ('agent','landlord')
     AND public.is_agency_member(q.agency_id,q.requested_by) IS TRUE
 );
$$;
REVOKE ALL ON FUNCTION public.gabley_review_is_current(public.property_review_outbox) FROM PUBLIC,anon,authenticated;
-- Explicit single-agency lease. Quarantine only expired/unleased stale rows;
-- active claims can no longer acknowledge after revocation.
CREATE FUNCTION public.claim_gabley_property_review(p_agency uuid)
RETURNS TABLE("reviewId" uuid,"agencyId" uuid,"mappingId" uuid,"tenantId" uuid,"leaseToken" uuid,"occurredAt" text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE q public.property_review_outbox%ROWTYPE;
BEGIN
 IF p_agency IS NULL THEN RETURN; END IF;
 SELECT * INTO q FROM public.property_review_outbox x
 WHERE x.agency_id=p_agency AND x.state='pending' AND x.next_attempt_at<=clock_timestamp()
   AND (x.lease_expires_at IS NULL OR x.lease_expires_at<=clock_timestamp())
 ORDER BY x.next_attempt_at,x.id LIMIT 1 FOR UPDATE SKIP LOCKED;
 IF NOT FOUND THEN RETURN; END IF;
 IF q.attempts>=8 OR public.gabley_review_is_current(q) IS NOT TRUE THEN
   UPDATE public.property_review_outbox SET state='blocked',
     block_reason=CASE WHEN q.attempts>=8 THEN 'retry_exhausted' ELSE 'stale_source' END,
     lease_token=NULL,lease_expires_at=NULL WHERE id=q.id;
   RETURN;
 END IF;
 UPDATE public.property_review_outbox SET attempts=q.attempts+1,lease_token=gen_random_uuid(),
    lease_expires_at=clock_timestamp()+interval '45 seconds',
    next_attempt_at=clock_timestamp()+interval '45 seconds'
 WHERE id=q.id RETURNING * INTO q;
 RETURN QUERY SELECT q.id,q.agency_id,q.mapping_id,q.omniqora_tenant_id,q.lease_token,
    to_char(q.occurred_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
END; $$;
REVOKE ALL ON FUNCTION public.claim_gabley_property_review(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.claim_gabley_property_review(uuid) TO service_role;

-- Recheck immediately before transport. Source and binding changes after this
-- call are fenced at acknowledgement; receiver remains receipt-only.
CREATE FUNCTION public.verify_gabley_property_review_lease(p_review uuid,p_agency uuid,p_mapping uuid,p_tenant uuid,p_token uuid)
RETURNS boolean LANGUAGE sql SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS(SELECT 1 FROM public.property_review_outbox q
 WHERE q.id=p_review AND q.agency_id=p_agency AND q.mapping_id=p_mapping AND q.omniqora_tenant_id=p_tenant
 AND q.state='pending' AND q.lease_token=p_token AND q.lease_expires_at>clock_timestamp()
 AND public.gabley_review_is_current(q) IS TRUE);
$$;
REVOKE ALL ON FUNCTION public.verify_gabley_property_review_lease(uuid,uuid,uuid,uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.verify_gabley_property_review_lease(uuid,uuid,uuid,uuid,uuid) TO service_role;

CREATE FUNCTION public.ack_gabley_property_review(p_review uuid,p_agency uuid,p_mapping uuid,p_tenant uuid,p_token uuid,p_receipt uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE q public.property_review_outbox%ROWTYPE;
BEGIN
 IF p_receipt IS NULL THEN RETURN false; END IF;
 SELECT * INTO q FROM public.property_review_outbox x WHERE x.id=p_review AND x.agency_id=p_agency
   AND x.mapping_id=p_mapping AND x.omniqora_tenant_id=p_tenant AND x.lease_token=p_token
   AND x.state='pending' FOR UPDATE;
 IF NOT FOUND OR q.lease_expires_at<=clock_timestamp() OR public.gabley_review_is_current(q) IS NOT TRUE THEN RETURN false; END IF;
 UPDATE public.property_review_outbox SET state='received',receipt_id=p_receipt,lease_token=NULL,lease_expires_at=NULL WHERE id=q.id;
 RETURN true;
END; $$;
REVOKE ALL ON FUNCTION public.ack_gabley_property_review(uuid,uuid,uuid,uuid,uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.ack_gabley_property_review(uuid,uuid,uuid,uuid,uuid,uuid) TO service_role;
-- No scheduled worker, configuration or live migrations in this proposal.
COMMIT;
