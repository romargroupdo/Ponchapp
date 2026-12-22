-- PonchApp · 0009 · Productividad: catálogo, registros, metas e importaciones CSV

-- ---------------------------------------------------------------------------
-- Catálogo de productos / tareas pagadas por unidad
-- ---------------------------------------------------------------------------
create table public.production_items (
  id             uuid primary key default gen_random_uuid(),
  company_id     uuid not null references public.companies(id) on delete cascade,
  code           text not null check (code ~ '^[A-Za-z0-9._-]{1,20}$'),
  name           text not null check (length(trim(name)) between 2 and 80),
  unit           text not null default 'unidad' check (length(trim(unit)) between 1 and 20),
  rate_per_unit  numeric(12,4) not null check (rate_per_unit >= 0 and rate_per_unit <= 1000000),
  active         boolean not null default true,
  created_at     timestamptz not null default now(),
  unique (company_id, code)
);

-- ---------------------------------------------------------------------------
-- Bitácora de importaciones CSV
-- ---------------------------------------------------------------------------
create table public.production_imports (
  id          uuid primary key default gen_random_uuid(),
  company_id  uuid not null references public.companies(id) on delete cascade,
  file_name   text not null check (length(file_name) <= 200),
  total_rows  integer not null check (total_rows >= 0),
  ok_rows     integer not null check (ok_rows >= 0),
  error_rows  integer not null check (error_rows >= 0),
  -- [{ row, errors: [..] }] de las filas rechazadas (máximo las primeras 500)
  errors      jsonb not null default '[]',
  created_by  uuid not null references auth.users(id),
  created_at  timestamptz not null default now()
);
create index production_imports_company_idx on public.production_imports (company_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Registros de producción
-- ---------------------------------------------------------------------------
create table public.production_entries (
  id             uuid primary key default gen_random_uuid(),
  company_id     uuid not null references public.companies(id) on delete cascade,
  branch_id      uuid not null references public.branches(id),
  employee_id    uuid not null references public.employees(id) on delete cascade,
  item_id        uuid not null references public.production_items(id) on delete restrict,
  work_date      date not null,
  quantity       numeric(12,2) not null check (quantity > 0 and quantity <= 1000000),
  -- La tarifa se congela al registrar: cambiar el catálogo no altera lo ya producido
  rate_snapshot  numeric(12,4) not null,
  amount         numeric(14,2) generated always as (round(quantity * rate_snapshot, 2)) stored,
  source         text not null default 'manual' check (source in ('manual', 'csv')),
  import_id      uuid references public.production_imports(id) on delete set null,
  note           text check (note is null or length(note) <= 200),
  -- true = incluido en una nómina aprobada (Fase 5): ya no se puede cambiar
  locked         boolean not null default false,
  created_by     uuid references auth.users(id),
  created_at     timestamptz not null default now()
);
create index production_entries_employee_idx on public.production_entries (employee_id, work_date);
create index production_entries_company_idx on public.production_entries (company_id, work_date, branch_id);

-- Empresa coherente, sucursal = la del empleado, tarifa congelada, fecha válida, no editar bloqueados.
-- security definer: debe ver empleado y producto aunque RLS se los oculte a quien escribe.
create or replace function public.production_entries_prepare()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_emp  record;
  v_item record;
  v_tz   text;
begin
  if tg_op = 'UPDATE' and old.locked then
    raise exception 'Este registro ya está incluido en una nómina aprobada y no se puede cambiar';
  end if;
  select e.company_id, e.branch_id, e.hire_date into v_emp from public.employees e where e.id = new.employee_id;
  if v_emp is null or v_emp.company_id <> new.company_id then
    raise exception 'El empleado no pertenece a la empresa';
  end if;
  select i.company_id, i.rate_per_unit, i.active into v_item from public.production_items i where i.id = new.item_id;
  if v_item is null or v_item.company_id <> new.company_id then
    raise exception 'El producto no pertenece a la empresa';
  end if;
  select timezone into v_tz from public.companies where id = new.company_id;
  if new.work_date > (now() at time zone v_tz)::date then
    raise exception 'La fecha no puede ser futura';
  end if;
  if new.work_date < v_emp.hire_date then
    raise exception 'La fecha es anterior al ingreso del empleado';
  end if;
  new.branch_id := v_emp.branch_id;
  if tg_op = 'INSERT' then
    if not v_item.active then raise exception 'El producto está inactivo'; end if;
    new.rate_snapshot := v_item.rate_per_unit;
    new.created_by := coalesce(new.created_by, (select auth.uid()));
  elsif new.item_id <> old.item_id then
    new.rate_snapshot := v_item.rate_per_unit;
  else
    new.rate_snapshot := old.rate_snapshot;
  end if;
  return new;
end;
$$;
create trigger production_entries_prepare before insert or update on public.production_entries
  for each row execute function public.production_entries_prepare();

create or replace function public.production_entries_guard_delete()
returns trigger language plpgsql set search_path = '' as $$
begin
  if old.locked then
    raise exception 'Este registro ya está incluido en una nómina aprobada y no se puede eliminar';
  end if;
  return old;
end;
$$;
create trigger production_entries_guard_delete before delete on public.production_entries
  for each row execute function public.production_entries_guard_delete();

-- ---------------------------------------------------------------------------
-- Metas y bonos
-- ---------------------------------------------------------------------------
create table public.production_goals (
  id                uuid primary key default gen_random_uuid(),
  company_id        uuid not null references public.companies(id) on delete cascade,
  item_id           uuid not null references public.production_items(id) on delete cascade,
  employee_id       uuid references public.employees(id) on delete cascade,
  department_id     uuid references public.departments(id) on delete cascade,
  daily_target_qty  numeric(12,2) not null check (daily_target_qty > 0),
  bonus_type        public.bonus_type not null default 'fixed',
  bonus_value       numeric(12,2) not null default 0 check (bonus_value >= 0),
  valid_from        date not null,
  valid_to          date,
  active            boolean not null default true,
  created_at        timestamptz not null default now(),
  check (employee_id is null or department_id is null),
  check (valid_to is null or valid_to >= valid_from),
  check (bonus_type <> 'percent' or bonus_value <= 300)
);
create index production_goals_company_idx on public.production_goals (company_id, item_id);

create or replace function public.production_goals_check_tenancy()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.production_items i where i.id = new.item_id and i.company_id = new.company_id)
     or (new.employee_id is not null and not exists (select 1 from public.employees e where e.id = new.employee_id and e.company_id = new.company_id))
     or (new.department_id is not null and not exists (select 1 from public.departments d where d.id = new.department_id and d.company_id = new.company_id)) then
    raise exception 'Producto, empleado y departamento deben ser de la misma empresa';
  end if;
  return new;
end;
$$;
create trigger production_goals_tenancy before insert or update on public.production_goals
  for each row execute function public.production_goals_check_tenancy();

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------
alter table public.production_items   enable row level security;
alter table public.production_entries enable row level security;
alter table public.production_goals   enable row level security;
alter table public.production_imports enable row level security;

create policy production_items_select on public.production_items for select to authenticated using (public.is_member(company_id));
create policy production_items_write on public.production_items for all to authenticated
  using (public.is_admin(company_id)) with check (public.is_admin(company_id));

create policy production_goals_select on public.production_goals for select to authenticated using (public.is_member(company_id));
create policy production_goals_write on public.production_goals for all to authenticated
  using (public.is_admin(company_id)) with check (public.is_admin(company_id));

create policy production_entries_select on public.production_entries for select to authenticated
  using (public.can_access_branch(company_id, branch_id) or employee_id in (select public.my_employee_ids()));
-- La sucursal se toma del empleado: se valida contra él (y no contra branch_id enviado)
create policy production_entries_insert on public.production_entries for insert to authenticated
  with check (public.can_manage_employee(employee_id));
create policy production_entries_update on public.production_entries for update to authenticated
  using (public.can_access_branch(company_id, branch_id)) with check (public.can_manage_employee(employee_id));
create policy production_entries_delete on public.production_entries for delete to authenticated
  using (public.can_access_branch(company_id, branch_id));
-- Solo estas columnas se pueden editar (la sucursal y la tarifa las pone el trigger;
-- locked lo maneja la nómina). Revocar columnas sueltas no basta si hay permiso de tabla.
revoke update on public.production_entries from anon, authenticated;
grant update (employee_id, item_id, work_date, quantity, note) on public.production_entries to authenticated;

create policy production_imports_select on public.production_imports for select to authenticated
  using (public.is_admin(company_id) or created_by = (select auth.uid()));
create policy production_imports_insert on public.production_imports for insert to authenticated
  with check (public.is_staff(company_id) and created_by = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- Auditoría. Los registros por CSV no se auditan uno a uno (la importación queda
-- en production_imports); sí se auditan sus ediciones y borrados.
-- ---------------------------------------------------------------------------
create trigger audit_production_items after insert or update or delete on public.production_items
  for each row execute function public.audit_row();
create trigger audit_production_goals after insert or update or delete on public.production_goals
  for each row execute function public.audit_row();
create trigger audit_production_entries_insert after insert on public.production_entries
  for each row when (new.source = 'manual') execute function public.audit_row();
create trigger audit_production_entries_change after update or delete on public.production_entries
  for each row execute function public.audit_row();

-- ---------------------------------------------------------------------------
-- Importación CSV atómica: guarda la bitácora y las filas válidas en una transacción.
-- p_rows: [{ employee_id, item_id, work_date, quantity, note }] ya validadas por el servidor;
-- aquí se vuelven a validar permisos y empresa (triggers + can_manage_employee).
-- ---------------------------------------------------------------------------
create or replace function public.import_production(
  p_company_id uuid, p_file_name text, p_total integer, p_errors jsonb, p_rows jsonb
)
returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare
  v_import uuid;
  v_ok     integer;
begin
  if not public.is_staff(p_company_id) then
    raise exception 'No autorizado' using errcode = '42501';
  end if;
  if jsonb_array_length(p_rows) > 5000 then
    raise exception 'Máximo 5000 filas por importación';
  end if;
  v_ok := jsonb_array_length(p_rows);
  insert into public.production_imports (company_id, file_name, total_rows, ok_rows, error_rows, errors, created_by)
  values (p_company_id, left(p_file_name, 200), p_total, v_ok, greatest(p_total - v_ok, 0),
          coalesce((select jsonb_agg(e) from (select e from jsonb_array_elements(p_errors) e limit 500) x), '[]'),
          (select auth.uid()))
  returning id into v_import;

  insert into public.production_entries (company_id, branch_id, employee_id, item_id, work_date, quantity, rate_snapshot, source, import_id, note)
  select p_company_id,
         e.branch_id,                      -- el trigger lo reemplaza por la sucursal del empleado
         (r->>'employee_id')::uuid,
         (r->>'item_id')::uuid,
         (r->>'work_date')::date,
         (r->>'quantity')::numeric,
         0,                                -- el trigger congela la tarifa del catálogo
         'csv',
         v_import,
         nullif(r->>'note', '')
  from jsonb_array_elements(p_rows) r
  join public.employees e on e.id = (r->>'employee_id')::uuid;

  get diagnostics v_ok = row_count;
  if v_ok <> jsonb_array_length(p_rows) then
    raise exception 'Algunas filas hacen referencia a empleados que no existen';
  end if;
  return jsonb_build_object('import_id', v_import, 'inserted', v_ok);
end;
$$;
revoke execute on function public.import_production(uuid, text, integer, jsonb, jsonb) from anon, public;
grant execute on function public.import_production(uuid, text, integer, jsonb, jsonb) to authenticated;
