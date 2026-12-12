-- Existing address-only collection_items remain historical. New saves reference
-- exact recorded deployments, including environment identity and source version.
create table public.saved_deployments (
  collection_id uuid not null references public.collections(id),
  deployment_id uuid not null references public.contract_deployments(id),
  watch boolean not null default false,
  created_at timestamptz not null default now(),
  primary key(collection_id,deployment_id)
);
create index saved_deployments_watched_idx on public.saved_deployments(deployment_id) where watch;
create index saved_deployments_deployment_idx on public.saved_deployments(deployment_id);
create index collections_owner_normalized_idx on public.collections(lower(wallet_address));

create table public.wallet_alerts (
  id uuid primary key default gen_random_uuid(),
  wallet text not null check(wallet ~ '^0x[0-9a-f]{40}$'),
  environment_id text not null,
  tx_id text not null,
  phase text not null check(phase in ('finalized','failed','cancelled')),
  successful boolean not null,
  created_at timestamptz not null default now(),
  read_at timestamptz,
  dismissed_at timestamptz,
  foreign key(environment_id,tx_id) references public.confirmed_transactions(environment_id,tx_id),
  unique(wallet,environment_id,tx_id,phase),
  check(not successful or phase='finalized')
);
create index wallet_alerts_inbox_idx on public.wallet_alerts(wallet,created_at desc);
create index wallet_alerts_transaction_idx on public.wallet_alerts(environment_id,tx_id);
create index wallet_alerts_retention_idx on public.wallet_alerts(created_at);
create table public.wallet_alert_limits (
  wallet text primary key check(wallet ~ '^0x[0-9a-f]{40}$'),
  suppressed bigint not null default 0 check(suppressed>=0),
  last_suppressed_at timestamptz
);

alter table public.saved_deployments enable row level security;
alter table public.wallet_alerts enable row level security;
alter table public.wallet_alert_limits enable row level security;
revoke all on public.saved_deployments,public.wallet_alerts,public.wallet_alert_limits,public.collections from public,anon,authenticated;
grant select,insert,update,delete on public.saved_deployments,public.wallet_alerts to service_role;
grant select,insert,update on public.wallet_alert_limits,public.collections to service_role;

create function public.create_wallet_collection(p_actor text,p_name text) returns uuid
language plpgsql security invoker set search_path='' as $$
declare v_id uuid;
begin
  if p_actor is null or p_actor !~ '^0x[0-9a-f]{40}$' or p_name is null or length(trim(p_name)) not between 1 and 80 then
    raise exception using errcode='22023',message='Provide a wallet and a collection name up to eighty characters.';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_actor,80));
  if (select count(*) from public.collections where lower(wallet_address)=p_actor)>=20 then
    raise exception using errcode='22023',message='Collection limit reached.';
  end if;
  insert into public.collections(wallet_address,name) values(p_actor,trim(p_name)) returning id into v_id;
  return v_id;
end;
$$;

create function public.save_wallet_deployment(p_actor text,p_collection uuid,p_deployment uuid,p_watch boolean,p_remove boolean) returns void
language plpgsql security invoker set search_path='' as $$
declare v_owner text;
begin
  select lower(wallet_address) into v_owner from public.collections where id=p_collection for update;
  if v_owner is null or v_owner is distinct from p_actor then
    raise exception using errcode='42501',message='This collection belongs to another wallet.';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_actor,80));
  if p_watch is null or p_remove is null then raise exception using errcode='22023',message='Provide explicit watch and removal choices.'; end if;
  if p_remove then
    delete from public.saved_deployments where collection_id=p_collection and deployment_id=p_deployment;
    return;
  end if;
  if not exists(select 1 from public.contract_deployments where id=p_deployment) then
    raise exception using errcode='22023',message='Choose an exact recorded deployment.';
  end if;
  if (select count(*) from public.saved_deployments where collection_id=p_collection)>=100
    and not exists(select 1 from public.saved_deployments where collection_id=p_collection and deployment_id=p_deployment) then
    raise exception using errcode='22023',message='Saved deployment limit reached.';
  end if;
  if p_watch and not exists(select 1 from public.saved_deployments where collection_id=p_collection and deployment_id=p_deployment and watch)
    and (select count(*) from public.saved_deployments s join public.collections c on c.id=s.collection_id where lower(c.wallet_address)=p_actor and s.watch)>=50 then
    raise exception using errcode='22023',message='Watchlist limit reached. Stop another watch before adding one.';
  end if;
  insert into public.saved_deployments(collection_id,deployment_id,watch) values(p_collection,p_deployment,p_watch)
    on conflict(collection_id,deployment_id) do update set watch=excluded.watch;
end;
$$;

create function public.record_watched_transaction_alerts() returns trigger
language plpgsql security invoker set search_path='' as $$
declare v_wallet text;
begin
  if new.phase not in ('finalized','failed','cancelled') then return new; end if;
  if tg_op='UPDATE' and old.phase=new.phase and old.successful=new.successful then return new; end if;
  for v_wallet in
    select distinct lower(c.wallet_address) from public.saved_deployments s
    join public.collections c on c.id=s.collection_id join public.contract_deployments d on d.id=s.deployment_id
    where s.watch and d.environment_id=new.environment_id and d.address=new.address
      and lower(c.wallet_address) ~ '^0x[0-9a-f]{40}$' order by lower(c.wallet_address)
  loop
    perform pg_advisory_xact_lock(hashtextextended(v_wallet,81));
    if exists(select 1 from public.wallet_alerts where wallet=v_wallet and environment_id=new.environment_id and tx_id=new.tx_id and phase=new.phase) then continue; end if;
    delete from public.wallet_alerts where wallet=v_wallet and created_at<now()-interval '90 days';
    if (select count(*) from public.wallet_alerts where wallet=v_wallet)>=500
      or (select count(*) from public.wallet_alerts where wallet=v_wallet and created_at>now()-interval '1 hour')>=50 then
      insert into public.wallet_alert_limits(wallet,suppressed,last_suppressed_at) values(v_wallet,1,now())
        on conflict(wallet) do update set suppressed=public.wallet_alert_limits.suppressed+1,last_suppressed_at=now();
    else
      insert into public.wallet_alerts(wallet,environment_id,tx_id,phase,successful)
        values(v_wallet,new.environment_id,new.tx_id,new.phase,new.successful)
        on conflict(wallet,environment_id,tx_id,phase) do nothing;
    end if;
  end loop;
  return new;
end;
$$;
create trigger confirmed_transaction_watch_alert after insert or update on public.confirmed_transactions
for each row execute function public.record_watched_transaction_alerts();

create function public.read_wallet_saved_apps(p_actor text) returns jsonb
language sql stable security invoker set search_path='' as $$
  select jsonb_build_object(
    'collections',coalesce((select jsonb_agg(row_to_json(c)) from (select id,name,created_at from public.collections where lower(wallet_address)=p_actor order by created_at desc limit 20)c),'[]'::jsonb),
    'saved',coalesce((select jsonb_agg(row_to_json(s)) from (
      select s.collection_id,s.deployment_id,s.watch,s.created_at,d.address,d.environment_id,d.source_hash,d.source_matched,d.compatibility,e.network
      from public.saved_deployments s join public.collections c on c.id=s.collection_id
      join public.contract_deployments d on d.id=s.deployment_id join public.consensus_environments e on e.identity=d.environment_id
      where lower(c.wallet_address)=p_actor order by s.created_at desc limit 2000)s),'[]'::jsonb),
    'alerts',coalesce((select jsonb_agg(row_to_json(a)) from (
      select a.id,a.environment_id,a.tx_id,a.phase,a.successful,a.created_at,a.read_at,t.address,t.method,e.network
      from public.wallet_alerts a join public.confirmed_transactions t on t.environment_id=a.environment_id and t.tx_id=a.tx_id
      join public.consensus_environments e on e.identity=a.environment_id
      where a.wallet=p_actor and a.dismissed_at is null and a.created_at>now()-interval '90 days' order by a.created_at desc,a.id limit 100)a),'[]'::jsonb),
    'suppressed',coalesce((select suppressed from public.wallet_alert_limits where wallet=p_actor),0),
    'lastSuppressedAt',(select last_suppressed_at from public.wallet_alert_limits where wallet=p_actor),
    'coverage','Alerts cover terminal transaction evidence recorded by Shipyard after a watch starts. They do not enumerate the entire network or deliver email or webhooks.',
    'limits',jsonb_build_object('collections',20,'savedPerCollection',100,'watches',50,'alertsPerHour',50,'retainedAlerts',500,'visibleAlerts',100,'retentionDays',90));
$$;

create function public.acknowledge_wallet_alert(p_actor text,p_alert uuid,p_dismiss boolean) returns void
language plpgsql security invoker set search_path='' as $$
begin
  if p_dismiss is null then raise exception using errcode='22023',message='Choose read or dismiss.'; end if;
  update public.wallet_alerts set read_at=coalesce(read_at,now()),dismissed_at=case when p_dismiss then coalesce(dismissed_at,now()) else dismissed_at end where id=p_alert and wallet=p_actor;
  if not found then raise exception using errcode='42501',message='This alert is unavailable for your wallet.'; end if;
end;
$$;

revoke all on function public.create_wallet_collection(text,text),public.save_wallet_deployment(text,uuid,uuid,boolean,boolean),public.record_watched_transaction_alerts(),public.read_wallet_saved_apps(text),public.acknowledge_wallet_alert(text,uuid,boolean) from public,anon,authenticated;
grant execute on function public.create_wallet_collection(text,text),public.save_wallet_deployment(text,uuid,uuid,boolean,boolean),public.record_watched_transaction_alerts(),public.read_wallet_saved_apps(text),public.acknowledge_wallet_alert(text,uuid,boolean) to service_role;

create function public.prune_wallet_alerts() returns integer
language plpgsql security invoker set search_path='' as $$
declare v_count integer;
begin
  delete from public.wallet_alerts where created_at<now()-interval '90 days';
  get diagnostics v_count=row_count;
  return v_count;
end;
$$;
revoke all on function public.prune_wallet_alerts() from public,anon,authenticated;
grant execute on function public.prune_wallet_alerts() to service_role;

create function public.save_default_wallet_deployment(p_actor text,p_deployment uuid) returns uuid
language plpgsql security invoker set search_path='' as $$
declare v_collection uuid;
begin
  if p_actor is null or p_actor !~ '^0x[0-9a-f]{40}$' or not exists(select 1 from public.contract_deployments where id=p_deployment) then
    raise exception using errcode='22023',message='Choose a recorded deployment and wallet.';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_actor,80));
  select id into v_collection from public.collections where lower(wallet_address)=p_actor and name='Saved applications' order by created_at,id limit 1;
  if v_collection is null then v_collection:=public.create_wallet_collection(p_actor,'Saved applications'); end if;
  if not exists(select 1 from public.saved_deployments where collection_id=v_collection and deployment_id=p_deployment) then
    perform public.save_wallet_deployment(p_actor,v_collection,p_deployment,false,false);
  end if;
  return v_collection;
end;
$$;
revoke all on function public.save_default_wallet_deployment(text,uuid) from public,anon,authenticated;
grant execute on function public.save_default_wallet_deployment(text,uuid) to service_role;
