begin;
create table public.document_access_codes (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.documents(id) on delete cascade,
  code_hash text not null unique check (code_hash ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  revoked_at timestamptz,
  check (expires_at > created_at)
);
create index document_access_codes_document_id on public.document_access_codes (document_id);
alter table public.document_access_codes enable row level security;
revoke all on public.document_access_codes from public, anon, authenticated;
grant select, insert, update on public.document_access_codes to service_role;
commit;
