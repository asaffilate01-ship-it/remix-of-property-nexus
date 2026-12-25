\set ON_ERROR_STOP on
DO $$
DECLARE
 a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid();
 p uuid:=gen_random_uuid(); pb uuid:=gen_random_uuid();
 agent uuid:=gen_random_uuid(); stranger uuid:=gen_random_uuid();
 ord uuid:=gen_random_uuid(); other_ord uuid:=gen_random_uuid(); ord2 uuid:=gen_random_uuid();
 dest uuid:=gen_random_uuid(); other_dest uuid:=gen_random_uuid(); m uuid:=gen_random_uuid(); mb uuid:=gen_random_uuid();
 ver timestamptz:=clock_timestamp(); rev uuid; receipt uuid:=gen_random_uuid();
 c record; retry record; denied boolean;
BEGIN
 INSERT INTO public.agencies VALUES(a),(b);
 INSERT INTO public.properties VALUES(p,a),(pb,b);
 INSERT INTO public.profiles VALUES(agent,'agent'),(stranger,'agent');
 INSERT INTO public.agency_members VALUES(a,agent),(b,stranger);
 INSERT INTO public.work_orders VALUES(ord,a,p,ver,'open','medium'),(other_ord,b,pb,ver,'open','medium'),(ord2,a,p,ver,'open','medium');
 INSERT INTO public.property_review_bindings VALUES(m,a,dest,true,now()+interval '1 hour'),(mb,b,other_dest,true,now()+interval '1 hour');
 IF has_function_privilege('authenticated','public.claim_gabley_property_review(uuid)','EXECUTE')
 OR has_function_privilege('authenticated','public.ack_gabley_property_review(uuid,uuid,uuid,uuid,uuid,uuid)','EXECUTE')
 OR has_table_privilege('authenticated','public.property_review_outbox','SELECT')
 OR has_table_privilege('service_role','public.property_review_outbox','UPDATE')
 THEN RAISE EXCEPTION 'outbox privileges leaked'; END IF;
 PERFORM set_config('fixture.actor',agent::text,true);
 rev:=public.stage_gabley_property_review(ord,ver);
 IF public.stage_gabley_property_review(ord,ver)<>rev THEN RAISE EXCEPTION 'duplicate stage'; END IF;
 denied:=false;
 BEGIN PERFORM public.stage_gabley_property_review(other_ord,ver); EXCEPTION WHEN OTHERS THEN denied:=SQLERRM='Work order unavailable'; END;
 IF NOT denied THEN RAISE EXCEPTION 'cross agency stage accepted'; END IF;
 SELECT * INTO c FROM public.claim_gabley_property_review(a);
 IF NOT FOUND OR c."reviewId"<>rev OR c."tenantId"<>dest THEN RAISE EXCEPTION 'bad claim'; END IF;
 IF EXISTS(SELECT 1 FROM public.claim_gabley_property_review(a)) THEN RAISE EXCEPTION 'double claim'; END IF;
 IF EXISTS(SELECT 1 FROM public.claim_gabley_property_review(b)) THEN RAISE EXCEPTION 'wrong agency claim'; END IF;
 IF public.verify_gabley_property_review_lease(rev,a,m,other_dest,c."leaseToken") THEN RAISE EXCEPTION 'wrong tenant verified'; END IF;
 IF NOT public.verify_gabley_property_review_lease(rev,a,m,dest,c."leaseToken") THEN RAISE EXCEPTION 'valid lease rejected'; END IF;
 DELETE FROM public.agency_members WHERE agency_id=a AND user_id=agent;
 IF public.ack_gabley_property_review(rev,a,m,dest,c."leaseToken",receipt)
 OR public.verify_gabley_property_review_lease(rev,a,m,dest,c."leaseToken") THEN RAISE EXCEPTION 'revoked actor accepted'; END IF;
 INSERT INTO public.agency_members VALUES(a,agent);
 UPDATE public.property_review_outbox SET lease_expires_at=clock_timestamp()-interval '1 second',next_attempt_at=clock_timestamp()-interval '1 second' WHERE id=rev;
 SELECT * INTO retry FROM public.claim_gabley_property_review(a);
 IF NOT FOUND OR retry."leaseToken"=c."leaseToken" OR retry."occurredAt"<>c."occurredAt" THEN RAISE EXCEPTION 'lease recovery failed'; END IF;
 IF public.ack_gabley_property_review(rev,a,m,dest,c."leaseToken",receipt) THEN RAISE EXCEPTION 'stale token accepted'; END IF;
 IF public.ack_gabley_property_review(rev,a,m,other_dest,retry."leaseToken",receipt) THEN RAISE EXCEPTION 'wrong mapping accepted'; END IF;
 IF NOT public.ack_gabley_property_review(rev,a,m,dest,retry."leaseToken",receipt) THEN RAISE EXCEPTION 'ack rejected'; END IF;
 IF public.ack_gabley_property_review(rev,a,m,dest,retry."leaseToken",gen_random_uuid()) THEN RAISE EXCEPTION 'receipt overwritten'; END IF;
 denied:=false;
 BEGIN UPDATE public.property_review_bindings SET omniqora_tenant_id=other_dest WHERE id=m; EXCEPTION WHEN foreign_key_violation THEN denied:=true; END;
 IF NOT denied THEN RAISE EXCEPTION 'destination remapping accepted'; END IF;
 rev:=public.stage_gabley_property_review(ord2,ver);
 UPDATE public.work_orders SET updated_at=clock_timestamp()+interval '1 second' WHERE id=ord2;
 IF EXISTS(SELECT 1 FROM public.claim_gabley_property_review(a)) THEN RAISE EXCEPTION 'stale order claimed'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.property_review_outbox WHERE id=rev AND state='blocked' AND block_reason='stale_source') THEN RAISE EXCEPTION 'stale record not quarantined'; END IF;
 RAISE NOTICE 'Passed: grants, duplicate, tenant/agency, lease, revocation, fencing, immutable destination and stale order';
END $$;
