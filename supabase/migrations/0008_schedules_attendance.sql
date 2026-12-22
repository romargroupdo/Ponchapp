-- PonchApp · 0008 · Turnos, asignaciones, feriados, permisos, reglas laborales y asistencia
--
-- El cálculo de horas vive en TypeScript (lib/engine, con pruebas). El servidor lo ejecuta
-- y guarda el resultado en attendance_days con la service role: los usuarios solo leen.

-- ---------------------------------------------------------------------------
-- Turnos
-- ---------------------------------------------------------------------------
create table public.shifts (
  id                         uuid primary key default gen_random_uuid(),
  company_id                 uuid not null references public.companies(id) on delete cascade,
  name                       text not null check (length(trim(name)) between 2 and 60),
  start_time                 time not null,
  end_time                   time not null,     -- si es menor que start_time, cruza la medianoche
  days_of_week               smallint[] not null default '{1,2,3,4,5}'
                               check (days_of_week <@ '{0,1,2,3,4,5,6}'::smallint[] and cardinality(days_of_week) between 1 and 7),
  late_tolerance_min         smallint not null default 10 check (late_tolerance_min between 0 and 120),
  early_leave_tolerance_min  smallint not null default 10 check (early_leave_tolerance_min between 0 and 120),
  lunch_minutes              smallint not null default 60 check (lunch_minutes between 0 and 180),
  lunch_paid                 boolean not null default false,
  color                      text not null default 'yellow' check (color in ('yellow', 'blue', 'green', 'red', 'purple')),
  active                     boolean not null default true,
  created_at                 timestamptz not null default now(),
  check (start_time <> end_time),
  unique (company_id, name)
);

create table public.employee_shifts (
  id          uuid primary key default gen_random_uuid(),
  company_id  uuid not null references public.companies(id) on delete cascade,
  employee_id uuid not null references public.employees(id) on delete cascade,
  shift_id    uuid not null references public.shifts(id) on delete restrict,
  valid_from  date not null,
  valid_to    date,
  created_by  uuid references auth.users(id),
  created_at  timestamptz not null default now(),
  check (valid_to is null or valid_to >= valid_from),
  -- Un empleado no puede tener dos turnos vigentes el mismo día
  exclude using gist (employee_id with =, daterange(valid_from, valid_to, '[]') with &&)
);
create index employee_shifts_employee_idx on public.employee_shifts (employee_id, valid_from);

-- security definer: debe ver al empleado aunque RLS se lo oculte a quien escribe
-- (así el rechazo lo da la política RLS, con el mensaje de permisos correcto)
create or replace function public.employee_shifts_check_tenancy()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.employees e where e.id = new.employee_id and e.company_id = new.company_id)
     or not exists (select 1 from public.shifts s where s.id = new.shift_id and s.company_id = new.company_id) then
    raise exception 'El empleado y el turno deben ser de la misma empresa';
  end if;
  return new;
end;
$$;
create trigger employee_shifts_tenancy before insert or update on public.employee_shifts
  for each row execute function public.employee_shifts_check_tenancy();

-- ---------------------------------------------------------------------------
-- Feriados (company_id NULL = nacional, para todas las empresas)
-- ---------------------------------------------------------------------------
create table public.holidays (
  id            uuid primary key default gen_random_uuid(),
  company_id    uuid references public.companies(id) on delete cascade,
  date          date not null,
  name          text not null check (length(trim(name)) between 2 and 80),
  surcharge_pct numeric(5,2) check (surcharge_pct is null or surcharge_pct between 0 and 300),
  moved_from    date,
  verified      boolean not null default false,
  created_at    timestamptz not null default now(),
  unique nulls not distinct (company_id, date)
);
create index holidays_date_idx on public.holidays (date);

-- Feriados nacionales 2026–2027. Traslados según la Ley 139-97 (martes/miércoles → lunes
-- anterior; jueves/viernes → lunes siguiente). ⚠️ verified = false: confirma con el
-- calendario oficial del Ministerio de Trabajo de cada año.
insert into public.holidays (company_id, date, name, moved_from) values
  (null, '2026-01-01', 'Año Nuevo', null),
  (null, '2026-01-05', 'Día de los Santos Reyes', '2026-01-06'),
  (null, '2026-01-21', 'Día de la Altagracia', null),
  (null, '2026-01-26', 'Día de Duarte', null),
  (null, '2026-02-27', 'Día de la Independencia', null),
  (null, '2026-04-03', 'Viernes Santo', null),
  (null, '2026-05-04', 'Día del Trabajo', '2026-05-01'),
  (null, '2026-06-04', 'Corpus Christi', null),
  (null, '2026-08-16', 'Día de la Restauración', null),
  (null, '2026-09-24', 'Día de las Mercedes', null),
  (null, '2026-11-09', 'Día de la Constitución', '2026-11-06'),
  (null, '2026-12-25', 'Navidad', null),
  (null, '2027-01-01', 'Año Nuevo', null),
  (null, '2027-01-04', 'Día de los Santos Reyes', '2027-01-06'),
  (null, '2027-01-21', 'Día de la Altagracia', null),
  (null, '2027-01-25', 'Día de Duarte', '2027-01-26'),
  (null, '2027-02-27', 'Día de la Independencia', null),
  (null, '2027-03-26', 'Viernes Santo', null),
  (null, '2027-05-01', 'Día del Trabajo', null),
  (null, '2027-05-27', 'Corpus Christi', null),
  (null, '2027-08-16', 'Día de la Restauración', null),
  (null, '2027-09-24', 'Día de las Mercedes', null),
  (null, '2027-11-06', 'Día de la Constitución', null),
  (null, '2027-12-25', 'Navidad', null);

-- ---------------------------------------------------------------------------
-- Permisos, vacaciones y licencias
-- ---------------------------------------------------------------------------
create table public.leaves (
  id          uuid primary key default gen_random_uuid(),
  company_id  uuid not null references public.companies(id) on delete cascade,
  employee_id uuid not null references public.employees(id) on delete cascade,
  type        public.leave_type not null,
  start_date  date not null,
  end_date    date not null,
  paid        boolean not null default true,
  note        text check (note is null or length(note) <= 300),
  approved_by uuid references auth.users(id),
  created_at  timestamptz not null default now(),
  check (end_date >= start_date and end_date - start_date <= 366)
);
create index leaves_employee_idx on public.leaves (employee_id, start_date);

-- security definer: debe ver al empleado aunque RLS se lo oculte a quien escribe
-- (así el rechazo lo da la política RLS, con el mensaje de permisos correcto)
create or replace function public.leaves_check_tenancy()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.employees e where e.id = new.employee_id and e.company_id = new.company_id) then
    raise exception 'El empleado no pertenece a la empresa';
  end if;
  return new;
end;
$$;
create trigger leaves_tenancy before insert or update on public.leaves
  for each row execute function public.leaves_check_tenancy();

-- ---------------------------------------------------------------------------
-- Reglas laborales configurables (⚠️ todas verified = false hasta que el admin las revise)
-- ---------------------------------------------------------------------------
create table public.labor_rules (
  id              uuid primary key default gen_random_uuid(),
  company_id      uuid not null references public.companies(id) on delete cascade,
  key             text not null check (key ~ '^[a-z_]+$'),
  value           jsonb not null,
  description     text not null,
  legal_reference text,
  verified        boolean not null default false,
  updated_by      uuid references auth.users(id),
  updated_at      timestamptz not null default now(),
  unique (company_id, key)
);
create trigger labor_rules_touch before update on public.labor_rules
  for each row execute function public.touch_updated_at();

-- Valores por defecto (Código de Trabajo de la República Dominicana)
create or replace function public.seed_labor_rules(p_company uuid)
returns void
language sql security definer set search_path = '' as $$
  insert into public.labor_rules (company_id, key, value, description, legal_reference) values
    (p_company, 'weekly_max_hours', '44', 'Jornada semanal máxima ordinaria (horas). Lo que pase de aquí es hora extra.', 'Código de Trabajo, art. 147'),
    (p_company, 'daily_max_hours', '8', 'Jornada diaria ordinaria (horas). Solo se usa si las extras se calculan también por día.', 'Código de Trabajo, art. 147'),
    (p_company, 'overtime_basis', '"weekly"', 'Cuándo hay horas extra: solo por semana (lo que pase de la jornada semanal) o también por día (lo que pase de la jornada diaria aunque la semana no llegue al máximo).', 'Código de Trabajo, art. 203'),
    (p_company, 'overtime_tiers', '[{"up_to_hours": 68, "pct": 35}, {"up_to_hours": null, "pct": 100}]', 'Tramos de horas extra por semana: hasta 68 h acumuladas con 35 % de recargo; más de 68 h con 100 %.', 'Código de Trabajo, art. 203'),
    (p_company, 'night_window', '{"start": "21:00", "end": "07:00"}', 'Horario nocturno.', 'Código de Trabajo, art. 149'),
    (p_company, 'night_surcharge_pct', '15', 'Recargo por hora trabajada en horario nocturno (%).', 'Código de Trabajo, art. 204'),
    (p_company, 'holiday_surcharge_pct', '100', 'Recargo por hora trabajada en día feriado (%). Un feriado puede tener su propio recargo.', 'Código de Trabajo, art. 211'),
    (p_company, 'rest_day_surcharge_pct', '100', 'Recargo por hora trabajada en el día de descanso semanal (%).', 'Código de Trabajo, arts. 163–164'),
    (p_company, 'auto_lunch_after_hours', '6', 'Si el empleado no poncha el almuerzo y trabaja al menos estas horas, se descuenta el almuerzo de su turno (si el almuerzo no es pagado).', 'Regla de la app'),
    (p_company, 'week_start', '1', 'Día en que empieza la semana para las horas extra (0 = domingo, 1 = lunes).', 'Regla de la app')
  on conflict (company_id, key) do nothing;
$$;
revoke execute on function public.seed_labor_rules(uuid) from anon, authenticated, public;

create or replace function public.companies_seed_rules()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform public.seed_labor_rules(new.id);
  return new;
end;
$$;
create trigger companies_seed_rules after insert on public.companies
  for each row execute function public.companies_seed_rules();

select public.seed_labor_rules(id) from public.companies;

-- ---------------------------------------------------------------------------
-- Asistencia diaria (resultado del motor)
-- ---------------------------------------------------------------------------
create table public.attendance_days (
  id               uuid primary key default gen_random_uuid(),
  company_id       uuid not null references public.companies(id) on delete cascade,
  branch_id        uuid not null references public.branches(id),
  employee_id      uuid not null references public.employees(id) on delete cascade,
  work_date        date not null,
  shift_id         uuid references public.shifts(id) on delete set null,
  scheduled_min    integer not null default 0,
  first_in         timestamptz,
  last_out         timestamptz,
  worked_min       integer not null default 0,
  regular_min      integer not null default 0,
  ot_tier1_min     integer not null default 0,
  ot_tier2_min     integer not null default 0,
  night_min        integer not null default 0,
  holiday_min      integer not null default 0,
  rest_day_min     integer not null default 0,
  late_min         integer not null default 0,
  early_leave_min  integer not null default 0,
  lunch_min        integer not null default 0,
  status           public.day_status not null,
  leave_id         uuid references public.leaves(id) on delete set null,
  holiday_id       uuid references public.holidays(id) on delete set null,
  issues           text[] not null default '{}',
  computed_at      timestamptz not null default now(),
  locked           boolean not null default false,
  unique (employee_id, work_date)
);
create index attendance_days_company_date_idx on public.attendance_days (company_id, work_date, branch_id);

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------
alter table public.shifts          enable row level security;
alter table public.employee_shifts enable row level security;
alter table public.holidays        enable row level security;
alter table public.leaves          enable row level security;
alter table public.labor_rules     enable row level security;
alter table public.attendance_days enable row level security;

create policy shifts_select on public.shifts for select to authenticated using (public.is_member(company_id));
create policy shifts_write  on public.shifts for all    to authenticated
  using (public.is_admin(company_id)) with check (public.is_admin(company_id));

create policy employee_shifts_select on public.employee_shifts for select to authenticated
  using (public.can_access_employee(employee_id));
-- Se escriben con assign_shift(): cierra la asignación anterior sin chocar con la restricción
revoke insert, update, delete on public.employee_shifts from anon, authenticated;

create policy holidays_select on public.holidays for select to authenticated
  using (company_id is null or public.is_member(company_id));
create policy holidays_write on public.holidays for all to authenticated
  using (company_id is not null and public.is_admin(company_id))
  with check (company_id is not null and public.is_admin(company_id));

create policy leaves_select on public.leaves for select to authenticated
  using (public.can_access_employee(employee_id));
create policy leaves_write on public.leaves for all to authenticated
  using (public.can_manage_employee(employee_id)) with check (public.can_manage_employee(employee_id));

create policy labor_rules_select on public.labor_rules for select to authenticated using (public.is_member(company_id));
create policy labor_rules_update on public.labor_rules for update to authenticated
  using (public.is_admin(company_id)) with check (public.is_admin(company_id));
revoke insert, delete on public.labor_rules from anon, authenticated;

create policy attendance_select on public.attendance_days for select to authenticated
  using (public.can_access_branch(company_id, branch_id) or employee_id in (select public.my_employee_ids()));
revoke insert, update, delete on public.attendance_days from anon, authenticated;

-- Auditoría (attendance_days es un resultado recalculable: no se audita)
create trigger audit_shifts after insert or update or delete on public.shifts
  for each row execute function public.audit_row();
create trigger audit_employee_shifts after insert or update or delete on public.employee_shifts
  for each row execute function public.audit_row();
create trigger audit_holidays after insert or update or delete on public.holidays
  for each row execute function public.audit_row();
create trigger audit_leaves after insert or update or delete on public.leaves
  for each row execute function public.audit_row();
create trigger audit_labor_rules after update on public.labor_rules
  for each row execute function public.audit_row();

-- ---------------------------------------------------------------------------
-- Asignar turno a uno o varios empleados desde una fecha (NULL = quitar turno)
-- ---------------------------------------------------------------------------
create or replace function public.assign_shift(p_employee_ids uuid[], p_shift_id uuid, p_from date)
returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_emp     record;
  v_company uuid;
  v_count   integer := 0;
begin
  if p_shift_id is not null then
    select company_id into v_company from public.shifts where id = p_shift_id and active;
    if v_company is null then raise exception 'Turno no encontrado o inactivo'; end if;
  end if;
  if p_from is null then raise exception 'Indica desde qué fecha'; end if;

  for v_emp in select e.id, e.company_id from public.employees e where e.id = any(p_employee_ids) loop
    if not public.can_manage_employee(v_emp.id) then
      raise exception 'No autorizado' using errcode = '42501';
    end if;
    if v_company is not null and v_emp.company_id <> v_company then
      raise exception 'El turno es de otra empresa';
    end if;
    -- Las asignaciones que empiezan en esa fecha o después se reemplazan
    delete from public.employee_shifts where employee_id = v_emp.id and valid_from >= p_from;
    -- La vigente se cierra el día anterior
    update public.employee_shifts set valid_to = p_from - 1
     where employee_id = v_emp.id and valid_from < p_from and (valid_to is null or valid_to >= p_from);
    if p_shift_id is not null then
      insert into public.employee_shifts (company_id, employee_id, shift_id, valid_from, created_by)
      values (v_emp.company_id, v_emp.id, p_shift_id, p_from, (select auth.uid()));
    end if;
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;
revoke execute on function public.assign_shift(uuid[], uuid, date) from anon, public;
grant execute on function public.assign_shift(uuid[], uuid, date) to authenticated;
