-- PonchApp · 0006 · Storage privado para fotos de perfil
-- Ruta: employee-photos/{company_id}/{employee_id}.webp

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('employee-photos', 'employee-photos', false, 2097152, array['image/webp', 'image/jpeg', 'image/png'])
on conflict (id) do nothing;

-- Extrae el employee_id del nombre del archivo sin fallar si el formato es inválido
create or replace function public.storage_employee_id(p_name text)
returns uuid language plpgsql stable set search_path = '' as $$
declare v text := split_part(storage.filename(p_name), '.', 1);
begin
  if v ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return v::uuid;
  end if;
  return null;
end;
$$;

create policy "employee_photos_select" on storage.objects for select to authenticated
  using (bucket_id = 'employee-photos' and public.can_access_employee(public.storage_employee_id(name)));

create policy "employee_photos_insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'employee-photos' and public.can_manage_employee(public.storage_employee_id(name)));

create policy "employee_photos_update" on storage.objects for update to authenticated
  using (bucket_id = 'employee-photos' and public.can_manage_employee(public.storage_employee_id(name)));

create policy "employee_photos_delete" on storage.objects for delete to authenticated
  using (bucket_id = 'employee-photos' and public.can_manage_employee(public.storage_employee_id(name)));
