-- Private incident records and immutable, paginated workspace history.
create table public.workspace_incidents (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id),
  application_id uuid references public.application_records(id),
  release_id uuid references public.application_releases(id),
  title text not null check(length(title) between 1 and 140),
  description text not null check(length(description) between 1 and 4000),
  severity text not null check(severity in ('low','medium','high','critical')),
  status text not null check(status in ('investigating','identified','monitoring','resolved')),
  assigned_wallet text not null check(assigned_wallet ~ '^0x[0-9a-f]{40}$'),
  reported_by text not null check(reported_by ~ '^0x[0-9a-f]{40}$'),
  evidence jsonb not null default '{}'::jsonb check(octet_length(evidence::text)<=8192),
  revision integer not null default 1 check(revision between 1 and 10000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  resolved_at timestamptz
);
create index workspace_incidents_queue_idx on public.workspace_incidents(workspace_id,status,updated_at desc,id);
create index workspace_incidents_application_idx on public.workspace_incidents(application_id);
create index workspace_incidents_release_idx on public.workspace_incidents(release_id);
create table public.workspace_incident_updates (
  incident_id uuid not null references public.workspace_incidents(id),
  revision integer not null,
  audit_id bigint not null unique references public.workspace_audit(id),
  actor_wallet text not null check(actor_wallet ~ '^0x[0-9a-f]{40}$'),
  status text not null,
  severity text not null,
  assigned_wallet text not null,
  message text not null check(length(message) between 1 and 4000),
  created_at timestamptz not null default now(),
  primary key(incident_id,revision)
);
create trigger workspace_incident_update_immutable before update or delete on public.workspace_incident_updates
  for each row execute function public.reject_release_mutation();
alter table public.workspace_incidents enable row level security;
alter table public.workspace_incident_updates enable row level security;
revoke all on public.workspace_incidents,public.workspace_incident_updates from public,anon,authenticated;
grant select,insert,update on public.workspace_incidents to service_role;
grant select,insert on public.workspace_incident_updates to service_role;

create function public.create_workspace_incident(p_workspace uuid,p_actor text,p_application uuid,p_release uuid,p_title text,p_description text,p_severity text,p_assignee text,p_transaction text) returns uuid
language plpgsql security invoker set search_path='' as $$
declare v_id uuid; v_audit bigint; v_application uuid:=p_application; v_deployment public.contract_deployments; v_evidence jsonb:='{}'::jsonb;
begin
  perform 1 from public.workspaces where id=p_workspace for update;
  if coalesce(public.workspace_role(p_workspace,p_actor),'') not in ('owner','editor') then
    raise exception using errcode='42501',message='A current workspace publisher is required.';
  end if;
  if p_title is null or length(trim(p_title)) not between 1 and 140 or p_description is null or length(trim(p_description)) not between 1 and 4000 or
    p_severity is null or p_severity not in ('low','medium','high','critical') or
    coalesce(public.workspace_role(p_workspace,p_assignee),'') not in ('owner','editor') then
    raise exception using errcode='22023',message='Provide incident details and a current publisher assignee.';
  end if;
  if (select count(*) from public.workspace_incidents where workspace_id=p_workspace)>=5000 or
    (select count(*) from public.workspace_incidents where workspace_id=p_workspace and status<>'resolved')>=100 then
    raise exception using errcode='22023',message='The workspace incident limit is reached.';
  end if;
  if p_release is not null then
    select r.application_id into v_application from public.application_releases r
      join public.application_records a on a.id=r.application_id
      where r.id=p_release and a.workspace_id=p_workspace;
    if v_application is null or (p_application is not null and p_application<>v_application) then
      raise exception using errcode='22023',message='Choose a release of this workspace application.';
    end if;
    select d.* into strict v_deployment from public.release_manifests m join public.contract_deployments d on d.id=m.deployment_id where m.release_id=p_release;
    v_evidence:=jsonb_build_object('releaseId',p_release,'deploymentId',v_deployment.id,'environmentId',v_deployment.environment_id,'address',v_deployment.address,'sourceHash',v_deployment.source_hash);
  end if;
  if v_application is not null and not exists(select 1 from public.application_records where id=v_application and workspace_id=p_workspace) then
    raise exception using errcode='22023',message='Choose an application in this workspace.';
  end if;
  if p_transaction is not null then
    if p_release is null or p_transaction !~ '^0x[0-9a-f]{64}$' then raise exception using errcode='22023',message='A recorded transaction requires its exact released deployment.'; end if;
    select v_evidence||jsonb_build_object('transaction',jsonb_build_object('id',t.tx_id,'phase',t.phase,'successful',t.successful,'executionResult',t.execution_result,'observedAt',t.observed_at)) into v_evidence
      from public.confirmed_transactions t where t.environment_id=v_deployment.environment_id and t.address=v_deployment.address and t.tx_id=p_transaction;
    if v_evidence is null then raise exception using errcode='22023',message='The transaction has no observation for this exact released deployment.'; end if;
  end if;
  insert into public.workspace_incidents(workspace_id,application_id,release_id,title,description,severity,status,assigned_wallet,reported_by,evidence)
    values(p_workspace,v_application,p_release,trim(p_title),trim(p_description),p_severity,'investigating',p_assignee,p_actor,v_evidence) returning id into v_id;
  insert into public.workspace_audit(workspace_id,actor_wallet,action,subject,details)
    values(p_workspace,p_actor,'incident.created',v_id::text,jsonb_build_object('revision',1,'status','investigating','severity',p_severity,'assignee',p_assignee,'applicationId',v_application,'releaseId',p_release)) returning id into v_audit;
  insert into public.workspace_incident_updates(incident_id,revision,audit_id,actor_wallet,status,severity,assigned_wallet,message)
    values(v_id,1,v_audit,p_actor,'investigating',p_severity,p_assignee,trim(p_description));
  return v_id;
end;
$$;

create function public.update_workspace_incident(p_workspace uuid,p_actor text,p_incident uuid,p_expected integer,p_status text,p_severity text,p_assignee text,p_message text) returns integer
language plpgsql security invoker set search_path='' as $$
declare v_incident public.workspace_incidents; v_audit bigint; v_revision integer;
begin
  perform 1 from public.workspaces where id=p_workspace for update;
  if coalesce(public.workspace_role(p_workspace,p_actor),'') not in ('owner','editor') then raise exception using errcode='42501',message='A current workspace publisher is required.'; end if;
  select * into v_incident from public.workspace_incidents where id=p_incident and workspace_id=p_workspace for update;
  if v_incident.id is null then raise exception using errcode='42501',message='Incident unavailable in this workspace.'; end if;
  if p_expected is distinct from v_incident.revision then raise exception using errcode='40001',message='Incident changed; reload before updating.'; end if;
  if v_incident.revision>=10000 or p_message is null or length(trim(p_message)) not between 1 and 4000 or
    p_status is null or p_status not in ('investigating','identified','monitoring','resolved') or
    p_severity is null or p_severity not in ('low','medium','high','critical') or
    coalesce(public.workspace_role(p_workspace,p_assignee),'') not in ('owner','editor') or
    (v_incident.status='resolved' and p_status not in ('resolved','investigating')) then
    raise exception using errcode='22023',message='Provide a current publisher, supported status, severity, and a bounded update. Reopen a resolved incident by investigating.';
  end if;
  if v_incident.status='resolved' and p_status<>'resolved' and (select count(*) from public.workspace_incidents where workspace_id=p_workspace and status<>'resolved')>=100 then
    raise exception using errcode='22023',message='Open incident limit reached.';
  end if;
  v_revision:=v_incident.revision+1;
  update public.workspace_incidents set status=p_status,severity=p_severity,assigned_wallet=p_assignee,revision=v_revision,updated_at=clock_timestamp(),
    resolved_at=case when p_status='resolved' then coalesce(resolved_at,clock_timestamp()) else null end where id=p_incident;
  insert into public.workspace_audit(workspace_id,actor_wallet,action,subject,details)
    values(p_workspace,p_actor,'incident.updated',p_incident::text,jsonb_build_object('revision',v_revision,'previousStatus',v_incident.status,'status',p_status,'severity',p_severity,'assignee',p_assignee)) returning id into v_audit;
  insert into public.workspace_incident_updates(incident_id,revision,audit_id,actor_wallet,status,severity,assigned_wallet,message)
    values(p_incident,v_revision,v_audit,p_actor,p_status,p_severity,p_assignee,trim(p_message));
  return v_revision;
end;
$$;

create function public.read_workspace_incidents(p_workspace uuid,p_actor text) returns jsonb
language plpgsql security invoker set search_path='' as $$
begin
  perform 1 from public.workspaces where id=p_workspace for share;
  if public.workspace_role(p_workspace,p_actor) is null then raise exception using errcode='42501',message='Workspace membership required.'; end if;
  return jsonb_build_object('incidents',coalesce((select jsonb_agg(to_jsonb(i)) from (
    select id,application_id,release_id,title,description,severity,status,assigned_wallet,reported_by,evidence,revision,created_at,updated_at,resolved_at
    from public.workspace_incidents where workspace_id=p_workspace order by (status='resolved'),updated_at desc,id desc limit 100)i),'[]'::jsonb),
    'coverage','Up to 100 open incidents followed by recent resolved records, at most 100 shown. All incident updates remain available in paginated workspace history. These are publisher reports; linked protocol evidence is a recorded observation, not a fresh network inspection.');
end;
$$;

create function public.read_workspace_history_page(p_workspace uuid,p_actor text,p_section text,p_incident uuid,p_snapshot bigint,p_before bigint,p_limit integer) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare v_max bigint; v_snapshot bigint; v_rows jsonb; v_more boolean;
begin
  -- Workspace mutations serialize under this same row. A high-water audit ID
  -- therefore excludes later application writes, including incident revisions.
  perform 1 from public.workspaces where id=p_workspace for share;
  if public.workspace_role(p_workspace,p_actor) is null then raise exception using errcode='42501',message='Workspace membership required.'; end if;
  if p_section is null or p_section not in ('audit','releases','incident') or p_limit is null or p_limit not between 1 and 100 or
    (p_section='incident' and not exists(select 1 from public.workspace_incidents where id=p_incident and workspace_id=p_workspace)) then
    raise exception using errcode='22023',message='Choose a supported bounded history page.';
  end if;
  select coalesce(max(id),0) into v_max from public.workspace_audit where workspace_id=p_workspace;
  v_snapshot:=coalesce(p_snapshot,v_max);
  if v_snapshot<0 or v_snapshot>v_max or (p_before is not null and (p_before<1 or p_before>v_snapshot)) then
    raise exception using errcode='22023',message='History boundary unavailable.';
  end if;
  with candidates as (
    select e.id,jsonb_build_object('historyId',e.id::text,'actor',e.actor_wallet,'action',e.action,'subject',e.subject,'createdAt',e.created_at,
      'details',case when p_section='releases' then
        jsonb_build_object('releaseId',r.id,'applicationId',r.application_id,'label',r.label,'sourceHash',r.source_hash,'manifest',m.manifest,'releaseNotes',m.release_notes,'documentation',m.documentation,'previousReleaseId',m.previous_release_id,'migrationReport',m.migration_report)
      when p_section='incident' then jsonb_build_object('incidentId',u.incident_id,'revision',u.revision,'status',u.status,'severity',u.severity,'assignee',u.assigned_wallet,'message',u.message)
      else e.details end) as item
    from public.workspace_audit e
    left join public.application_releases r on p_section='releases' and e.action='release.published' and e.subject=r.id::text
      and exists(select 1 from public.application_records a where a.id=r.application_id and a.workspace_id=p_workspace)
    left join public.release_manifests m on m.release_id=r.id
    left join public.workspace_incident_updates u on p_section='incident' and u.audit_id=e.id and u.incident_id=p_incident
    where e.workspace_id=p_workspace and e.id<=v_snapshot and (p_before is null or e.id<p_before)
      and (p_section='audit' or (p_section='releases' and r.id is not null) or (p_section='incident' and u.audit_id is not null))
    order by e.id desc limit p_limit+1
  ) select coalesce(jsonb_agg(item order by id desc),'[]'::jsonb) into v_rows from candidates;
  v_more:=jsonb_array_length(v_rows)>p_limit;
  if v_more then v_rows:=v_rows-(jsonb_array_length(v_rows)-1); end if;
  return jsonb_build_object('section',p_section,'snapshot',v_snapshot::text,'rows',v_rows,'hasMore',v_more,
    'nextBefore',case when v_more then v_rows->-1->>'historyId' else null end,
    'coverage','Immutable records through the captured audit high-water mark. Newer events require a fresh history view. Membership is checked for every page. No automatic audit or incident-history deletion schedule is configured.');
end;
$$;
revoke all on function public.create_workspace_incident(uuid,text,uuid,uuid,text,text,text,text,text),public.update_workspace_incident(uuid,text,uuid,integer,text,text,text,text),public.read_workspace_incidents(uuid,text),public.read_workspace_history_page(uuid,text,text,uuid,bigint,bigint,integer) from public,anon,authenticated;
grant execute on function public.create_workspace_incident(uuid,text,uuid,uuid,text,text,text,text,text),public.update_workspace_incident(uuid,text,uuid,integer,text,text,text,text),public.read_workspace_incidents(uuid,text),public.read_workspace_history_page(uuid,text,text,uuid,bigint,bigint,integer) to service_role;
notify pgrst,'reload schema';
