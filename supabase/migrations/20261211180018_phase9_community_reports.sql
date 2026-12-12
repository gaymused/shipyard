-- Community reports are allegations, never automatic reputation or listing proof.
create table public.community_moderators (
  wallet text primary key check(wallet ~ '^0x[0-9a-f]{40}$'),
  created_at timestamptz not null default now()
);
create table public.application_reports (
  id uuid primary key default gen_random_uuid(),
  deployment_id uuid not null references public.contract_deployments(id),
  reporter_wallet text not null check(reporter_wallet ~ '^0x[0-9a-f]{40}$'),
  category text not null check(category in ('misleading-description','impersonation','spam','unsafe-action','other')),
  details text not null check(length(trim(details)) between 10 and 2000),
  status text not null default 'open' check(status in ('open','publisher-responded','resolved','dismissed','withdrawn')),
  revision integer not null default 1 check(revision between 1 and 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index application_reports_one_active_idx on public.application_reports(deployment_id,reporter_wallet) where status in ('open','publisher-responded');
create index application_reports_deployment_idx on public.application_reports(deployment_id,updated_at desc);
create index application_reports_reporter_idx on public.application_reports(reporter_wallet,created_at desc);
create table public.application_report_updates (
  report_id uuid not null references public.application_reports(id),
  revision integer not null,
  actor_wallet text not null check(actor_wallet ~ '^0x[0-9a-f]{40}$'),
  actor_role text not null check(actor_role in ('reporter','publisher','moderator')),
  status text not null check(status in ('open','publisher-responded','resolved','dismissed','withdrawn')),
  message text not null check(length(trim(message)) between 1 and 2000),
  created_at timestamptz not null default now(),
  primary key(report_id,revision)
);
create trigger application_report_update_immutable before update or delete on public.application_report_updates
for each row execute function public.reject_release_mutation();

create function public.file_application_report(p_deployment uuid,p_actor text,p_category text,p_details text,p_chain bigint) returns uuid
language plpgsql security invoker set search_path='' as $$
declare v_id uuid; v_chain bigint;
begin
  select e.chain_id into v_chain from public.contract_deployments d join public.consensus_environments e on e.identity=d.environment_id where d.id=p_deployment for share of d;
  if v_chain is null or p_actor is null or p_actor!~'^0x[0-9a-f]{40}$' or (p_chain is not null and p_chain<>v_chain) then
    raise exception using errcode='42501',message='Choose an exact recorded deployment and a session on its supported chain.';
  end if;
  if p_category is null or p_category not in ('misleading-description','impersonation','spam','unsafe-action','other') or p_details is null or length(trim(p_details)) not between 10 and 2000 then
    raise exception using errcode='22023',message='Choose a report category and factual explanation.';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_actor,19));
  perform pg_advisory_xact_lock(736819247);
  if (select count(*) from public.application_reports where reporter_wallet=p_actor and created_at>now()-interval '1 hour')>=3
    or (select count(*) from public.application_reports where deployment_id=p_deployment and status in ('open','publisher-responded'))>=50
    or (select count(*) from public.application_reports where created_at>now()-interval '1 day')>=500 then
    raise exception using errcode='22023',message='The bounded report queue is full. Retry later.';
  end if;
  insert into public.application_reports(deployment_id,reporter_wallet,category,details) values(p_deployment,p_actor,p_category,trim(p_details)) returning id into v_id;
  insert into public.application_report_updates(report_id,revision,actor_wallet,actor_role,status,message)
    values(v_id,1,p_actor,'reporter','open','Report submitted for review.');
  return v_id;
end;
$$;

create function public.update_application_report(p_report uuid,p_actor text,p_revision integer,p_action text,p_message text,p_chain bigint) returns integer
language plpgsql security invoker set search_path='' as $$
declare v_report public.application_reports; v_publisher text; v_chain bigint; v_status text; v_role text;
begin
  select * into v_report from public.application_reports where id=p_report for update;
  if not found then raise exception using errcode='42501',message='Report is unavailable.'; end if;
  select d.deployer_wallet,e.chain_id into v_publisher,v_chain from public.contract_deployments d join public.consensus_environments e on e.identity=d.environment_id where d.id=v_report.deployment_id;
  if p_chain is not null and p_chain<>v_chain then raise exception using errcode='42501',message='This session does not cover the report chain.'; end if;
  if p_action='withdraw' and p_actor=v_report.reporter_wallet then v_status:='withdrawn';v_role:='reporter';
  elsif p_action='respond' and p_actor=v_publisher then v_status:='publisher-responded';v_role:='publisher';
  elsif p_action in ('resolve','dismiss') and exists(select 1 from public.community_moderators where wallet=p_actor) then
    v_status:=case when p_action='resolve' then 'resolved' else 'dismissed' end;v_role:='moderator';
  else raise exception using errcode='42501',message='This report action requires its reporter, recorded publisher or an appointed moderator.'; end if;
  if p_revision is distinct from v_report.revision then raise exception using errcode='PT409',message='The report changed. Reload before updating.'; end if;
  if v_report.status not in ('open','publisher-responded') or v_report.revision>=1000 or p_message is null or length(trim(p_message)) not between 1 and 2000 then
    raise exception using errcode='22023',message='Choose an open report and a bounded explanation.';
  end if;
  update public.application_reports set status=v_status,revision=revision+1,updated_at=now() where id=p_report;
  insert into public.application_report_updates(report_id,revision,actor_wallet,actor_role,status,message)
    values(p_report,v_report.revision+1,p_actor,v_role,v_status,trim(p_message));
  return v_report.revision+1;
end;
$$;

create function public.read_application_reports(p_deployment uuid,p_actor text,p_chain bigint) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare v_publisher text; v_chain bigint; v_moderator boolean;
begin
  select d.deployer_wallet,e.chain_id into v_publisher,v_chain from public.contract_deployments d join public.consensus_environments e on e.identity=d.environment_id where d.id=p_deployment;
  if v_chain is null or p_actor is null or p_actor!~'^0x[0-9a-f]{40}$' or (p_chain is not null and p_chain<>v_chain) then raise exception using errcode='42501',message='Choose a supported wallet session and recorded deployment.'; end if;
  v_moderator:=exists(select 1 from public.community_moderators where wallet=p_actor);
  return jsonb_build_object('publisher',p_actor=v_publisher,'moderator',v_moderator,
    'reports',coalesce((select jsonb_agg(to_jsonb(r)||jsonb_build_object('updates',coalesce((select jsonb_agg(to_jsonb(u) order by u.revision) from public.application_report_updates u where u.report_id=r.id),'[]'::jsonb))) from (
      select * from public.application_reports where deployment_id=p_deployment and (reporter_wallet=p_actor or p_actor=v_publisher or v_moderator) order by updated_at desc,id limit 50
    )r),'[]'::jsonb),'coverage','Latest fifty reports visible to this reporter, recorded publisher or appointed moderator. Report text is not public.');
end;
$$;
do $$ declare v_table text; begin
  foreach v_table in array array['community_moderators','application_reports','application_report_updates'] loop
    execute format('alter table public.%I enable row level security',v_table);
    execute format('revoke all on public.%I from public,anon,authenticated',v_table);
  end loop;
end; $$;
grant select,insert,delete on public.community_moderators to service_role;
grant select,insert,update on public.application_reports to service_role;
grant select,insert on public.application_report_updates to service_role;
revoke all on function public.file_application_report(uuid,text,text,text,bigint),public.update_application_report(uuid,text,integer,text,text,bigint),public.read_application_reports(uuid,text,bigint) from public,anon,authenticated;
grant execute on function public.file_application_report(uuid,text,text,text,bigint),public.update_application_report(uuid,text,integer,text,text,bigint),public.read_application_reports(uuid,text,bigint) to service_role;
notify pgrst,'reload schema';
create index if not exists confirmed_transactions_usage_idx on public.confirmed_transactions(environment_id,address,observed_at desc)
where kind='write' and phase='finalized' and successful;
create function public.read_recorded_application_usage(p_deployments uuid[]) returns jsonb
language plpgsql stable security invoker set search_path='' as $$
begin
  if p_deployments is null or cardinality(p_deployments)>50 then raise exception using errcode='22023',message='Choose at most fifty recorded deployments.'; end if;
  return coalesce((select jsonb_agg(to_jsonb(u)) from (
    select d.id as deployment_id,count(t.tx_id)::text as successful_writes,count(distinct t.sender)::text as submitting_wallets,max(t.observed_at) as last_observed_at
    from public.contract_deployments d left join public.confirmed_transactions t on t.environment_id=d.environment_id and t.address=d.address and t.kind='write' and t.phase='finalized' and t.successful
    where d.id=any(p_deployments) group by d.id
  )u),'[]'::jsonb);
end;
$$;
revoke all on function public.read_recorded_application_usage(uuid[]) from public,anon,authenticated;
grant execute on function public.read_recorded_application_usage(uuid[]) to service_role;
