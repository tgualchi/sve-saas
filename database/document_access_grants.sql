-- Apply only after a verified backup, before deploying the new API.
begin;
create table public.document_access_grants (
  document_id uuid not null references public.documents(id) on delete cascade,
  recipient_email text not null check (length(recipient_email) <= 254 and recipient_email = lower(trim(recipient_email))),
  expires_at timestamptz not null,
  primary key (document_id, recipient_email)
);
alter table public.document_access_grants enable row level security;
revoke all on public.document_access_grants from public, anon, authenticated;
grant select, insert, update, delete on public.document_access_grants to service_role;
commit;
