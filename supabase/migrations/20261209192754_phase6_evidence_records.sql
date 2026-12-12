-- Additive evidence records. Legacy rows remain intact and are not proof.
create table public.application_records (
  id uuid primary key default gen_random_uuid(),
  owner_wallet text not null check (owner_wallet ~ '^0x[0-9a-f]{40}$'),
  workspace_id uuid references public.workspaces(id),
  name text not null check (length(name) between 1 and 120),
  description text not null default '' check (length(description) <= 4000),
  created_at timestamptz not null default now()
);
create index application_records_owner_idx on public.application_records(owner_wallet);
create index application_records_workspace_idx on public.application_records(workspace_id);

create table public.source_releases (
  source_hash text primary key check (source_hash ~ '^0x[0-9a-f]{64}$'),
  source text not null check (octet_length(source) <= 131072),
  runner text,
  created_at timestamptz not null default now(),
  constraint source_release_exact_hash check (source_hash = '0x' || encode(sha256(convert_to(source,'UTF8')),'hex'))
);
create table public.application_releases (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.application_records(id),
  source_hash text not null references public.source_releases(source_hash),
  label text not null check (length(label) between 1 and 80),
  compatibility jsonb not null default '{}'::jsonb check (octet_length(compatibility::text) <= 16384),
  created_at timestamptz not null default now(),
  unique(application_id,label)
);
create index application_releases_source_idx on public.application_releases(source_hash);

create table public.consensus_environments (
  identity text primary key check (length(identity) between 1 and 256),
  network text not null check (network in ('studionet','studio-dev','localnet','testnet-clarke','testnet-bradbury','testnet-asimov')),
  chain_id bigint not null check (chain_id > 0),
  genesis_hash text not null check (genesis_hash ~ '^0x[0-9a-f]{64}$'),
  consensus_fingerprint text not null check (length(consensus_fingerprint) between 1 and 1024),
  reset_identity text,
  resets_expected boolean not null,
  first_observed_at timestamptz not null default now()
);
create index consensus_environments_network_idx on public.consensus_environments(network);

create table public.deployment_submissions (
  id bigint generated always as identity primary key,
  network text not null check (network in ('studionet','studio-dev','testnet-clarke','testnet-bradbury','testnet-asimov')),
  address text not null check (address ~ '^0x[0-9a-f]{40}$'),
  deploy_tx text not null check (deploy_tx ~ '^0x[0-9a-f]{64}$'),
  status text not null default 'pending' check (status in ('pending','confirmed','rejected')),
  attempts integer not null default 0 check (attempts between 0 and 100),
  last_error text check (length(last_error) <= 500),
  next_attempt_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(network,address,deploy_tx)
);
create index deployment_submissions_pending_idx on public.deployment_submissions(next_attempt_at) where status='pending';

create table public.confirmed_transactions (
  environment_id text not null references public.consensus_environments(identity),
  tx_id text not null check (tx_id ~ '^0x[0-9a-f]{64}$'),
  settlement_hash text check (settlement_hash ~ '^0x[0-9a-f]{64}$'),
  sender text not null check (sender ~ '^0x[0-9a-f]{40}$'),
  kind text not null check (kind in ('deploy','write')),
  address text check (address ~ '^0x[0-9a-f]{40}$'),
  method text check (length(method) <= 200),
  phase text not null check (phase in ('submitted','queued','executing','decided','finalized','failed','cancelled','unresolved')),
  successful boolean not null default false,
  execution_result text check (length(execution_result) <= 100),
  chain_created_at timestamptz,
  observed_at timestamptz not null default now(),
  evidence jsonb not null check (octet_length(evidence::text) <= 65536),
  primary key(environment_id,tx_id),
  check (not successful or phase='finalized')
);
create index confirmed_transactions_sender_idx on public.confirmed_transactions(sender,observed_at desc);
create index confirmed_transactions_address_idx on public.confirmed_transactions(environment_id,address);

create table public.contract_deployments (
  id uuid primary key default gen_random_uuid(),
  environment_id text not null references public.consensus_environments(identity),
  address text not null check (address ~ '^0x[0-9a-f]{40}$'),
  deploy_tx text not null,
  deployer_wallet text not null check (deployer_wallet ~ '^0x[0-9a-f]{40}$'),
  source_hash text references public.source_releases(source_hash),
  source_matched boolean not null default false,
  source_provenance text not null default 'unavailable' check (source_provenance in ('unavailable','deployment-transaction','deployed-code')),
  compatibility text not null default 'unqualified' check (compatibility in ('unqualified','schema-checked','execution-tested')),
  schema jsonb check (octet_length(schema::text) <= 65536),
  deployed_at timestamptz,
  confirmed_at timestamptz not null default now(),
  last_checked_at timestamptz not null default now(),
  unique(environment_id,address,deploy_tx),
  foreign key(environment_id,deploy_tx) references public.confirmed_transactions(environment_id,tx_id),
  check (not source_matched or source_hash is not null)
);
create index contract_deployments_deployer_idx on public.contract_deployments(deployer_wallet);
create index contract_deployments_source_idx on public.contract_deployments(source_hash);
create index contract_deployments_environment_idx on public.contract_deployments(environment_id,confirmed_at desc);

create table public.provenance_links (
  deployment_id uuid not null references public.contract_deployments(id),
  source_hash text not null references public.source_releases(source_hash),
  relationship text not null check (relationship in ('deployed-source','exact-source-match')),
  observed_at timestamptz not null default now(),
  primary key(deployment_id,source_hash,relationship)
);
create index provenance_links_source_idx on public.provenance_links(source_hash);

create or replace function public.reject_release_mutation() returns trigger
language plpgsql security invoker set search_path='' as $$
begin raise exception 'Release records are immutable; create a new release.'; end;
$$;
create trigger source_release_immutable before update or delete on public.source_releases for each row execute function public.reject_release_mutation();
create trigger application_release_immutable before update or delete on public.application_releases for each row execute function public.reject_release_mutation();

create or replace function public.record_deployment_evidence(p_evidence jsonb) returns uuid
language plpgsql security invoker set search_path='' as $$
declare
  environment text := p_evidence->>'environment_id';
  v_address text := lower(p_evidence->>'address');
  tx text := lower(p_evidence->>'tx_id');
  sender text := lower(p_evidence->>'sender');
  code text := p_evidence->>'source';
  hash text;
  deployment uuid;
  prior public.contract_deployments%rowtype;
begin
  if octet_length(p_evidence::text)>196608 or p_evidence->>'phase' is distinct from 'finalized' or p_evidence->>'successful' is distinct from 'true' or p_evidence->>'kind' is distinct from 'deploy' or p_evidence->>'execution_result' is distinct from 'FINISHED_WITH_RETURN' then
    raise exception 'A successful finalized deployment receipt is required.';
  end if;
  if not exists(select 1 from public.consensus_environments where identity=environment) then raise exception 'Unknown consensus environment.'; end if;
  if v_address is null or sender is null or tx is null then raise exception 'Deployment identities are required.'; end if;
  if code is not null then
    hash := '0x' || encode(sha256(convert_to(code,'UTF8')),'hex');
    insert into public.source_releases(source_hash,source,runner) values(hash,code,p_evidence->>'runner') on conflict do nothing;
  end if;
  insert into public.confirmed_transactions(environment_id,tx_id,settlement_hash,sender,kind,address,phase,successful,execution_result,chain_created_at,evidence)
  values(environment,tx,p_evidence->>'settlement_hash',sender,'deploy',v_address,'finalized',true,p_evidence->>'execution_result',(p_evidence->>'chain_created_at')::timestamptz,p_evidence-'source')
  on conflict(environment_id,tx_id) do update set observed_at=now()
    where public.confirmed_transactions.sender=excluded.sender and public.confirmed_transactions.address=excluded.address and public.confirmed_transactions.kind='deploy';
  if not found then raise exception 'Conflicting transaction identity.'; end if;
  insert into public.contract_deployments(environment_id,address,deploy_tx,deployer_wallet,source_hash,source_provenance,schema,compatibility,deployed_at)
  values(environment,v_address,tx,sender,hash,case when hash is null then 'unavailable' else 'deployment-transaction' end,case when jsonb_typeof(p_evidence->'schema')='object' then p_evidence->'schema' end,case when jsonb_typeof(p_evidence->'schema')='object' then 'schema-checked' else 'unqualified' end,(p_evidence->>'chain_created_at')::timestamptz)
  on conflict(environment_id,address,deploy_tx) do update set
    last_checked_at=now(), source_hash=coalesce(public.contract_deployments.source_hash,excluded.source_hash),
    source_provenance=case when public.contract_deployments.source_hash is null then excluded.source_provenance else public.contract_deployments.source_provenance end,
    schema=coalesce(excluded.schema,public.contract_deployments.schema),
    compatibility=case when public.contract_deployments.compatibility='execution-tested' then 'execution-tested' else excluded.compatibility end
  where public.contract_deployments.deployer_wallet=excluded.deployer_wallet and (public.contract_deployments.source_hash is null or excluded.source_hash is null or public.contract_deployments.source_hash=excluded.source_hash)
  returning id into deployment;
  if deployment is null then raise exception 'Conflicting deployment evidence.'; end if;
  if hash is not null then insert into public.provenance_links(deployment_id,source_hash,relationship) values(deployment,hash,'deployed-source') on conflict do nothing; end if;
  return deployment;
end;
$$;

create or replace function public.match_deployed_source(p_deployment uuid,p_source text) returns boolean
language plpgsql security invoker set search_path='' as $$
declare hash text := '0x' || encode(sha256(convert_to(p_source,'UTF8')),'hex');
begin
  if octet_length(p_source)>131072 then raise exception 'Source is too large.'; end if;
  update public.contract_deployments set source_matched=true,last_checked_at=now() where id=p_deployment and source_hash=hash;
  if not found then raise exception 'Exact source identity does not match the confirmed deployment.'; end if;
  insert into public.provenance_links(deployment_id,source_hash,relationship) values(p_deployment,hash,'exact-source-match') on conflict do nothing;
  return true;
end;
$$;

create view public.confirmed_builder_reputation with(security_invoker=true) as
select d.deployer_wallet as wallet_address, p.display_name,
  count(*)::integer as contracts_deployed,
  count(*) filter(where d.source_matched)::integer as contracts_verified,
  (3*count(*) filter(where d.source_matched))::integer as reputation_score,
  null::integer as forks_received,
  max(d.last_checked_at) as updated_at
from public.contract_deployments d left join lateral (select profile.display_name from public.builder_profiles profile where lower(profile.wallet_address)=d.deployer_wallet order by profile.updated_at desc limit 1) p on true
group by d.deployer_wallet,p.display_name;

-- Service-role access is confined to server handlers. Browser roles get no policy.
do $$ declare table_name text; begin
  foreach table_name in array array['application_records','source_releases','application_releases','consensus_environments','deployment_submissions','confirmed_transactions','contract_deployments','provenance_links'] loop
    execute format('alter table public.%I enable row level security',table_name);
    execute format('revoke all on table public.%I from public,anon,authenticated',table_name);
    execute format('grant select,insert,update,delete on table public.%I to service_role',table_name);
  end loop;
end $$;
grant usage,select on sequence public.deployment_submissions_id_seq to service_role;
revoke all on public.confirmed_builder_reputation from public,anon,authenticated;
grant select on public.confirmed_builder_reputation to service_role;
grant select on public.builder_profiles to service_role;
revoke all on function public.record_deployment_evidence(jsonb) from public,anon,authenticated;
revoke all on function public.match_deployed_source(uuid,text) from public,anon,authenticated;
revoke all on function public.reject_release_mutation() from public,anon,authenticated;
grant execute on function public.record_deployment_evidence(jsonb),public.match_deployed_source(uuid,text) to service_role;

create or replace function public.finish_deployment_submission(p_id bigint,p_status text,p_reason text) returns boolean
language plpgsql security invoker set search_path='' as $$
begin
  if p_status not in ('pending','confirmed','rejected') or length(p_reason)>500 then raise exception 'Invalid submission observation.'; end if;
  if p_status='confirmed' and not exists(
    select 1 from public.deployment_submissions s join public.contract_deployments d on d.address=s.address and d.deploy_tx=s.deploy_tx
    join public.consensus_environments e on e.identity=d.environment_id and e.network=s.network where s.id=p_id
  ) then raise exception 'Confirmed deployment evidence is required.'; end if;
  update public.deployment_submissions set status=p_status,attempts=least(attempts+1,100),last_error=p_reason,
    updated_at=now(),next_attempt_at=now()+least(21600,power(2,least(attempts,14))::integer*60)*interval '1 second'
  where id=p_id and status='pending';
  return found;
end;
$$;
revoke all on function public.finish_deployment_submission(bigint,text,text) from public,anon,authenticated;
grant execute on function public.finish_deployment_submission(bigint,text,text) to service_role;

create view public.catalog_deployments with(security_invoker=true) as
select d.id,d.address,e.network,d.deployer_wallet,d.source_matched,d.deployed_at,d.confirmed_at,d.environment_id,
  d.source_hash,d.compatibility,d.source_provenance,
  case when jsonb_typeof(d.schema->'methods')='object' then array(select jsonb_object_keys(d.schema->'methods')) else array[]::text[] end as methods
from public.contract_deployments d join public.consensus_environments e on e.identity=d.environment_id;
revoke all on public.catalog_deployments from public,anon,authenticated;
grant select on public.catalog_deployments to service_role;
