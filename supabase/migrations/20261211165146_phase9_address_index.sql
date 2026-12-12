-- Bounded reinspection of known Studio deployment addresses, not chain enumeration.
create table public.address_index_jobs (
  environment_id text not null references public.consensus_environments(identity),
  address text not null check(address ~ '^0x[0-9a-f]{40}$'),
  state text not null default 'queued' check(state in ('queued','scanning','idle','blocked')),
  hashes jsonb check(hashes is null or (jsonb_typeof(hashes)='array' and jsonb_array_length(hashes)<=2000 and octet_length(hashes::text)<=150000)),
  cursor integer not null default 0 check(cursor between 0 and 2000),
  snapshot_at timestamptz,
  completed_at timestamptz,
  next_attempt_at timestamptz not null default now(),
  attempts integer not null default 0 check(attempts between 0 and 10),
  observed integer not null default 0,
  excluded integer not null default 0,
  last_error text check(last_error is null or last_error in ('rpc-unavailable','unsupported-history','response-limit','environment-changed','evidence-unavailable')),
  lease_token uuid,
  lease_until timestamptz,
  primary key(environment_id,address),
  check(hashes is not null or cursor=0)
);
create index address_index_due_idx on public.address_index_jobs(next_attempt_at) where state<>'blocked';
alter table public.address_index_jobs enable row level security;
revoke all on public.address_index_jobs from public,anon,authenticated;
grant select,insert,update on public.address_index_jobs to service_role;

create function public.seed_address_index_jobs() returns integer
language plpgsql security invoker set search_path='' as $$
declare v_count integer;
begin
  perform pg_advisory_xact_lock(736819246);
  insert into public.address_index_jobs(environment_id,address)
    select d.environment_id,d.address from public.contract_deployments d
    join public.consensus_environments e on e.identity=d.environment_id
    where e.network in ('studionet','studio-dev') and not exists(
      select 1 from public.address_index_jobs j where j.environment_id=d.environment_id and j.address=d.address)
    group by d.environment_id,d.address order by d.environment_id,d.address limit greatest(0,least(100,5000-(select count(*) from public.address_index_jobs)))
    on conflict do nothing;
  get diagnostics v_count=row_count;
  return v_count;
end;
$$;

create function public.claim_address_index_job() returns jsonb
language plpgsql security invoker set search_path='' as $$
declare v_job public.address_index_jobs; v_network text;
begin
  select * into v_job from public.address_index_jobs where state<>'blocked' and next_attempt_at<=now()
    and (lease_until is null or lease_until<=now()) order by next_attempt_at,environment_id,address for update skip locked limit 1;
  if not found then return null; end if;
  update public.address_index_jobs set state='scanning',lease_token=gen_random_uuid(),lease_until=now()+interval '180 seconds'
    where environment_id=v_job.environment_id and address=v_job.address returning * into v_job;
  select network into strict v_network from public.consensus_environments where identity=v_job.environment_id;
  return to_jsonb(v_job)||jsonb_build_object('network',v_network);
end;
$$;

create function public.checkpoint_address_index_job(p_environment text,p_address text,p_token uuid,p_expected_cursor integer,p_hashes jsonb,p_outcome text) returns boolean
language plpgsql security invoker set search_path='' as $$
declare v_job public.address_index_jobs; v_hash jsonb;
begin
  select * into v_job from public.address_index_jobs where environment_id=p_environment and address=p_address
    and lease_token=p_token and lease_until>now() and cursor=p_expected_cursor for update;
  if not found then return false; end if;
  if p_outcome='snapshot' then
    if v_job.hashes is not null or p_hashes is null or jsonb_typeof(p_hashes)<>'array' or jsonb_array_length(p_hashes)>2000 or octet_length(p_hashes::text)>150000 then
      raise exception using errcode='22023',message='Provide a bounded first history snapshot.';
    end if;
    for v_hash in select value from jsonb_array_elements(p_hashes) loop
      if jsonb_typeof(v_hash)<>'string' or (v_hash#>>'{}')!~'^0x[0-9a-f]{64}$' then
        raise exception using errcode='22023',message='History snapshot contains an invalid transaction ID.';
      end if;
    end loop;
    if (select count(distinct value) from jsonb_array_elements_text(p_hashes))<>jsonb_array_length(p_hashes) then
      raise exception using errcode='22023',message='History snapshot contains duplicate transaction IDs.';
    end if;
    update public.address_index_jobs set hashes=p_hashes,snapshot_at=now(),observed=0,excluded=0,attempts=0,last_error=null
      where environment_id=p_environment and address=p_address;
  elsif p_outcome in ('observed','excluded') then
    if v_job.hashes is null or v_job.cursor>=jsonb_array_length(v_job.hashes) then
      raise exception using errcode='22023',message='No current snapshot item exists.';
    end if;
    update public.address_index_jobs set cursor=cursor+1,attempts=0,last_error=null,
      observed=observed+case when p_outcome='observed' then 1 else 0 end,
      excluded=excluded+case when p_outcome='excluded' then 1 else 0 end
      where environment_id=p_environment and address=p_address;
  elsif p_outcome='complete' then
    if v_job.hashes is null or v_job.cursor<>jsonb_array_length(v_job.hashes) then
      raise exception using errcode='22023',message='Unprocessed snapshot items remain.';
    end if;
    update public.address_index_jobs set state='idle',hashes=null,cursor=0,completed_at=now(),next_attempt_at=now()+interval '1 hour',lease_token=null,lease_until=null,attempts=0,last_error=null
      where environment_id=p_environment and address=p_address;
  elsif p_outcome='yield' then
    update public.address_index_jobs set state='queued',next_attempt_at=now()+interval '1 minute',lease_token=null,lease_until=null
      where environment_id=p_environment and address=p_address;
  elsif p_outcome in ('rpc-unavailable','unsupported-history','response-limit','environment-changed','evidence-unavailable') then
    update public.address_index_jobs set attempts=least(10,attempts+1),last_error=p_outcome,
      state=case when p_outcome in ('unsupported-history','response-limit','environment-changed') or attempts>=9 then 'blocked' else 'queued' end,
      next_attempt_at=now()+make_interval(secs=>least(21600,60*power(2,least(attempts,8))::integer)),lease_token=null,lease_until=null
      where environment_id=p_environment and address=p_address;
  else raise exception using errcode='22023',message='Unsupported index checkpoint.';
  end if;
  return true;
end;
$$;

create function public.read_address_index_coverage(p_network text) returns jsonb
language sql stable security invoker set search_path='' as $$
  select jsonb_build_object('source','sim_getTransactionsForAddress','scope','Known recorded deployment addresses only; not complete ecosystem enumeration.',
    'trackedAddresses',count(*),'completedSnapshots',count(*) filter(where j.completed_at is not null),
    'knownRecordedAddresses',(select count(distinct (d.environment_id,d.address)) from public.contract_deployments d join public.consensus_environments ce on ce.identity=d.environment_id where ce.network=p_network),
    'blockedAddresses',count(*) filter(where j.state='blocked'),'activeSnapshots',count(*) filter(where j.hashes is not null),
    'lastCompletedAt',max(j.completed_at),'oldestCompletedAt',min(j.completed_at),
    'oldestDueAt',min(j.next_attempt_at) filter(where j.state<>'blocked'),
    'snapshotEntriesProcessed',coalesce(sum(j.observed+j.excluded),0),'snapshotEntriesExcluded',coalesce(sum(j.excluded),0),
    'upstreamPagination',false,'maximumSnapshotTransactions',2000,'maximumResponseBytes',1048576,
    'coverageComplete',false,'cadence','Bounded daily fallback and explicit maintenance batches; not continuous monitoring.')
  from public.address_index_jobs j join public.consensus_environments e on e.identity=j.environment_id where e.network=p_network;
$$;
create function public.retry_blocked_address_index_jobs() returns integer
language plpgsql security invoker set search_path='' as $$
declare v_count integer;
begin
  with targets as (select environment_id,address from public.address_index_jobs where state='blocked'
    and next_attempt_at<=now() order by next_attempt_at for update skip locked limit 25)
  update public.address_index_jobs j set state='queued',attempts=0,last_error=null,next_attempt_at=now()
    from targets t where j.environment_id=t.environment_id and j.address=t.address;
  get diagnostics v_count=row_count;
  return v_count;
end;
$$;
revoke all on function public.retry_blocked_address_index_jobs() from public,anon,authenticated;
grant execute on function public.retry_blocked_address_index_jobs() to service_role;
revoke all on function public.seed_address_index_jobs(),public.claim_address_index_job(),public.checkpoint_address_index_job(text,text,uuid,integer,jsonb,text),public.read_address_index_coverage(text) from public,anon,authenticated;
grant execute on function public.seed_address_index_jobs(),public.claim_address_index_job(),public.checkpoint_address_index_job(text,text,uuid,integer,jsonb,text),public.read_address_index_coverage(text) to service_role;
notify pgrst,'reload schema';
