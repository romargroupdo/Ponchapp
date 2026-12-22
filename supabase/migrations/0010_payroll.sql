-- PonchApp · 0010 · Nómina: conceptos, préstamos/avances, nóminas, volantes y pagos
--
-- La nómina la CALCULA el servidor de la app (lib/engine/payroll.ts) y la escribe con la
-- service role después de verificar que quien la pide es admin. Los cambios de estado
-- (aprobar, anular, pagar) van por funciones de esta migración, que validan las
-- transiciones, bloquean la asistencia y la producción usadas y aplican o revierten las
-- cuotas de préstamos. La app SOLO registra pagos: no mueve dinero.

-- ---------------------------------------------------------------------------
-- Reglas de nómina (se agregan a labor_rules; todas sin verificar)
-- ---------------------------------------------------------------------------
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
    (p_company, 'week_start', '1', 'Día en que empieza la semana para las horas extra (0 = domingo, 1 = lunes).', 'Regla de la app'),
    (p_company, 'tss_rates', '{"sfs_pct": 3.04, "afp_pct": 2.87}', 'Aporte del empleado a la Seguridad Social: Seguro Familiar de Salud (SFS) y fondo de pensiones (AFP), en % del salario cotizable.', 'Ley 87-01'),
    (p_company, 'tss_caps_monthly', '{"sfs": 220000, "afp": 440000}', 'Tope mensual del salario cotizable (RD$): 10 salarios mínimos cotizables para el SFS y 20 para la AFP. Ajústalo con la resolución vigente de la TSS.', 'Ley 87-01 · TSS'),
    (p_company, 'isr_annual_scale', '[{"up_to": 416220, "pct": 0}, {"up_to": 624329, "pct": 15}, {"up_to": 867123, "pct": 20}, {"up_to": null, "pct": 25}]', 'Escala anual del Impuesto sobre la Renta de asalariados (RD$). Cada tramo paga su % sobre la parte del ingreso que cae en él. Verifica el ajuste por inflación de la DGII.', 'Código Tributario, art. 296 · DGII')
  on conflict (company_id, key) do nothing;
$$;
revoke execute on function public.seed_labor_rules(uuid) from anon, authenticated, public;
select public.seed_labor_rules(id) from public.companies;

-- ---------------------------------------------------------------------------
-- Conceptos de ingreso / descuento y asignaciones recurrentes por empleado
-- ---------------------------------------------------------------------------
create table public.pay_concepts (
  id           uuid primary key default gen_random_uuid(),
  company_id   uuid not null references public.companies(id) on delete cascade,
  code         text not null check (code ~ '^[A-Z0-9_]{2,20}$'),
  name         text not null check (length(trim(name)) between 2 and 60),
  kind         public.line_kind not null,
  -- Solo para ingresos: si cuentan para la TSS y para el ISR
  affects_tss  boolean not null default true,
  affects_isr  boolean not null default true,
  active       boolean not null default true,
  created_at   timestamptz not null default now(),
  unique (company_id, code)
);

create table public.employee_concepts (
  id           uuid primary key default gen_random_uuid(),
  company_id   uuid not null references public.companies(id) on delete cascade,
  employee_id  uuid not null references public.employees(id) on delete cascade,
  concept_id   uuid not null references public.pay_concepts(id) on delete restrict,
  -- Monto por NÓMINA (cada período)
  amount       numeric(12,2) not null check (amount > 0 and amount <= 10000000),
  valid_from   date not null,
  valid_to     date,
  note         text check (note is null or length(note) <= 200),
  created_at   timestamptz not null default now(),
  check (valid_to is null or valid_to >= valid_from)
);
create index employee_concepts_employee_idx on public.employee_concepts (employee_id);

-- ---------------------------------------------------------------------------
-- Préstamos y avances
-- ---------------------------------------------------------------------------
create table public.loans (
  id                  uuid primary key default gen_random_uuid(),
  company_id          uuid not null references public.companies(id) on delete cascade,
  employee_id         uuid not null references public.employees(id) on delete cascade,
  kind                public.loan_kind not null,
  principal           numeric(12,2) not null check (principal > 0 and principal <= 10000000),
  installments        smallint not null check (installments between 1 and 120),
  installment_amount  numeric(12,2) not null check (installment_amount > 0),
  -- Saldo: solo lo cambian las nóminas aprobadas o anuladas (transition_payroll)
  balance             numeric(12,2) not null check (balance >= 0),
  start_date          date not null,
  status              public.loan_status not null default 'active',
  note                text check (note is null or length(note) <= 200),
  created_by          uuid references auth.users(id),
  created_at          timestamptz not null default now(),
  check (kind <> 'advance' or installments = 1),
  check (balance <= principal)
);
create index loans_employee_idx on public.loans (employee_id, status);

-- ---------------------------------------------------------------------------
-- Nóminas
-- ---------------------------------------------------------------------------
create table public.payroll_runs (
  id               uuid primary key default gen_random_uuid(),
  company_id       uuid not null references public.companies(id) on delete cascade,
  branch_id        uuid references public.branches(id),          -- null = todas las sucursales
  period_start     date not null,
  period_end       date not null,
  frequency        public.pay_frequency not null,
  pay_date         date,
  status           public.payroll_status not null default 'draft',
  totals           jsonb not null default '{}',
  rules_snapshot   jsonb,
  note             text check (note is null or length(note) <= 300),
  created_by       uuid references auth.users(id),
  created_at       timestamptz not null default now(),
  generated_at     timestamptz,
  reviewed_by      uuid references auth.users(id),
  reviewed_at      timestamptz,
  approved_by      uuid references auth.users(id),
  approved_at      timestamptz,
  paid_at          timestamptz,
  voided_by        uuid references auth.users(id),
  voided_at        timestamptz,
  voided_reason    text,
  replaces_run_id  uuid references public.payroll_runs(id),
  check (period_end >= period_start and period_end - period_start <= 31)
);
create index payroll_runs_company_idx on public.payroll_runs (company_id, period_start desc);

-- No dos nóminas vigentes que se solapen para la misma sucursal (o una de "todas")
create or replace function public.payroll_runs_check()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.branch_id is not null and not exists (select 1 from public.branches b where b.id = new.branch_id and b.company_id = new.company_id) then
    raise exception 'La sucursal no pertenece a la empresa';
  end if;
  if new.status <> 'voided' and exists (
    select 1 from public.payroll_runs r
    where r.company_id = new.company_id and r.id <> new.id and r.status <> 'voided'
      and daterange(r.period_start, r.period_end, '[]') && daterange(new.period_start, new.period_end, '[]')
      and (r.branch_id is null or new.branch_id is null or r.branch_id = new.branch_id)
  ) then
    raise exception 'Ya hay una nómina vigente que cubre parte de ese período. Anúlala o elige otras fechas.';
  end if;
  return new;
end;
$$;
create trigger payroll_runs_check before insert or update of period_start, period_end, branch_id, status on public.payroll_runs
  for each row execute function public.payroll_runs_check();

create table public.payroll_items (
  id                uuid primary key default gen_random_uuid(),
  run_id            uuid not null references public.payroll_runs(id) on delete cascade,
  company_id        uuid not null references public.companies(id) on delete cascade,
  employee_id       uuid not null references public.employees(id) on delete restrict,
  branch_id         uuid not null references public.branches(id),
  pay_type          public.pay_type not null,
  hourly_rate       numeric(12,2) not null default 0,
  regular_min       integer not null default 0,
  ot1_min           integer not null default 0,
  ot2_min           integer not null default 0,
  night_min         integer not null default 0,
  holiday_min       integer not null default 0,
  rest_day_min      integer not null default 0,
  paid_leave_min    integer not null default 0,
  production_amount numeric(14,2) not null default 0,
  bonus_amount      numeric(14,2) not null default 0,
  gross             numeric(14,2) not null default 0,
  tss_base          numeric(14,2) not null default 0,
  isr_base          numeric(14,2) not null default 0,
  tss_sfs           numeric(14,2) not null default 0,
  tss_afp           numeric(14,2) not null default 0,
  isr               numeric(14,2) not null default 0,
  loan_deductions   numeric(14,2) not null default 0,
  other_deductions  numeric(14,2) not null default 0,
  total_deductions  numeric(14,2) not null default 0,
  net               numeric(14,2) not null default 0 check (net >= 0),
  warnings          text[] not null default '{}',
  -- Datos del empleado al momento del cálculo (nombre, cédula, puesto, banco y últimos 4 dígitos)
  employee_snapshot jsonb not null default '{}',
  unique (run_id, employee_id)
);
create index payroll_items_employee_idx on public.payroll_items (employee_id);

create table public.payroll_item_lines (
  id          uuid primary key default gen_random_uuid(),
  item_id     uuid not null references public.payroll_items(id) on delete cascade,
  run_id      uuid not null references public.payroll_runs(id) on delete cascade,
  company_id  uuid not null references public.companies(id) on delete cascade,
  kind        public.line_kind not null,
  code        text not null,
  description text not null,
  quantity    numeric(14,4),
  rate        numeric(14,4),
  amount      numeric(14,2) not null check (amount >= 0),
  loan_id     uuid references public.loans(id),
  sort        smallint not null default 0
);
create index payroll_item_lines_item_idx on public.payroll_item_lines (item_id, sort);

-- Ajustes de una sola vez (bono, descuento, corrección) que se suman al regenerar
create table public.payroll_adjustments (
  id           uuid primary key default gen_random_uuid(),
  run_id       uuid not null references public.payroll_runs(id) on delete cascade,
  company_id   uuid not null references public.companies(id) on delete cascade,
  employee_id  uuid not null references public.employees(id) on delete cascade,
  concept_id   uuid references public.pay_concepts(id) on delete set null,
  kind         public.line_kind not null,
  description  text not null check (length(trim(description)) between 2 and 80),
  amount       numeric(12,2) not null check (amount > 0 and amount <= 10000000),
  affects_tss  boolean not null default true,
  affects_isr  boolean not null default true,
  created_by   uuid references auth.users(id),
  created_at   timestamptz not null default now()
);
create index payroll_adjustments_run_idx on public.payroll_adjustments (run_id, employee_id);

create table public.loan_payments (
  id               uuid primary key default gen_random_uuid(),
  loan_id          uuid not null references public.loans(id) on delete cascade,
  company_id       uuid not null references public.companies(id) on delete cascade,
  run_id           uuid not null references public.payroll_runs(id) on delete cascade,
  payroll_item_id  uuid not null references public.payroll_items(id) on delete cascade,
  amount           numeric(12,2) not null check (amount > 0),
  created_at       timestamptz not null default now()
);
create index loan_payments_loan_idx on public.loan_payments (loan_id);

create table public.payroll_payments (
  id               uuid primary key default gen_random_uuid(),
  run_id           uuid not null references public.payroll_runs(id) on delete cascade,
  company_id       uuid not null references public.companies(id) on delete cascade,
  payroll_item_id  uuid references public.payroll_items(id) on delete cascade,  -- null = todo el lote
  method           public.payment_method not null,
  reference        text check (reference is null or length(reference) <= 80),
  paid_at          date not null,
  amount           numeric(14,2) not null check (amount >= 0),
  recorded_by      uuid references auth.users(id),
  created_at       timestamptz not null default now()
);
create index payroll_payments_run_idx on public.payroll_payments (run_id);
create unique index payroll_payments_item_uidx on public.payroll_payments (payroll_item_id) where payroll_item_id is not null;

-- Qué nómina bloqueó cada día de asistencia y cada registro de producción
alter table public.attendance_days    add column payroll_run_id uuid references public.payroll_runs(id) on delete set null;
alter table public.production_entries add column payroll_run_id uuid references public.payroll_runs(id) on delete set null;

-- ---------------------------------------------------------------------------
-- Bloqueo: volantes y ajustes solo cambian mientras la nómina está en borrador o revisión
-- ---------------------------------------------------------------------------
create or replace function public.payroll_guard_editable()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_status public.payroll_status;
begin
  select status into v_status from public.payroll_runs
  where id = case when tg_op = 'DELETE' then old.run_id else new.run_id end;
  -- Al borrar la nómina completa (cascade) la fila padre ya no existe
  if v_status is null then return coalesce(new, old); end if;
  if v_status not in ('draft', 'review') then
    raise exception 'La nómina está % y ya no se puede modificar', case v_status when 'approved' then 'aprobada' when 'paid' then 'pagada' else 'anulada' end;
  end if;
  return coalesce(new, old);
end;
$$;
create trigger payroll_items_guard before insert or update or delete on public.payroll_items
  for each row execute function public.payroll_guard_editable();
create trigger payroll_item_lines_guard before insert or update or delete on public.payroll_item_lines
  for each row execute function public.payroll_guard_editable();
create trigger payroll_adjustments_guard before insert or update or delete on public.payroll_adjustments
  for each row execute function public.payroll_guard_editable();

-- Una nómina aprobada o pagada no se puede borrar (solo anular)
create or replace function public.payroll_runs_guard_delete()
returns trigger language plpgsql set search_path = '' as $$
begin
  if old.status <> 'draft' then
    raise exception 'Solo se puede eliminar una nómina en borrador. Las demás se anulan.';
  end if;
  return old;
end;
$$;
create trigger payroll_runs_guard_delete before delete on public.payroll_runs
  for each row execute function public.payroll_runs_guard_delete();

-- Coherencia de empresa en conceptos, préstamos y ajustes
create or replace function public.payroll_check_tenancy()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_row jsonb := to_jsonb(new);   -- cada tabla tiene columnas distintas: se leen como JSON
begin
  if not exists (select 1 from public.employees e where e.id = new.employee_id and e.company_id = new.company_id) then
    raise exception 'El empleado no pertenece a la empresa';
  end if;
  if v_row ? 'concept_id' and v_row->>'concept_id' is not null
     and not exists (select 1 from public.pay_concepts c where c.id = (v_row->>'concept_id')::uuid and c.company_id = new.company_id) then
    raise exception 'El concepto no pertenece a la empresa';
  end if;
  if v_row ? 'run_id'
     and not exists (select 1 from public.payroll_runs r where r.id = (v_row->>'run_id')::uuid and r.company_id = new.company_id) then
    raise exception 'La nómina no pertenece a la empresa';
  end if;
  return new;
end;
$$;
create trigger employee_concepts_tenancy before insert or update on public.employee_concepts
  for each row execute function public.payroll_check_tenancy();
create trigger loans_tenancy before insert or update on public.loans
  for each row execute function public.payroll_check_tenancy();
create trigger payroll_adjustments_tenancy before insert or update on public.payroll_adjustments
  for each row execute function public.payroll_check_tenancy();

-- Al crear un préstamo: saldo = capital, cuota calculada si no viene, autor
create or replace function public.loans_prepare()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.balance := new.principal;
    new.created_by := coalesce(new.created_by, (select auth.uid()));
    if new.kind = 'advance' then new.installments := 1; end if;
    if new.installment_amount is null or new.installment_amount <= 0 then
      new.installment_amount := ceil(new.principal * 100 / new.installments) / 100;
    end if;
  end if;
  return new;
end;
$$;
create trigger loans_prepare before insert on public.loans
  for each row execute function public.loans_prepare();

-- ---------------------------------------------------------------------------
-- Cambios de estado
--   draft ⇄ review → approved → paid
--   cualquiera (menos anulada) → voided, con motivo: desbloquea y revierte cuotas
-- ---------------------------------------------------------------------------
create or replace function public.transition_payroll(p_run_id uuid, p_to public.payroll_status, p_reason text default null)
returns public.payroll_status
language plpgsql security definer set search_path = '' as $$
declare
  r          public.payroll_runs;
  v_uid      uuid := (select auth.uid());
  v_count    integer;
  v_line     record;
begin
  select * into r from public.payroll_runs where id = p_run_id for update;
  if r.id is null or not public.is_admin(r.company_id) then
    raise exception 'No autorizado' using errcode = '42501';
  end if;
  perform set_config('app.audit_reason', coalesce(p_reason, ''), true);

  if r.status = p_to then return r.status; end if;

  if p_to = 'review' and r.status = 'draft' then
    select count(*) into v_count from public.payroll_items where run_id = r.id;
    if v_count = 0 or r.generated_at is null then
      raise exception 'Calcula la nómina antes de enviarla a revisión';
    end if;
    update public.payroll_runs set status = 'review', reviewed_by = v_uid, reviewed_at = now() where id = r.id;

  elsif p_to = 'draft' and r.status = 'review' then
    update public.payroll_runs set status = 'draft' where id = r.id;

  elsif p_to = 'approved' and r.status = 'review' then
    -- No se aprueba con días incompletos de los empleados incluidos
    select count(*) into v_count
    from public.attendance_days a
    join public.payroll_items i on i.employee_id = a.employee_id and i.run_id = r.id
    where a.work_date between r.period_start and r.period_end and a.status = 'incomplete';
    if v_count > 0 then
      raise exception 'Hay % día(s) con ponches incompletos en el período. Corrígelos y vuelve a calcular la nómina.', v_count;
    end if;

    -- Cuotas de préstamos y avances: el saldo debe alcanzar (si no, la nómina está desactualizada)
    for v_line in
      select l.loan_id, l.item_id, sum(l.amount) as amount
      from public.payroll_item_lines l where l.run_id = r.id and l.loan_id is not null
      group by l.loan_id, l.item_id
    loop
      update public.loans set balance = balance - v_line.amount,
                              status = case when balance - v_line.amount <= 0 then 'paid'::public.loan_status else status end
      where id = v_line.loan_id and status = 'active' and balance >= v_line.amount;
      if not found then
        raise exception 'Un préstamo cambió desde que se calculó la nómina. Vuelve a calcularla.';
      end if;
      insert into public.loan_payments (loan_id, company_id, run_id, payroll_item_id, amount)
      values (v_line.loan_id, r.company_id, r.id, v_line.item_id, v_line.amount);
    end loop;

    -- Bloquea la asistencia y la producción usadas
    update public.attendance_days a set locked = true, payroll_run_id = r.id
    from public.payroll_items i
    where i.run_id = r.id and a.employee_id = i.employee_id and a.work_date between r.period_start and r.period_end;
    update public.production_entries p set locked = true, payroll_run_id = r.id
    from public.payroll_items i
    where i.run_id = r.id and p.employee_id = i.employee_id and p.work_date between r.period_start and r.period_end;

    update public.payroll_runs set status = 'approved', approved_by = v_uid, approved_at = now() where id = r.id;

  elsif p_to = 'paid' and r.status = 'approved' then
    update public.payroll_runs set status = 'paid', paid_at = now() where id = r.id;

  elsif p_to = 'voided' and r.status <> 'voided' then
    if length(trim(coalesce(p_reason, ''))) < 5 then
      raise exception 'Escribe el motivo de la anulación';
    end if;
    -- Revierte cuotas
    update public.loans l set balance = l.balance + lp.amount, status = 'active'
    from (select loan_id, sum(amount) amount from public.loan_payments where run_id = r.id group by loan_id) lp
    where l.id = lp.loan_id;
    delete from public.loan_payments where run_id = r.id;
    -- Desbloquea
    update public.attendance_days set locked = false, payroll_run_id = null where payroll_run_id = r.id;
    update public.production_entries set locked = false, payroll_run_id = null where payroll_run_id = r.id;
    update public.payroll_runs set status = 'voided', voided_by = v_uid, voided_at = now(), voided_reason = trim(p_reason) where id = r.id;

  else
    raise exception 'No se puede pasar una nómina de % a %', r.status, p_to;
  end if;
  return p_to;
end;
$$;
revoke execute on function public.transition_payroll(uuid, public.payroll_status, text) from anon, public;
grant execute on function public.transition_payroll(uuid, public.payroll_status, text) to authenticated;

-- Registrar un pago (de todo el lote o de un empleado). Cuando todos están pagados, la nómina pasa a pagada.
create or replace function public.record_payroll_payment(
  p_run_id uuid, p_item_id uuid, p_method public.payment_method, p_reference text, p_paid_at date
)
returns public.payroll_status
language plpgsql security definer set search_path = '' as $$
declare
  r        public.payroll_runs;
  v_amount numeric;
  v_left   integer;
begin
  select * into r from public.payroll_runs where id = p_run_id for update;
  if r.id is null or not public.is_admin(r.company_id) then
    raise exception 'No autorizado' using errcode = '42501';
  end if;
  if r.status <> 'approved' then
    raise exception 'Solo se registran pagos de una nómina aprobada';
  end if;
  if p_paid_at > (now() at time zone 'America/Santo_Domingo')::date + 7 then
    raise exception 'La fecha de pago está muy en el futuro';
  end if;

  if p_item_id is null then
    select coalesce(sum(net), 0) into v_amount from public.payroll_items i
    where i.run_id = r.id and not exists (select 1 from public.payroll_payments p where p.payroll_item_id = i.id);
    insert into public.payroll_payments (run_id, company_id, payroll_item_id, method, reference, paid_at, amount, recorded_by)
    values (r.id, r.company_id, null, p_method, nullif(trim(p_reference), ''), p_paid_at, v_amount, (select auth.uid()));
    v_left := 0;
  else
    select net into v_amount from public.payroll_items where id = p_item_id and run_id = r.id;
    if v_amount is null then raise exception 'El volante no pertenece a esta nómina'; end if;
    insert into public.payroll_payments (run_id, company_id, payroll_item_id, method, reference, paid_at, amount, recorded_by)
    values (r.id, r.company_id, p_item_id, p_method, nullif(trim(p_reference), ''), p_paid_at, v_amount, (select auth.uid()));
    select count(*) into v_left from public.payroll_items i
    where i.run_id = r.id and not exists (select 1 from public.payroll_payments p where p.payroll_item_id = i.id);
  end if;

  if v_left = 0 then
    update public.payroll_runs set status = 'paid', paid_at = now() where id = r.id;
    return 'paid';
  end if;
  return 'approved';
exception when unique_violation then
  raise exception 'Ese empleado ya tiene un pago registrado en esta nómina';
end;
$$;
revoke execute on function public.record_payroll_payment(uuid, uuid, public.payment_method, text, date) from anon, public;
grant execute on function public.record_payroll_payment(uuid, uuid, public.payment_method, text, date) to authenticated;

-- ---------------------------------------------------------------------------
-- RLS. Supervisores: nada (decisión D4). Empleados: lo suyo de nóminas aprobadas o pagadas.
-- ---------------------------------------------------------------------------
alter table public.pay_concepts        enable row level security;
alter table public.employee_concepts   enable row level security;
alter table public.loans               enable row level security;
alter table public.loan_payments       enable row level security;
alter table public.payroll_runs        enable row level security;
alter table public.payroll_items       enable row level security;
alter table public.payroll_item_lines  enable row level security;
alter table public.payroll_adjustments enable row level security;
alter table public.payroll_payments    enable row level security;

create policy pay_concepts_admin on public.pay_concepts for all to authenticated
  using (public.is_admin(company_id)) with check (public.is_admin(company_id));
create policy employee_concepts_admin on public.employee_concepts for all to authenticated
  using (public.is_admin(company_id)) with check (public.is_admin(company_id));

create policy loans_select on public.loans for select to authenticated
  using (public.is_admin(company_id) or employee_id in (select public.my_employee_ids()));
create policy loans_insert on public.loans for insert to authenticated with check (public.is_admin(company_id));
create policy loans_update on public.loans for update to authenticated
  using (public.is_admin(company_id)) with check (public.is_admin(company_id));
-- El saldo y el capital no se editan a mano
revoke update on public.loans from anon, authenticated;
grant update (status, note) on public.loans to authenticated;

create policy loan_payments_select on public.loan_payments for select to authenticated
  using (public.is_admin(company_id) or loan_id in (select id from public.loans where employee_id in (select public.my_employee_ids())));

-- Visible para el empleado: nómina aprobada o pagada donde tiene volante
create or replace function public.my_payroll_run_ids()
returns setof uuid language sql stable security definer set search_path = '' as $$
  select i.run_id from public.payroll_items i
  join public.payroll_runs r on r.id = i.run_id
  where r.status in ('approved', 'paid') and i.employee_id in (select public.my_employee_ids());
$$;
revoke execute on function public.my_payroll_run_ids() from anon, public;
grant execute on function public.my_payroll_run_ids() to authenticated;

create policy payroll_runs_select on public.payroll_runs for select to authenticated
  using (public.is_admin(company_id) or id in (select public.my_payroll_run_ids()));
create policy payroll_runs_insert on public.payroll_runs for insert to authenticated
  with check (public.is_admin(company_id) and status = 'draft');
create policy payroll_runs_delete on public.payroll_runs for delete to authenticated
  using (public.is_admin(company_id) and status = 'draft');
-- Estado y totales solo por transition_payroll / el servidor; el admin puede cambiar la nota y la fecha de pago
revoke update on public.payroll_runs from anon, authenticated;
grant update (note, pay_date) on public.payroll_runs to authenticated;
create policy payroll_runs_update on public.payroll_runs for update to authenticated
  using (public.is_admin(company_id)) with check (public.is_admin(company_id));

create policy payroll_items_select on public.payroll_items for select to authenticated
  using (public.is_admin(company_id) or (employee_id in (select public.my_employee_ids()) and run_id in (select public.my_payroll_run_ids())));
create policy payroll_item_lines_select on public.payroll_item_lines for select to authenticated
  using (public.is_admin(company_id) or item_id in (
    select i.id from public.payroll_items i where i.employee_id in (select public.my_employee_ids()) and i.run_id in (select public.my_payroll_run_ids())));
revoke insert, update, delete on public.payroll_items, public.payroll_item_lines from anon, authenticated;

create policy payroll_adjustments_admin on public.payroll_adjustments for all to authenticated
  using (public.is_admin(company_id)) with check (public.is_admin(company_id));

create policy payroll_payments_select on public.payroll_payments for select to authenticated
  using (public.is_admin(company_id));
revoke insert, update, delete on public.payroll_payments from anon, authenticated;

-- ---------------------------------------------------------------------------
-- Auditoría (los volantes no se auditan uno a uno: se regeneran completos; queda la nómina)
-- ---------------------------------------------------------------------------
create trigger audit_pay_concepts after insert or update or delete on public.pay_concepts
  for each row execute function public.audit_row();
create trigger audit_employee_concepts after insert or update or delete on public.employee_concepts
  for each row execute function public.audit_row();
create trigger audit_loans after insert or update or delete on public.loans
  for each row execute function public.audit_row();
create trigger audit_payroll_runs after insert or update or delete on public.payroll_runs
  for each row execute function public.audit_row('totals', 'rules_snapshot');
create trigger audit_payroll_adjustments after insert or update or delete on public.payroll_adjustments
  for each row execute function public.audit_row();
create trigger audit_payroll_payments after insert on public.payroll_payments
  for each row execute function public.audit_row();

-- ---------------------------------------------------------------------------
-- Producción bloqueada: solo la nómina puede quitar el bloqueo (al anular).
-- Bloquear/desbloquear no se audita fila por fila (queda en la nómina).
-- ---------------------------------------------------------------------------
create or replace function public.production_entries_prepare()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_emp  record;
  v_item record;
  v_tz   text;
begin
  if tg_op = 'UPDATE' and old.locked then
    -- Solo se permite quitar el bloqueo (transition_payroll al anular), sin cambiar nada más
    if new.locked or (new.employee_id, new.item_id, new.work_date, new.quantity, new.note)
                     is distinct from (old.employee_id, old.item_id, old.work_date, old.quantity, old.note) then
      raise exception 'Este registro ya está incluido en una nómina aprobada y no se puede cambiar';
    end if;
    return new;
  end if;
  if tg_op = 'UPDATE' and new.locked and not old.locked then
    return new;  -- lo bloquea la nómina al aprobarse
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

drop trigger audit_production_entries_change on public.production_entries;
create trigger audit_production_entries_update after update on public.production_entries
  for each row when (old.locked is not distinct from new.locked) execute function public.audit_row();
create trigger audit_production_entries_delete after delete on public.production_entries
  for each row execute function public.audit_row();
