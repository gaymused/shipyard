-- Stale optimistic revisions are application conflicts, not serialization failures.
create or replace function public.update_workspace_incident(p_workspace uuid,p_actor text,p_incident uuid,p_expected integer,p_status text,p_severity text,p_assignee text,p_message text) returns integer
language plpgsql security invoker set search_path='' as $$
declare v_incident public.workspace_incidents; v_audit bigint; v_revision integer;
begin
  perform 1 from public.workspaces where id=p_workspace for update;
  if coalesce(public.workspace_role(p_workspace,p_actor),'') not in ('owner','editor') then raise exception using errcode='42501',message='A current workspace publisher is required.'; end if;
  select * into v_incident from public.workspace_incidents where id=p_incident and workspace_id=p_workspace for update;
  if v_incident.id is null then raise exception using errcode='42501',message='Incident unavailable in this workspace.'; end if;
  if p_expected is distinct from v_incident.revision then raise exception using errcode='PT409',message='Incident changed; reload before updating.'; end if;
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
notify pgrst, 'reload schema';
