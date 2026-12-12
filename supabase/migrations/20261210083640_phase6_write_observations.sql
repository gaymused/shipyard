-- Store server-observed write lifecycles without allowing stale reads to replace
-- terminal outcomes or transactions to change sender, target, or environment.
create or replace function public.record_write_observation(p_evidence jsonb) returns boolean
language plpgsql security invoker set search_path='' as $$
declare
  v_environment text := p_evidence->>'environment_id';
  v_tx text := lower(p_evidence->>'tx_id');
  v_sender text := lower(p_evidence->>'sender');
  v_address text := lower(p_evidence->>'address');
  v_phase text := p_evidence->>'phase';
  v_success boolean := (p_evidence->>'successful')::boolean;
begin
  if octet_length(p_evidence::text)>65536 or p_evidence->>'kind' is distinct from 'write' or
    v_phase is null or v_phase not in ('submitted','queued','executing','decided','finalized','failed','cancelled','unresolved') or
    v_sender is null or v_address is null or v_tx is null or v_success is null then
    raise exception 'A bounded server-observed write identity and lifecycle are required.';
  end if;
  if v_success and (v_phase<>'finalized' or p_evidence->>'execution_result' is distinct from 'FINISHED_WITH_RETURN') then
    raise exception 'Successful writes require finalized successful execution.';
  end if;
  if v_phase='finalized' and not v_success then raise exception 'Unconfirmed execution cannot be finalized as successful.'; end if;
  if v_phase='failed' and coalesce(p_evidence->>'execution_result','') not in ('FINISHED_WITH_ERROR','TIMEOUT','NONDET_DISAGREE','DETERMINISTIC_VIOLATION') then
    raise exception 'A failed write requires a supported failed execution result.';
  end if;
  insert into public.confirmed_transactions(environment_id,tx_id,sender,kind,address,method,phase,successful,execution_result,chain_created_at,evidence)
  values(v_environment,v_tx,v_sender,'write',v_address,p_evidence->>'method',v_phase,v_success,p_evidence->>'execution_result',(p_evidence->>'chain_created_at')::timestamptz,p_evidence)
  on conflict(environment_id,tx_id) do update set
    observed_at=now(),
    method=coalesce(public.confirmed_transactions.method,excluded.method),
    phase=case when public.confirmed_transactions.phase in ('finalized','failed','cancelled') then public.confirmed_transactions.phase
      when excluded.phase in ('finalized','failed','cancelled') then excluded.phase
      when public.confirmed_transactions.phase='decided' then 'decided'
      when public.confirmed_transactions.phase='executing' and excluded.phase in ('submitted','queued','unresolved') then 'executing'
      when public.confirmed_transactions.phase='queued' and excluded.phase in ('submitted','unresolved') then 'queued'
      else excluded.phase end,
    successful=case when public.confirmed_transactions.phase in ('finalized','failed','cancelled') then public.confirmed_transactions.successful else excluded.successful end,
    execution_result=case when public.confirmed_transactions.phase in ('finalized','failed','cancelled') then public.confirmed_transactions.execution_result else excluded.execution_result end,
    chain_created_at=coalesce(public.confirmed_transactions.chain_created_at,excluded.chain_created_at),
    evidence=case when public.confirmed_transactions.phase in ('finalized','failed','cancelled') then public.confirmed_transactions.evidence else excluded.evidence end
  where public.confirmed_transactions.sender=excluded.sender and public.confirmed_transactions.address=excluded.address and public.confirmed_transactions.kind='write'
    and (public.confirmed_transactions.method is null or excluded.method is null or public.confirmed_transactions.method=excluded.method)
    and not(public.confirmed_transactions.phase in ('finalized','failed','cancelled') and excluded.phase in ('finalized','failed','cancelled') and public.confirmed_transactions.phase<>excluded.phase);
  if not found then raise exception 'Conflicting write identity or terminal outcome.'; end if;
  return true;
end;
$$;
revoke all on function public.record_write_observation(jsonb) from public,anon,authenticated;
grant execute on function public.record_write_observation(jsonb) to service_role;
