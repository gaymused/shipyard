-- Append bounded terminal receipt snapshots without rewriting original lifecycle
-- evidence. Later settlement observations are distinct, immutable snapshots.
create table public.transaction_receipt_observations (
  environment_id text not null,
  tx_id text not null,
  digest text not null check (digest ~ '^0x[0-9a-f]{64}$'),
  phase text not null check (phase in ('finalized','failed','cancelled')),
  details jsonb not null check (jsonb_typeof(details)='object' and octet_length(details::text)<=32768),
  observed_at timestamptz not null default now(),
  primary key(environment_id,tx_id,digest),
  foreign key(environment_id,tx_id) references public.confirmed_transactions(environment_id,tx_id),
  check (digest='0x'||encode(sha256(convert_to(details::text,'UTF8')),'hex'))
);
create index transaction_receipt_latest_idx on public.transaction_receipt_observations(environment_id,tx_id,observed_at desc);
alter table public.transaction_receipt_observations enable row level security;
revoke all on public.transaction_receipt_observations from public,anon,authenticated;
grant select,insert on public.transaction_receipt_observations to service_role;
create trigger transaction_receipt_immutable before update or delete on public.transaction_receipt_observations
  for each row execute function public.reject_release_mutation();

create or replace function public.record_write_receipt_observation(p_evidence jsonb,p_details jsonb) returns boolean
language plpgsql security invoker set search_path='' as $$
declare
  v_environment text := p_evidence->>'environment_id';
  v_tx text := lower(p_evidence->>'tx_id');
  v_digest text;
begin
  if p_details is null or jsonb_typeof(p_details)<>'object' or p_details->'version' is distinct from '1'::jsonb or
    octet_length(p_details::text)>32768 or
    p_details-array['version','inputs','result','fees','transferredValue']<>'{}'::jsonb then
    raise exception 'A bounded supported public receipt snapshot is required.';
  end if;
  perform public.record_write_observation(p_evidence);
  -- The parent upsert locks this transaction, serializing concurrent snapshots.
  -- A stale nonterminal read can never create terminal receipt evidence.
  if p_evidence->>'phase' not in ('finalized','failed','cancelled') then return false; end if;
  v_digest := '0x'||encode(sha256(convert_to(p_details::text,'UTF8')),'hex');
  if exists(select 1 from public.transaction_receipt_observations where environment_id=v_environment and tx_id=v_tx and digest=v_digest) then return true; end if;
  if (select count(*) from public.transaction_receipt_observations where environment_id=v_environment and tx_id=v_tx)>=8 then return false; end if;
  insert into public.transaction_receipt_observations(environment_id,tx_id,digest,phase,details)
    values(v_environment,v_tx,v_digest,p_evidence->>'phase',p_details);
  return true;
end;
$$;
revoke all on function public.record_write_receipt_observation(jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.record_write_receipt_observation(jsonb,jsonb) to service_role;
notify pgrst, 'reload schema';
