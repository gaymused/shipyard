-- Wallet sessions are verified by the server. Browser database roles have no access.
-- All privileged changes repeat authorization under a workspace row lock.
revoke all on public.workspaces,public.workspace_members from public,anon,authenticated;
grant select,insert,update on public.workspaces to service_role;
grant select,insert,update,delete on public.workspace_members to service_role;
create table public.workspace_audit (
  id bigint generated always as identity primary key,
  workspace_id uuid not null references public.workspaces(id),
  actor_wallet text not null check (actor_wallet ~ '^0x[0-9a-f]{40}$'),
  action text not null,
  subject text not null,
  details jsonb not null default '{}'::jsonb check (octet_length(details::text)<=8192),
  created_at timestamptz not null default now()
);
create index workspace_audit_workspace_idx on public.workspace_audit(workspace_id,id desc);
create trigger workspace_audit_immutable before update or delete on public.workspace_audit
for each row execute function public.reject_release_mutation();

create table public.release_manifests (
  release_id uuid primary key references public.application_releases(id),
  deployment_id uuid not null references public.contract_deployments(id),
  publisher_wallet text not null check (publisher_wallet ~ '^0x[0-9a-f]{40}$'),
  manifest jsonb not null check (octet_length(manifest::text)<=65536),
  release_notes text not null check (length(release_notes)<=8000),
  documentation text not null check (length(documentation)<=16000),
  previous_release_id uuid references public.application_releases(id),
  migration_report text not null check (length(migration_report)<=8000)
);
create index release_manifests_deployment_idx on public.release_manifests(deployment_id);
create index release_manifests_previous_idx on public.release_manifests(previous_release_id);
create trigger release_manifest_immutable before update or delete on public.release_manifests
for each row execute function public.reject_release_mutation();

alter table public.workspace_audit enable row level security;
alter table public.release_manifests enable row level security;
revoke all on public.workspace_audit,public.release_manifests from public,anon,authenticated;
revoke all on sequence public.workspace_audit_id_seq from public,anon,authenticated;
grant select,insert on public.workspace_audit,public.release_manifests to service_role;
grant usage,select on sequence public.workspace_audit_id_seq to service_role;

create function public.workspace_role(p_workspace uuid,p_actor text) returns text
language sql stable security invoker set search_path='' as $$
  select case when lower(w.owner_wallet)=p_actor then 'owner'
    else (select m.role from public.workspace_members m where m.workspace_id=w.id and lower(m.wallet_address)=p_actor and m.role in ('editor','viewer')) end
  from public.workspaces w where w.id=p_workspace;
$$;

create function public.create_wallet_workspace(p_actor text,p_name text) returns uuid
language plpgsql security invoker set search_path='' as $$
declare v_id uuid;
begin
  if p_actor is null or p_actor !~ '^0x[0-9a-f]{40}$' or p_name is null or length(trim(p_name)) not between 1 and 120 then
    raise exception using errcode='22023',message='Provide a wallet and workspace name.';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_actor,8));
  if (select count(*) from public.workspaces where lower(owner_wallet)=p_actor)>=20 then
    raise exception using errcode='22023',message='Workspace limit reached.';
  end if;
  insert into public.workspaces(name,owner_wallet,is_private) values(trim(p_name),p_actor,true) returning id into v_id;
  insert into public.workspace_audit(workspace_id,actor_wallet,action,subject) values(v_id,p_actor,'workspace.created',v_id::text);
  return v_id;
end;
$$;

create function public.change_workspace_member(p_workspace uuid,p_actor text,p_wallet text,p_role text) returns void
language plpgsql security invoker set search_path='' as $$
declare v_owner text;
begin
  select lower(owner_wallet) into v_owner from public.workspaces where id=p_workspace for update;
  if v_owner is null or v_owner is distinct from p_actor then
    raise exception using errcode='42501',message='Only the workspace owner can change membership.';
  end if;
  if p_wallet is null or p_wallet !~ '^0x[0-9a-f]{40}$' or p_wallet=v_owner or p_role is null or p_role not in ('editor','viewer','remove') then
    raise exception using errcode='22023',message='Choose another wallet and a supported role.';
  end if;
  if p_role='remove' then
    delete from public.workspace_members where workspace_id=p_workspace and lower(wallet_address)=p_wallet;
  else
    if (select count(*) from public.workspace_members where workspace_id=p_workspace)>=50
      and not exists(select 1 from public.workspace_members where workspace_id=p_workspace and lower(wallet_address)=p_wallet) then
      raise exception using errcode='22023',message='Workspace member limit reached.';
    end if;
    delete from public.workspace_members where workspace_id=p_workspace and lower(wallet_address)=p_wallet;
    insert into public.workspace_members(workspace_id,wallet_address,role,invited_by) values(p_workspace,p_wallet,p_role,p_actor);
  end if;
  insert into public.workspace_audit(workspace_id,actor_wallet,action,subject,details)
    values(p_workspace,p_actor,'membership.changed',p_wallet,jsonb_build_object('role',p_role));
end;
$$;

create function public.create_workspace_application(p_workspace uuid,p_actor text,p_name text,p_description text) returns uuid
language plpgsql security invoker set search_path='' as $$
declare v_id uuid;
begin
  perform 1 from public.workspaces where id=p_workspace for update;
  if coalesce(public.workspace_role(p_workspace,p_actor),'') not in ('owner','editor') then
    raise exception using errcode='42501',message='This action requires workspace editing access.';
  end if;
  if p_name is null or length(trim(p_name)) not between 1 and 120 or p_description is null or length(p_description)>4000 then
    raise exception using errcode='22023',message='Application information is invalid.';
  end if;
  if (select count(*) from public.application_records where workspace_id=p_workspace)>=100 then
    raise exception using errcode='22023',message='Application limit reached.';
  end if;
  insert into public.application_records(workspace_id,owner_wallet,name,description) values(p_workspace,p_actor,trim(p_name),p_description) returning id into v_id;
  insert into public.workspace_audit(workspace_id,actor_wallet,action,subject) values(p_workspace,p_actor,'application.created',v_id::text);
  return v_id;
end;
$$;

create function public.publish_workspace_release(p_workspace uuid,p_actor text,p_application uuid,p_deployment uuid,p_label text,p_notes text,p_documentation text,p_previous uuid,p_migration text,p_sdk text) returns uuid
language plpgsql security invoker set search_path='' as $$
declare v_id uuid; v_deployment public.contract_deployments; v_source public.source_releases; v_environment public.consensus_environments; v_previous jsonb;
begin
  perform 1 from public.workspaces where id=p_workspace for update;
  if coalesce(public.workspace_role(p_workspace,p_actor),'') not in ('owner','editor') then
    raise exception using errcode='42501',message='This action requires workspace editing access.';
  end if;
  if not exists(select 1 from public.application_records where id=p_application and workspace_id=p_workspace) then
    raise exception using errcode='42501',message='Application is outside this workspace.';
  end if;
  select * into v_deployment from public.contract_deployments where id=p_deployment for share;
  if v_deployment.id is null or not v_deployment.source_matched or v_deployment.source_hash is null
    or coalesce(public.workspace_role(p_workspace,v_deployment.deployer_wallet),'') not in ('owner','editor') then
    raise exception using errcode='22023',message='Choose a source-matched deployment made by a current workspace publisher.';
  end if;
  if p_label is null or length(trim(p_label)) not between 1 and 80 or p_notes is null or length(p_notes)>8000
    or p_documentation is null or length(p_documentation)>16000 or p_migration is null or length(p_migration)>8000
    or p_sdk is null or length(p_sdk) not between 1 and 100 then
    raise exception using errcode='22023',message='Release information is invalid.';
  end if;
  if p_previous is not null and (length(trim(p_migration))=0 or not exists(select 1 from public.application_releases where id=p_previous and application_id=p_application)) then
    raise exception using errcode='22023',message='Choose a previous release of this application and describe its migration.';
  end if;
  if (select count(*) from public.application_releases where application_id=p_application)>=500 then
    raise exception using errcode='22023',message='Release limit reached.';
  end if;
  select * into strict v_source from public.source_releases where source_hash=v_deployment.source_hash;
  select * into strict v_environment from public.consensus_environments where identity=v_deployment.environment_id;
  if p_previous is not null then
    select jsonb_build_object('releaseId',r.id,'sourceHash',r.source_hash,'environmentId',d.environment_id,
      'sourceChanged',r.source_hash is distinct from v_source.source_hash,'environmentChanged',d.environment_id is distinct from v_deployment.environment_id)
      into v_previous from public.application_releases r join public.release_manifests m on m.release_id=r.id
      join public.contract_deployments d on d.id=m.deployment_id where r.id=p_previous;
    if v_previous is null then raise exception using errcode='22023',message='Previous release has no deployment manifest.'; end if;
  end if;
  insert into public.application_releases(application_id,source_hash,label,compatibility)
    values(p_application,v_source.source_hash,trim(p_label),jsonb_build_object('publisherSdk',p_sdk,'deploymentSdk',null,'runner',v_source.runner,'qualification',v_deployment.compatibility)) returning id into v_id;
  insert into public.release_manifests(release_id,deployment_id,publisher_wallet,manifest,release_notes,documentation,previous_release_id,migration_report)
    values(v_id,p_deployment,p_actor,jsonb_build_object('version',1,'releaseId',v_id,'sourceHash',v_source.source_hash,'runner',v_source.runner,'publisherSdk',p_sdk,'deploymentSdk',null,'previousRelease',v_previous,
      'deployment',jsonb_build_object('id',v_deployment.id,'address',v_deployment.address,'transactionId',v_deployment.deploy_tx,'environmentId',v_environment.identity,'network',v_environment.network,
        'chainId',v_environment.chain_id,'genesisHash',v_environment.genesis_hash,'consensusFingerprint',v_environment.consensus_fingerprint,'compatibility',v_deployment.compatibility,'sourceProvenance',v_deployment.source_provenance),
      'stateMigration','No state copy or blockchain rollback is performed by publishing this release.'),p_notes,p_documentation,p_previous,p_migration);
  insert into public.workspace_audit(workspace_id,actor_wallet,action,subject,details)
    values(p_workspace,p_actor,'release.published',v_id::text,jsonb_build_object('deploymentId',p_deployment,'previousReleaseId',p_previous));
  return v_id;
end;
$$;

revoke all on function public.workspace_role(uuid,text),public.create_wallet_workspace(text,text),public.change_workspace_member(uuid,text,text,text),public.create_workspace_application(uuid,text,text,text),public.publish_workspace_release(uuid,text,uuid,uuid,text,text,text,uuid,text,text) from public,anon,authenticated;
grant execute on function public.workspace_role(uuid,text),public.create_wallet_workspace(text,text),public.change_workspace_member(uuid,text,text,text),public.create_workspace_application(uuid,text,text,text),public.publish_workspace_release(uuid,text,uuid,uuid,text,text,text,uuid,text,text) to service_role;

create function public.list_wallet_workspaces(p_actor text) returns jsonb
language sql stable security invoker set search_path='' as $$
  select coalesce(jsonb_agg(row_to_json(t) order by t.created_at desc),'[]'::jsonb) from (
    select w.id,w.name,w.created_at,public.workspace_role(w.id,p_actor) as role from public.workspaces w
    where public.workspace_role(w.id,p_actor) is not null order by w.created_at desc limit 100
  ) t;
$$;

create function public.read_wallet_workspace(p_workspace uuid,p_actor text) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare v_role text; v_workspace jsonb;
begin
  perform 1 from public.workspaces where id=p_workspace for share;
  v_role:=public.workspace_role(p_workspace,p_actor);
  if v_role is null then raise exception using errcode='42501',message='Workspace is unavailable for this wallet.'; end if;
  select jsonb_build_object('id',id,'name',name,'owner',lower(owner_wallet),'role',v_role,'createdAt',created_at) into v_workspace from public.workspaces where id=p_workspace;
  return jsonb_build_object('workspace',v_workspace,
    'members',coalesce((select jsonb_agg(jsonb_build_object('wallet',wallet_address,'role',role)) from public.workspace_members where workspace_id=p_workspace),'[]'::jsonb),
    'applications',coalesce((select jsonb_agg(row_to_json(a)) from (select id,name,description,created_at from public.application_records where workspace_id=p_workspace order by created_at desc limit 100) a),'[]'::jsonb),
    'releases',coalesce((select jsonb_agg(row_to_json(r)) from (
      select r.id,r.application_id,r.label,r.source_hash,r.created_at,m.manifest,m.release_notes,m.documentation,m.previous_release_id,m.migration_report from public.application_releases r
      join public.application_records a on a.id=r.application_id join public.release_manifests m on m.release_id=r.id where a.workspace_id=p_workspace order by r.created_at desc limit 100) r),'[]'::jsonb),
    'audit',coalesce((select jsonb_agg(row_to_json(e)) from (select id,actor_wallet,action,subject,details,created_at from public.workspace_audit where workspace_id=p_workspace order by id desc limit 100) e),'[]'::jsonb),
    'transactions',coalesce((select jsonb_agg(row_to_json(t)) from (
      select t.environment_id,t.tx_id,t.address,t.sender,t.kind,t.method,t.phase,t.successful,t.execution_result,t.observed_at
      from public.confirmed_transactions t where exists(
        select 1 from public.release_manifests m join public.application_releases r on r.id=m.release_id
        join public.application_records a on a.id=r.application_id join public.contract_deployments d on d.id=m.deployment_id
        where a.workspace_id=p_workspace and d.environment_id=t.environment_id and d.address=t.address)
      order by t.observed_at desc limit 100) t),'[]'::jsonb),
    'limits',jsonb_build_object('applications',100,'recentReleases',100,'recentAuditEntries',100));
end;
$$;
revoke all on function public.list_wallet_workspaces(text),public.read_wallet_workspace(uuid,text) from public,anon,authenticated;
grant execute on function public.list_wallet_workspaces(text),public.read_wallet_workspace(uuid,text) to service_role;

create function public.read_workspace_release_source(p_workspace uuid,p_actor text,p_release uuid) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare v_source jsonb;
begin
  perform 1 from public.workspaces where id=p_workspace for share;
  if public.workspace_role(p_workspace,p_actor) is null then raise exception using errcode='42501',message='Workspace is unavailable for this wallet.'; end if;
  select jsonb_build_object('source',s.source,'sourceHash',s.source_hash,'runner',s.runner) into v_source
    from public.application_releases r join public.application_records a on a.id=r.application_id
    join public.source_releases s on s.source_hash=r.source_hash where r.id=p_release and a.workspace_id=p_workspace;
  if v_source is null then raise exception using errcode='42501',message='Release is unavailable for this workspace.'; end if;
  return v_source;
end;
$$;
revoke all on function public.read_workspace_release_source(uuid,text,uuid) from public,anon,authenticated;
grant execute on function public.read_workspace_release_source(uuid,text,uuid) to service_role;
