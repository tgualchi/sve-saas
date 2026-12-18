-- Additive migration. Apply before deploying the API and frontend.
begin;
alter table public.documents
  add column replaced_by_code text,
  add constraint sve_replacement_is_void check (
    replaced_by_code is null or (voided_at is not null and public_code <> replaced_by_code)
  );

create function public.sve_check_replacement_link()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if new.replaced_by_code is not null then
      raise exception 'Un documento nuevo no puede emitirse reemplazado.';
    end if;
  elsif new.replaced_by_code is distinct from old.replaced_by_code then
    if old.voided_at is not null or new.replaced_by_code is null or not exists (
      select 1 from public.documents d where d.public_code = new.replaced_by_code
        and d.patient_id = old.patient_id and d.professional_id = old.professional_id
        and d.id <> old.id and d.voided_at is null
    ) then
      raise exception 'No se pudo vincular el documento de reemplazo.';
    end if;
  end if;
  return new;
end;
$$;

create trigger sve_check_replacement_link
before insert or update of replaced_by_code on public.documents
for each row execute function public.sve_check_replacement_link();

create function public.sve_replace_document(
  original_id uuid, replacement_code text, new_type text, new_diagnosis text,
  new_treatment text, new_observations text, new_license_from date, new_license_to date
) returns text
language plpgsql security invoker set search_path = ''
as $$
declare
  original public.documents%rowtype;
begin
  if auth.uid() is null or replacement_code is null
    or replacement_code !~ '^([A-Z0-9]{4}-){3}[A-Z0-9]{4}$'
    or (new_license_to < new_license_from) then
    raise exception 'Los datos del reemplazo no son válidos.' using errcode = '22023';
  end if;

  select d.* into original from public.documents d
  join public.professionals p on p.id = d.professional_id
  where d.id = original_id and p.auth_user_id = auth.uid()
    and d.voided_at is null
    and lower(trim(d.status::text)) in ('valid','validado','válido','valido','active','activo')
  for update of d;

  if not found then
    raise exception 'El documento no está disponible para reemplazar.';
  end if;

  insert into public.documents (
    patient_id, professional_id, public_code, document_type, diagnosis,
    treatment, observations, license_from, license_to
  ) values (
    original.patient_id, original.professional_id, replacement_code, new_type,
    new_diagnosis, new_treatment, new_observations, new_license_from, new_license_to
  );
  update public.documents
    set voided_at = statement_timestamp(), replaced_by_code = replacement_code
    where id = original.id and voided_at is null;
  if not found then
    raise exception 'No se completó el reemplazo.';
  end if;

  return replacement_code;
end;
$$;
revoke all on function public.sve_replace_document(uuid,text,text,text,text,text,date,date) from public, anon;
grant execute on function public.sve_replace_document(uuid,text,text,text,text,text,date,date) to authenticated;
commit;
