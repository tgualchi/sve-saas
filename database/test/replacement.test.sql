-- Synthetic PostgreSQL fixture. Do not run on a live project.
create role anon;
create role authenticated;
create schema auth;
create function auth.uid() returns uuid language sql as
$$select nullif(current_setting('test.user_id',true),'')::uuid$$;
grant usage on schema auth to authenticated, anon;
create table public.professionals (id uuid primary key, auth_user_id uuid not null);
create table public.patients (
  id uuid primary key, professional_id uuid not null, full_name text, dni text, birth_date date
);
create table public.documents (
  id uuid primary key default gen_random_uuid(), professional_id uuid not null, patient_id uuid not null,
  public_code text not null unique, status text default 'VALIDO', document_type text not null,
  diagnosis text, treatment text, observations text, license_from date, license_to date
);
grant select on public.professionals to authenticated;
grant select, update on public.patients to authenticated;
grant select, insert, update on public.documents to authenticated;
alter table public.patients enable row level security;
alter table public.documents enable row level security;
create policy patients_owner on public.patients to authenticated
  using (exists(select 1 from public.professionals p where p.id = professional_id and p.auth_user_id = auth.uid()));
create policy docs_owner on public.documents to authenticated
  using (exists(select 1 from public.professionals p where p.id = professional_id and p.auth_user_id = auth.uid()));

insert into public.professionals values
 ('00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000011'),
 ('00000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000022');
insert into public.patients values (
 '00000000-0000-0000-0000-000000000003','00000000-0000-0000-0000-000000000001','Original ficticio','FICTICIO','2000-01-01'
);
insert into public.documents(id,professional_id,patient_id,public_code,document_type) values
 ('00000000-0000-0000-0000-000000000004','00000000-0000-0000-0000-000000000001',
  '00000000-0000-0000-0000-000000000003','T3ST-ORIG-0000-0000','Informe');
