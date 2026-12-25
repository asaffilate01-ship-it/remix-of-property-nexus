-- Isolated synthetic schema only. Never run against a hosted app.
CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE ROLE service_role NOLOGIN;
CREATE SCHEMA auth;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$SELECT nullif(current_setting('fixture.actor',true),'')::uuid$$;
CREATE TABLE public.agencies(id uuid PRIMARY KEY);
CREATE TABLE public.profiles(id uuid PRIMARY KEY,primary_role text NOT NULL);
CREATE TABLE public.agency_members(agency_id uuid,user_id uuid,PRIMARY KEY(agency_id,user_id));
CREATE FUNCTION public.is_agency_member(_agency uuid,_user uuid) RETURNS boolean LANGUAGE sql STABLE AS $$
 SELECT EXISTS(SELECT 1 FROM public.agency_members WHERE agency_id=_agency AND user_id=_user)
$$;
CREATE TABLE public.properties(id uuid PRIMARY KEY,agency_id uuid NOT NULL);
CREATE TABLE public.work_orders(id uuid PRIMARY KEY,agency_id uuid NOT NULL,property_id uuid NOT NULL,updated_at timestamptz NOT NULL,status text NOT NULL,priority text NOT NULL);
