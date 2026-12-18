-- Run only after the synthetic fixture and the two migrations.
do $$ begin
  assert not has_function_privilege('anon', 'public.sve_replace_document(uuid,text,text,text,text,text,date,date)', 'EXECUTE');
end $$;
set role authenticated;
set test.user_id = '00000000-0000-0000-0000-000000000022';
do $$ begin
  begin
    perform public.sve_replace_document('00000000-0000-0000-0000-000000000004',
      'T3ST-OTRO-0000-0000','Informe',null,null,null,null,null);
    raise exception 'unexpected success';
  exception when raise_exception then
    assert sqlerrm = 'El documento no está disponible para reemplazar.';
  end;
end $$;

set test.user_id = '00000000-0000-0000-0000-000000000011';
update public.patients set dni = 'CORREGIDO';
do $$ begin
  begin
    perform public.sve_replace_document('00000000-0000-0000-0000-000000000004',
      'T3ST-ORIG-0000-0000','Informe',null,null,null,null,null);
    raise exception 'unexpected success';
  exception when unique_violation then null;
  end;
  assert (select voided_at is null from public.documents where public_code='T3ST-ORIG-0000-0000');
  assert (select count(*) = 1 from public.documents);
  assert public.sve_replace_document('00000000-0000-0000-0000-000000000004',
      'T3ST-NUEV-0000-0000','Informe','Texto de prueba',null,null,null,null) = 'T3ST-NUEV-0000-0000';
  assert (
    select voided_at is not null and replaced_by_code = 'T3ST-NUEV-0000-0000'
      and patient_identity_snapshot->>'dni' = 'FICTICIO'
    from public.documents where public_code='T3ST-ORIG-0000-0000'
  );
  assert (
    select voided_at is null and diagnosis = 'Texto de prueba' and patient_identity_snapshot->>'dni' = 'CORREGIDO'
    from public.documents where public_code='T3ST-NUEV-0000-0000'
  );
  begin
    perform public.sve_replace_document('00000000-0000-0000-0000-000000000004',
      'T3ST-OTRO-0000-0000','Informe',null,null,null,null,null);
    raise exception 'unexpected success';
  exception when raise_exception then
    assert sqlerrm = 'El documento no está disponible para reemplazar.';
  end;
  assert (select count(*) = 2 from public.documents);
end $$;
reset role;
