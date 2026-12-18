-- Apply in staging first, before deploying this branch. No documents are deleted.
begin;

alter table public.documents
  add column if not exists patient_identity_snapshot jsonb,
  add column if not exists voided_at timestamptz;

-- For previously issued documents this freezes the identity currently linked
-- to the record; it cannot reconstruct data from an earlier correction.
update public.documents as d
set patient_identity_snapshot = jsonb_build_object(
  'full_name', p.full_name, 'dni', p.dni, 'birth_date', p.birth_date
)
from public.patients as p
where d.patient_id = p.id and d.professional_id = p.professional_id
  and d.patient_identity_snapshot is null;

create or replace function public.sve_protect_issued_document()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
begin
  if tg_op = 'INSERT' then
    if new.voided_at is not null then
      raise exception 'Un documento nuevo no puede emitirse anulado.';
    end if;
    select jsonb_build_object('full_name', p.full_name, 'dni', p.dni, 'birth_date', p.birth_date)
      into new.patient_identity_snapshot
    from public.patients as p
    where p.id = new.patient_id and p.professional_id = new.professional_id
    for share;
    if new.patient_identity_snapshot is null then
      raise exception 'No se encontró la ficha del paciente para este profesional.';
    end if;
    return new;
  end if;

  if old.voided_at is not null and new is distinct from old then
    raise exception 'Un documento anulado no puede editarse ni reactivarse.';
  end if;
  if new.patient_id is distinct from old.patient_id
    or new.professional_id is distinct from old.professional_id
    or new.patient_identity_snapshot is distinct from old.patient_identity_snapshot then
    raise exception 'No se puede reasignar la identidad de un documento emitido.';
  end if;
  if old.voided_at is null and new.voided_at is not null then
    new.voided_at := statement_timestamp();
  end if;
  return new;
end;
$$;

drop trigger if exists sve_protect_issued_document on public.documents;
create trigger sve_protect_issued_document
before insert or update on public.documents
for each row execute function public.sve_protect_issued_document();

-- Restrict all authenticated writes to the professional who owns the row,
-- even if there are also broader permissive policies in this project.
alter table public.documents enable row level security;
alter table public.patients enable row level security;

drop policy if exists sve_document_update_owner_only on public.documents;
create policy sve_document_update_owner_only on public.documents
as restrictive for update to authenticated
using (exists (select 1 from public.professionals p
  where p.id = documents.professional_id and p.auth_user_id = auth.uid()))
with check (exists (select 1 from public.professionals p
  where p.id = documents.professional_id and p.auth_user_id = auth.uid()));

drop policy if exists sve_patient_update_owner_only on public.patients;
create policy sve_patient_update_owner_only on public.patients
as restrictive for update to authenticated
using (exists (select 1 from public.professionals p
  where p.id = patients.professional_id and p.auth_user_id = auth.uid()))
with check (exists (select 1 from public.professionals p
  where p.id = patients.professional_id and p.auth_user_id = auth.uid()));

commit;
