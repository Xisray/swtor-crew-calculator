-- Apply once to a new Supabase project.
begin;
create table public.pilots(
 owner uuid not null default auth.uid() references auth.users on delete cascade,
 id uuid not null, profile jsonb not null check (jsonb_typeof(profile)='object' and octet_length(profile::text)<65536),
 primary key(owner,id)
);
create table public.flights(
 owner uuid not null default auth.uid() references auth.users on delete cascade,
 id uuid not null, patch text not null check(patch ~ '^[0-9a-z.]{1,20}$'),
 mission text not null check(mission ~ '^[0-9]{16,20}$'),
 level int not null check(level between 1 and 700),
 influence int not null check(influence between 1 and 50),
 outcome text not null check(outcome in ('normal','critical','fail')),
 drops jsonb not null check(jsonb_typeof(drops)='object' and octet_length(drops::text)<2048),
 created_at timestamptz not null default now(),primary key(owner,id)
);
create index flights_patch on public.flights(patch,mission);
create index flights_rate on public.flights(owner,created_at);
alter table public.pilots enable row level security;
alter table public.flights enable row level security;
revoke all on public.pilots,public.flights from anon, authenticated,public;
grant select,insert,update,delete on public.pilots to authenticated;
grant select on public.flights to authenticated;
grant insert(id,patch,mission,influence,level,outcome,drops) on public.flights to authenticated;
create policy mine on public.pilots for all to authenticated
 using (owner=(select auth.uid()) and (select auth.jwt()->>'is_anonymous')='false')
 with check (owner=(select auth.uid()) and (select auth.jwt()->>'is_anonymous')='false');
create policy history on public.flights for select to authenticated using(owner=(select auth.uid()));
create policy registered on public.flights for insert to authenticated
 with check(owner=(select auth.uid()) and (select auth.jwt()->>'is_anonymous')='false');
create schema crew_private;
revoke all on schema crew_private from public,anon,authenticated;
create function crew_private.validate_flight() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if new.owner is distinct from auth.uid() or (auth.jwt()->>'is_anonymous') is distinct from 'false' then raise exception 'Login required'; end if;
 perform pg_advisory_xact_lock(hashtext(new.owner::text));
 if (select count(*) from public.flights where owner=new.owner and created_at>now()-interval '1 minute')>=20 then raise exception 'Rate limited'; end if;
 if exists(select from jsonb_each(new.drops) where key !~ '^[0-9]{16,20}$' or jsonb_typeof(value)<>'number' or value::text !~ '^[0-9]{1,3}$') or
 (new.outcome='fail')<>(new.drops='{}'::jsonb) or exists(select from jsonb_each_text(new.drops) where value='0') then raise exception 'Invalid drops'; end if;
 return new;
end $$;
create trigger validate_flight before insert on public.flights for each row execute function crew_private.validate_flight();
-- Only aggregated counts are exposed. A missing drop contributes zero.
create function public.crew_stats(version text) returns table(mission text,item text,mean float,n int)
language sql stable security definer set search_path='' as $$
 with totals as (select f.mission,count(*)::int as n from public.flights f where patch=version group by f.mission having count(distinct owner)>=3)
 select t.mission,d.key,sum(d.value::float)/t.n,t.n from totals t join public.flights f on f.mission=t.mission
 cross join lateral jsonb_each_text(f.drops) d where f.patch=version group by t.mission,d.key,t.n
$$;
revoke execute on function public.crew_stats(text) from public;
grant execute on function public.crew_stats(text) to anon,authenticated;
commit;
