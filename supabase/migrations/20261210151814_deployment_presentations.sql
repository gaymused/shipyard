-- Deployer-owned presentation revisions. These are claims, not contract proof.
create table public.deployment_presentations (
  deployment_id uuid not null references public.contract_deployments(id),
  revision integer not null check (revision between 1 and 10000),
  publisher_wallet text not null check (publisher_wallet ~ '^0x[0-9a-f]{40}$'),
  presentation jsonb not null check (jsonb_typeof(presentation)='object' and octet_length(presentation::text)<=49152),
  created_at timestamptz not null default now(),
  primary key(deployment_id,revision)
);
alter table public.deployment_presentations enable row level security;
revoke all on public.deployment_presentations from public,anon,authenticated;
grant select,insert on public.deployment_presentations to service_role;
create trigger deployment_presentation_immutable before update or delete on public.deployment_presentations
for each row execute function public.reject_release_mutation();

create function public.publish_deployment_presentation(p_deployment uuid,p_publisher text,p_expected_revision integer,p_presentation jsonb) returns integer
language plpgsql security invoker set search_path='' as $$
declare v_owner text; v_revision integer;
begin
  select deployer_wallet into v_owner from public.contract_deployments where id=p_deployment for update;
  if v_owner is null or v_owner is distinct from p_publisher then
    raise exception using errcode='42501',message='Only the recorded deployer can configure this application.';
  end if;
  if p_presentation is null or jsonb_typeof(p_presentation)<>'object'
    or octet_length(p_presentation::text)>49152
    or jsonb_typeof(p_presentation->'name') is distinct from 'string'
    or length(p_presentation->>'name') not between 1 and 120
    or jsonb_typeof(p_presentation->'purpose') is distinct from 'string'
    or length(p_presentation->>'purpose') not between 1 and 4000
    or jsonb_typeof(p_presentation->'maintenance') is distinct from 'string'
    or p_presentation->>'maintenance' not in ('active','maintenance','retired')
    or jsonb_typeof(p_presentation->'actions') is distinct from 'array' then
    raise exception using errcode='22023',message='Application information is invalid.';
  end if;
  if jsonb_array_length(p_presentation->'actions')>12 then
    raise exception using errcode='22023',message='Too many application actions.';
  end if;
  select coalesce(max(revision),0) into v_revision from public.deployment_presentations where deployment_id=p_deployment;
  if p_expected_revision is distinct from v_revision then
    raise exception using errcode='40001',message='Application information changed. Reload before saving.';
  end if;
  insert into public.deployment_presentations(deployment_id,revision,publisher_wallet,presentation)
  values(p_deployment,v_revision+1,p_publisher,p_presentation);
  return v_revision+1;
end;
$$;
revoke all on function public.publish_deployment_presentation(uuid,text,integer,jsonb) from public,anon,authenticated;
grant execute on function public.publish_deployment_presentation(uuid,text,integer,jsonb) to service_role;

create or replace view public.catalog_deployments with(security_invoker=true) as
select d.id,d.address,e.network,d.deployer_wallet,d.source_matched,d.deployed_at,d.confirmed_at,d.environment_id,
  d.source_hash,d.compatibility,d.source_provenance,
  case when jsonb_typeof(d.schema->'methods')='object' then array(select jsonb_object_keys(d.schema->'methods')) else array[]::text[] end as methods,
  p.presentation->>'name' as application_name,p.presentation->>'purpose' as application_purpose,
  p.presentation->>'category' as application_category,p.presentation->>'maintenance' as application_maintenance,
  p.revision as presentation_revision
from public.contract_deployments d join public.consensus_environments e on e.identity=d.environment_id
left join lateral (select presentation,revision from public.deployment_presentations where deployment_id=d.id order by revision desc limit 1) p on true;
revoke all on public.catalog_deployments from public,anon,authenticated;
grant select on public.catalog_deployments to service_role;

-- Freeze both deployment admission and publisher revisions for paginated ordering.
create function public.catalog_deployments_at_time(p_snapshot timestamptz) returns setof public.catalog_deployments
language sql stable security invoker set search_path='' as $$
select d.id,d.address,e.network,d.deployer_wallet,d.source_matched,d.deployed_at,d.confirmed_at,d.environment_id,
  d.source_hash,d.compatibility,d.source_provenance,
  case when jsonb_typeof(d.schema->'methods')='object' then array(select jsonb_object_keys(d.schema->'methods')) else array[]::text[] end,
  p.presentation->>'name',p.presentation->>'purpose',p.presentation->>'category',p.presentation->>'maintenance',p.revision
from public.contract_deployments d join public.consensus_environments e on e.identity=d.environment_id
left join lateral (select presentation,revision from public.deployment_presentations where deployment_id=d.id and created_at<=p_snapshot order by revision desc limit 1) p on true
where d.confirmed_at<=p_snapshot;
$$;
revoke all on function public.catalog_deployments_at_time(timestamptz) from public,anon,authenticated;
grant execute on function public.catalog_deployments_at_time(timestamptz) to service_role;
notify pgrst,'reload schema';
