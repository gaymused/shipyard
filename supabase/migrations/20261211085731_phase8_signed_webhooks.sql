-- Private workspace webhook subscriptions and a bounded transactional outbox.
create table public.workspace_webhooks (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id),
  label text not null check(length(label) between 1 and 80),
  endpoint text not null check(length(endpoint)<=2048 and endpoint like 'https://%'),
  encrypted_secret text check(length(encrypted_secret)<=1024),
  topics text[] not null check(cardinality(topics) between 1 and 4 and topics <@ array['release.published','transaction.finalized','transaction.failed','transaction.cancelled']::text[]),
  paused boolean not null default false,
  removed_at timestamptz,
  created_at timestamptz not null default now()
);
create index workspace_webhooks_workspace_idx on public.workspace_webhooks(workspace_id,created_at desc);
create table public.workspace_webhook_limits (
  workspace_id uuid primary key references public.workspaces(id),
  window_start timestamptz not null default date_trunc('hour',now()),
  emitted integer not null default 0,
  suppressed bigint not null default 0
);
create table public.workspace_webhook_deliveries (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id),
  webhook_id uuid not null references public.workspace_webhooks(id),
  event_key text not null check(length(event_key) between 1 and 200),
  topic text not null,
  payload jsonb not null check(octet_length(payload::text)<=8192),
  state text not null default 'queued' check(state in ('queued','inflight','retry','delivered','dead','cancelled')),
  attempts integer not null default 0 check(attempts between 0 and 8),
  next_attempt_at timestamptz not null default now(),
  lease_token uuid,
  lease_until timestamptz,
  last_status integer,
  last_error text,
  delivered_at timestamptz,
  created_at timestamptz not null default now(),
  unique(webhook_id,event_key)
);
create index workspace_webhook_due_idx on public.workspace_webhook_deliveries(next_attempt_at) where state in ('queued','retry','inflight');
create index workspace_webhook_history_idx on public.workspace_webhook_deliveries(workspace_id,created_at desc,id);
create index workspace_webhook_pending_idx on public.workspace_webhook_deliveries(workspace_id) where state in ('queued','retry','inflight');
create table public.workspace_webhook_attempts (
  delivery_id uuid not null references public.workspace_webhook_deliveries(id) on delete cascade,
  attempt integer not null,
  started_at timestamptz not null default now(),
  completed_at timestamptz,
  outcome text,
  http_status integer,
  primary key(delivery_id,attempt)
);

create function public.enqueue_workspace_webhook(p_workspace uuid,p_key text,p_topic text,p_data jsonb) returns void
language plpgsql security invoker set search_path='' as $$
declare v_limit public.workspace_webhook_limits%rowtype; v_hook public.workspace_webhooks%rowtype; v_added boolean:=false; v_pending integer; v_hooks integer;
begin
  if not exists(select 1 from public.workspace_webhooks where workspace_id=p_workspace and removed_at is null and not paused and p_topic=any(topics)) then return; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_workspace::text,81));
  insert into public.workspace_webhook_limits(workspace_id) values(p_workspace) on conflict do nothing;
  select * into v_limit from public.workspace_webhook_limits where workspace_id=p_workspace for update;
  if v_limit.window_start<>date_trunc('hour',now()) then
    update public.workspace_webhook_limits set window_start=date_trunc('hour',now()),emitted=0 where workspace_id=p_workspace;
    v_limit.emitted:=0;
  end if;
  select count(*) into v_pending from public.workspace_webhook_deliveries where workspace_id=p_workspace and state in ('queued','retry','inflight');
  select count(*) into v_hooks from public.workspace_webhooks where workspace_id=p_workspace and removed_at is null and not paused and p_topic=any(topics);
  if exists(select 1 from public.workspace_webhook_deliveries where workspace_id=p_workspace and event_key=p_key) then return; end if;
  if v_limit.emitted>=100 or v_pending+v_hooks>500 then
    update public.workspace_webhook_limits set suppressed=suppressed+1 where workspace_id=p_workspace;
    return;
  end if;
  for v_hook in select * from public.workspace_webhooks where workspace_id=p_workspace and removed_at is null and not paused and p_topic=any(topics) loop
    insert into public.workspace_webhook_deliveries(workspace_id,webhook_id,event_key,topic,payload)
    values(p_workspace,v_hook.id,p_key,p_topic,jsonb_build_object('version',1,'type',p_topic,'workspaceId',p_workspace,'occurredAt',now(),'data',p_data))
    on conflict(webhook_id,event_key) do nothing;
    v_added:=v_added or found;
  end loop;
  if v_added then update public.workspace_webhook_limits set emitted=emitted+1 where workspace_id=p_workspace; end if;
end;
$$;

create function public.enqueue_release_webhook() returns trigger
language plpgsql security invoker set search_path='' as $$
declare v_data jsonb;
begin
  if new.action='release.published' then
    select jsonb_build_object('releaseId',r.id,'applicationId',r.application_id,'label',r.label,
      'sourceHash',r.source_hash,'environmentId',d.environment_id,'address',d.address,'previousReleaseId',m.previous_release_id)
      into v_data from public.application_releases r join public.application_records a on a.id=r.application_id
      join public.release_manifests m on m.release_id=r.id join public.contract_deployments d on d.id=m.deployment_id
      where r.id::text=new.subject and a.workspace_id=new.workspace_id;
    if v_data is not null then perform public.enqueue_workspace_webhook(new.workspace_id,'release:'||new.subject,'release.published',v_data); end if;
  end if;
  return new;
end;
$$;
create trigger workspace_release_webhook after insert on public.workspace_audit for each row execute function public.enqueue_release_webhook();

create function public.enqueue_transaction_webhook() returns trigger
language plpgsql security invoker set search_path='' as $$
declare v_workspace uuid;
begin
  if new.phase not in ('finalized','failed','cancelled') then return new; end if;
  if tg_op='UPDATE' and old.phase=new.phase and old.successful=new.successful then return new; end if;
  for v_workspace in
    select distinct a.workspace_id from public.release_manifests m
    join public.application_releases r on r.id=m.release_id
    join public.application_records a on a.id=r.application_id
    join public.contract_deployments d on d.id=m.deployment_id
    where d.environment_id=new.environment_id and d.address=new.address and a.workspace_id is not null
  loop
    perform public.enqueue_workspace_webhook(v_workspace,'transaction:'||new.environment_id||':'||new.tx_id||':'||new.phase,
      'transaction.'||new.phase,jsonb_build_object('environmentId',new.environment_id,'transactionId',new.tx_id,'address',new.address,'method',new.method,'phase',new.phase,'successful',new.successful));
  end loop;
  return new;
end;
$$;
create trigger workspace_transaction_webhook after insert or update on public.confirmed_transactions for each row execute function public.enqueue_transaction_webhook();

create function public.manage_workspace_webhook(p_workspace uuid,p_actor text,p_action text,p_id uuid,p_label text,p_endpoint text,p_secret text,p_topics text[]) returns uuid
language plpgsql security invoker set search_path='' as $$
declare v_id uuid;
begin
  perform 1 from public.workspaces where id=p_workspace for update;
  if coalesce(public.workspace_role(p_workspace,p_actor),'') not in ('owner','editor') then
    raise exception using errcode='42501',message='A current workspace publisher is required.';
  end if;
  if p_action='create' then
    if (select count(*) from public.workspace_webhooks where workspace_id=p_workspace and removed_at is null)>=5 or
       p_secret is null or length(p_secret) not between 40 and 1024 then
      raise exception using errcode='22023',message='Webhook configuration limit reached.';
    end if;
    insert into public.workspace_webhooks(workspace_id,label,endpoint,encrypted_secret,topics) values(p_workspace,p_label,p_endpoint,p_secret,p_topics) returning id into v_id;
  elsif p_action in ('pause','resume','remove') then
    update public.workspace_webhooks set paused=p_action<>'resume',removed_at=case when p_action='remove' then now() else removed_at end,
      encrypted_secret=case when p_action='remove' then null else encrypted_secret end
      where id=p_id and workspace_id=p_workspace and removed_at is null returning id into v_id;
    if v_id is null then raise exception using errcode='22023',message='Choose an active webhook.'; end if;
    if p_action='remove' then
      update public.workspace_webhook_attempts a set completed_at=now(),outcome='subscription-removed'
        from public.workspace_webhook_deliveries d where d.id=a.delivery_id and d.webhook_id=v_id and a.completed_at is null;
      update public.workspace_webhook_deliveries set state='cancelled',lease_token=null,lease_until=null,last_error='subscription-removed' where webhook_id=v_id and state in ('queued','retry','inflight');
    end if;
  elsif p_action='retry' then
    update public.workspace_webhook_deliveries d set state='retry',next_attempt_at=now(),last_error=null
    where d.id=p_id and d.workspace_id=p_workspace and d.state='dead' and d.attempts<8 and d.created_at>now()-interval '7 days'
      and exists(select 1 from public.workspace_webhooks h where h.id=d.webhook_id and h.removed_at is null and not h.paused)
    returning d.id into v_id;
    if v_id is null then raise exception using errcode='22023',message='This delivery is unavailable for retry.'; end if;
  else raise exception using errcode='22023',message='Choose a supported webhook action.';
  end if;
  insert into public.workspace_audit(workspace_id,actor_wallet,action,subject) values(p_workspace,p_actor,'webhook.'||p_action,v_id::text);
  return v_id;
end;
$$;

create function public.read_workspace_webhooks(p_workspace uuid,p_actor text) returns jsonb
language plpgsql stable security invoker set search_path='' as $$
begin
  if public.workspace_role(p_workspace,p_actor) is null then raise exception using errcode='42501',message='Workspace membership is required.'; end if;
  return jsonb_build_object(
    'subscriptions',coalesce((select jsonb_agg(to_jsonb(h)) from (select id,label,endpoint,topics,paused,removed_at,created_at from public.workspace_webhooks where workspace_id=p_workspace and removed_at is null order by created_at desc limit 5)h),'[]'::jsonb),
    'deliveries',coalesce((select jsonb_agg(to_jsonb(d)) from (select id,webhook_id,topic,state,attempts,next_attempt_at,last_status,last_error,created_at,delivered_at from public.workspace_webhook_deliveries where workspace_id=p_workspace order by created_at desc,id desc limit 100)d),'[]'::jsonb),
    'suppressed',coalesce((select suppressed from public.workspace_webhook_limits where workspace_id=p_workspace),0),
    'coverage','Latest 100 deliveries; up to five active subscriptions, 100 new events per workspace per hour, 500 pending deliveries, eight attempts within seven days, and thirty days of delivery history. Paused subscriptions skip new events. An in-flight request cannot be recalled.');
end;
$$;

create function public.claim_workspace_webhook_deliveries(p_limit integer) returns setof public.workspace_webhook_deliveries
language plpgsql security invoker set search_path='' as $$
declare v_row public.workspace_webhook_deliveries%rowtype;
begin
  if p_limit is null or p_limit not between 1 and 10 then raise exception using errcode='22023',message='Choose a bounded delivery batch.'; end if;
  with expired as (
    select id from public.workspace_webhook_deliveries where state in ('queued','retry','inflight')
      and (created_at<=now()-interval '7 days' or (attempts>=8 and (lease_until is null or lease_until<=now())))
    order by created_at for update skip locked limit 100
  ) update public.workspace_webhook_deliveries d set state='dead',last_error='delivery-expired',lease_token=null,lease_until=null
    from expired e where d.id=e.id;
  for v_row in
    select d.* from public.workspace_webhook_deliveries d join public.workspace_webhooks h on h.id=d.webhook_id
    where h.removed_at is null and not h.paused and d.attempts<8 and d.created_at>now()-interval '7 days'
      and ((d.state in ('queued','retry') and d.next_attempt_at<=now()) or (d.state='inflight' and d.lease_until<=now()))
    order by d.next_attempt_at,d.id for update of d skip locked limit p_limit
  loop
    if v_row.state='inflight' then update public.workspace_webhook_attempts set completed_at=now(),outcome='lease-expired' where delivery_id=v_row.id and attempt=v_row.attempts and completed_at is null; end if;
    update public.workspace_webhook_deliveries set state='inflight',attempts=attempts+1,lease_token=gen_random_uuid(),lease_until=now()+interval '90 seconds'
      where id=v_row.id returning * into v_row;
    insert into public.workspace_webhook_attempts(delivery_id,attempt) values(v_row.id,v_row.attempts);
    return next v_row;
  end loop;
end;
$$;

create function public.finish_workspace_webhook_delivery(p_id uuid,p_token uuid,p_outcome text,p_status integer,p_delay integer default null) returns boolean
language plpgsql security invoker set search_path='' as $$
declare v_row public.workspace_webhook_deliveries%rowtype; v_state text;
begin
  if p_outcome is null or p_outcome not in ('delivered','http-retry','http-rejected','network-error','configuration-unavailable','subscription-unavailable','subscription-paused') or
    (p_status is not null and p_status not between 100 and 599) or
    (p_delay is not null and p_delay not between 0 and 86400) then raise exception using errcode='22023',message='Choose a supported delivery outcome.'; end if;
  select * into v_row from public.workspace_webhook_deliveries where id=p_id and state='inflight' and lease_token=p_token and lease_until>now() for update;
  if not found then return false; end if;
  if p_outcome='delivered' and (p_status is null or p_status not between 200 and 299) then raise exception using errcode='22023',message='Successful HTTP evidence is required.'; end if;
  v_state:=case when p_outcome='delivered' then 'delivered' when p_outcome in ('http-rejected','subscription-unavailable') or v_row.attempts>=8 then 'dead' else 'retry' end;
  update public.workspace_webhook_deliveries set state=v_state,last_status=p_status,last_error=case when p_outcome='delivered' then null else p_outcome end,
    delivered_at=case when v_state='delivered' then now() else null end,lease_token=null,lease_until=null,
    next_attempt_at=now()+make_interval(secs=>greatest(coalesce(p_delay,0),least(3600,30*power(2,v_row.attempts-1)::integer))) where id=p_id;
  update public.workspace_webhook_attempts set completed_at=now(),outcome=p_outcome,http_status=p_status where delivery_id=p_id and attempt=v_row.attempts and completed_at is null;
  return true;
end;
$$;

create function public.prune_workspace_webhook_history() returns integer
language plpgsql security invoker set search_path='' as $$
declare v_count integer;
begin
  with expired as (select id from public.workspace_webhook_deliveries where created_at<now()-interval '30 days'
    order by created_at for update skip locked limit 1000)
  delete from public.workspace_webhook_deliveries d using expired e where d.id=e.id;
  get diagnostics v_count=row_count;
  with expired as (select id from public.workspace_webhooks h where removed_at<now()-interval '30 days'
    and not exists(select 1 from public.workspace_webhook_deliveries d where d.webhook_id=h.id)
    order by removed_at limit 100)
  delete from public.workspace_webhooks h using expired e where h.id=e.id;
  return v_count;
end;
$$;

do $$ declare v_table text; begin
  foreach v_table in array array['workspace_webhooks','workspace_webhook_limits','workspace_webhook_deliveries','workspace_webhook_attempts'] loop
    execute format('alter table public.%I enable row level security',v_table);
    execute format('revoke all on public.%I from public,anon,authenticated',v_table);
    execute format('grant select,insert,update,delete on public.%I to service_role',v_table);
  end loop;
end; $$;
revoke all on function public.enqueue_workspace_webhook(uuid,text,text,jsonb),public.enqueue_release_webhook(),public.enqueue_transaction_webhook(),public.manage_workspace_webhook(uuid,text,text,uuid,text,text,text,text[]),public.read_workspace_webhooks(uuid,text),public.claim_workspace_webhook_deliveries(integer),public.finish_workspace_webhook_delivery(uuid,uuid,text,integer,integer),public.prune_workspace_webhook_history() from public,anon,authenticated;
grant execute on function public.enqueue_workspace_webhook(uuid,text,text,jsonb),public.enqueue_release_webhook(),public.enqueue_transaction_webhook(),public.manage_workspace_webhook(uuid,text,text,uuid,text,text,text,text[]),public.read_workspace_webhooks(uuid,text),public.claim_workspace_webhook_deliveries(integer),public.finish_workspace_webhook_delivery(uuid,uuid,text,integer,integer),public.prune_workspace_webhook_history() to service_role;
notify pgrst,'reload schema';
