-- New releases pin an immutable, explicitly reviewed publisher configuration.
-- Historical release manifests and deployment presentation revisions are unchanged.
create function public.read_workspace_publishing_context(p_workspace uuid,p_actor text,p_deployment uuid) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare v_deployment public.contract_deployments; v_presentation public.deployment_presentations; v_network text;
begin
  perform 1 from public.workspaces where id=p_workspace for share;
  if coalesce(public.workspace_role(p_workspace,p_actor),'') not in ('owner','editor') then
    raise exception using errcode='42501',message='A current workspace publisher is required.';
  end if;
  select * into v_deployment from public.contract_deployments where id=p_deployment;
  if v_deployment.id is null or not v_deployment.source_matched or v_deployment.source_hash is null
    or coalesce(public.workspace_role(p_workspace,v_deployment.deployer_wallet),'') not in ('owner','editor') then
    raise exception using errcode='22023',message='Choose a source-matched deployment by a current publisher.';
  end if;
  select * into v_presentation from public.deployment_presentations where deployment_id=p_deployment order by revision desc limit 1;
  select network into strict v_network from public.consensus_environments where identity=v_deployment.environment_id;
  return jsonb_build_object('deployment',jsonb_build_object('id',v_deployment.id,'address',v_deployment.address,
      'network',v_network,'environmentId',v_deployment.environment_id,'sourceHash',v_deployment.source_hash,'schema',v_deployment.schema),
    'presentation',case when v_presentation.revision is null then null else jsonb_build_object('revision',v_presentation.revision,
      'publisher',v_presentation.publisher_wallet,'updatedAt',v_presentation.created_at,'presentation',v_presentation.presentation) end);
end;
$$;

create function public.publish_configured_workspace_release(p_workspace uuid,p_actor text,p_application uuid,p_deployment uuid,p_label text,p_notes text,p_documentation text,p_previous uuid,p_migration text,p_sdk text,p_presentation_revision integer,p_checked_at timestamptz) returns uuid
language plpgsql security invoker set search_path='' as $$
declare v_id uuid; v_deployment public.contract_deployments; v_source public.source_releases; v_environment public.consensus_environments; v_previous jsonb; v_presentation public.deployment_presentations; v_application public.application_records;
begin
  perform 1 from public.workspaces where id=p_workspace for update;
  if coalesce(public.workspace_role(p_workspace,p_actor),'') not in ('owner','editor') then
    raise exception using errcode='42501',message='This action requires workspace editing access.';
  end if;
  select * into v_application from public.application_records where id=p_application and workspace_id=p_workspace;
  if v_application.id is null then
    raise exception using errcode='42501',message='Application is outside this workspace.';
  end if;
  select * into v_deployment from public.contract_deployments where id=p_deployment for share;
  if v_deployment.id is null or not v_deployment.source_matched or v_deployment.source_hash is null
    or coalesce(public.workspace_role(p_workspace,v_deployment.deployer_wallet),'') not in ('owner','editor') then
    raise exception using errcode='22023',message='Choose a source-matched deployment made by a current workspace publisher.';
  end if;
  select * into v_presentation from public.deployment_presentations where deployment_id=p_deployment and revision=p_presentation_revision;
  if v_presentation.revision is null or v_presentation.publisher_wallet is distinct from v_deployment.deployer_wallet
    or p_checked_at is null or p_checked_at<now()-interval '5 minutes' or p_checked_at>now()+interval '1 minute' then
    raise exception using errcode='22023',message='Review a recorded action configuration and current runtime before publishing.';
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
    values(v_id,p_deployment,p_actor,jsonb_build_object('version',2,'releaseId',v_id,'sourceHash',v_source.source_hash,'runner',v_source.runner,'publisherSdk',p_sdk,'deploymentSdk',null,'previousRelease',v_previous,
      'application',jsonb_build_object('id',v_application.id,'name',v_application.name,'purpose',v_application.description),
      'presentation',jsonb_build_object('revision',v_presentation.revision,'publisher',v_presentation.publisher_wallet,
        'updatedAt',v_presentation.created_at,'presentation',v_presentation.presentation),
      'runtimeCheck',jsonb_build_object('checkedAt',p_checked_at,'source','matched','schema','matched','scope','Point-in-time check; not security review or future availability.'),
      'deployment',jsonb_build_object('id',v_deployment.id,'address',v_deployment.address,'transactionId',v_deployment.deploy_tx,'environmentId',v_environment.identity,'network',v_environment.network,
        'chainId',v_environment.chain_id,'genesisHash',v_environment.genesis_hash,'consensusFingerprint',v_environment.consensus_fingerprint,'compatibility',v_deployment.compatibility,'sourceProvenance',v_deployment.source_provenance),
      'stateMigration','No state copy or blockchain rollback is performed by publishing this release.'),p_notes,p_documentation,p_previous,p_migration);
  insert into public.workspace_audit(workspace_id,actor_wallet,action,subject,details)
    values(p_workspace,p_actor,'release.published',v_id::text,jsonb_build_object('deploymentId',p_deployment,'previousReleaseId',p_previous,'presentationRevision',p_presentation_revision,'runtimeCheckedAt',p_checked_at));
  return v_id;
end;
$$;

create function public.read_workspace_release_experience(p_workspace uuid,p_actor text,p_release uuid) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare v_result jsonb;
begin
  perform 1 from public.workspaces where id=p_workspace for share;
  if public.workspace_role(p_workspace,p_actor) is null then
    raise exception using errcode='42501',message='This workspace is unavailable for your wallet.';
  end if;
  select jsonb_build_object('release',jsonb_build_object('id',r.id,'label',r.label,'manifest',m.manifest,
      'documentation',m.documentation,'notes',m.release_notes,'migrationReport',m.migration_report),
    'presentation',m.manifest->'presentation',
    'deployment',jsonb_build_object('id',d.id,'address',d.address,'network',e.network,'environmentId',e.identity,
      'transactionId',d.deploy_tx,'deployer',d.deployer_wallet,'sourceMatched',d.source_matched,'sourceHash',d.source_hash,
      'compatibility',d.compatibility,'deployedAt',d.deployed_at,'confirmedAt',d.confirmed_at)) into v_result
    from public.application_releases r join public.application_records a on a.id=r.application_id
    join public.release_manifests m on m.release_id=r.id join public.contract_deployments d on d.id=m.deployment_id
    join public.consensus_environments e on e.identity=d.environment_id where r.id=p_release and a.workspace_id=p_workspace;
  if v_result is null then raise exception using errcode='42501',message='This release is unavailable for your workspace.'; end if;
  return v_result;
end;
$$;

revoke all on function public.read_workspace_publishing_context(uuid,text,uuid),public.publish_configured_workspace_release(uuid,text,uuid,uuid,text,text,text,uuid,text,text,integer,timestamptz),public.read_workspace_release_experience(uuid,text,uuid) from public,anon,authenticated;
grant execute on function public.read_workspace_publishing_context(uuid,text,uuid),public.publish_configured_workspace_release(uuid,text,uuid,uuid,text,text,text,uuid,text,text,integer,timestamptz),public.read_workspace_release_experience(uuid,text,uuid) to service_role;
notify pgrst,'reload schema';
