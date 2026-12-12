-- Cover the receipt foreign key independently of the address-scoped unique key.
-- This supports receipt joins and referenced-row integrity checks.
create index contract_deployments_receipt_idx
  on public.contract_deployments(environment_id, deploy_tx);
