-- Hosted default privileges also apply to new identity sequences.
-- Submission identifiers are allocated only by server-side handlers.
revoke all on sequence public.deployment_submissions_id_seq from public, anon, authenticated;
grant usage, select on sequence public.deployment_submissions_id_seq to service_role;
