-- PonchApp · Datos de prueba (SOLO desarrollo local)
-- Todos los datos son ficticios. Cédulas, nombres y empresas inventados.
--
-- Usuarios de prueba (contraseña para todos: PonchDemo.2027):
--   admin@ponchapp.test       → administrador de ambas empresas
--   supervisor@ponchapp.test  → supervisor de la sucursal "Santiago - Planta"
--   empleado@ponchapp.test    → empleado (portal) vinculado a Ana Rodríguez
-- PIN de kiosco de los empleados de prueba: 1234

-- ---------------------------------------------------------------------------
-- Usuarios de Auth
-- ---------------------------------------------------------------------------
do $$
declare
  u record;
begin
  for u in
    select * from (values
      ('00000000-0000-4000-8000-000000000001'::uuid, 'admin@ponchapp.test',      'Harold Admin (demo)'),
      ('00000000-0000-4000-8000-000000000002'::uuid, 'supervisor@ponchapp.test', 'Sofía Supervisora (demo)'),
      ('00000000-0000-4000-8000-000000000003'::uuid, 'empleado@ponchapp.test',   'Ana Rodríguez (demo)')
    ) as t(id, email, full_name)
  loop
    insert into auth.users (
      instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
      raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
      confirmation_token, recovery_token, email_change_token_new, email_change
    ) values (
      '00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated', u.email,
      extensions.crypt('PonchDemo.2027', extensions.gen_salt('bf')), now(),
      '{"provider":"email","providers":["email"]}', jsonb_build_object('full_name', u.full_name),
      now(), now(), '', '', '', ''
    );
    insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
    values (gen_random_uuid(), u.id, u.id::text,
            jsonb_build_object('sub', u.id::text, 'email', u.email, 'email_verified', true),
            'email', now(), now(), now());
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- Empresas, sucursales, departamentos y puestos
-- ---------------------------------------------------------------------------
insert into public.companies (id, name, rnc, slug, pay_frequency) values
  ('10000000-0000-4000-8000-000000000001', 'Empacadora del Cibao SRL (demo)', '130000001', 'empacadora-cibao', 'biweekly'),
  ('10000000-0000-4000-8000-000000000002', 'Panadería Doña Rosa (demo)',      '130000002', 'panaderia-dona-rosa', 'weekly');

insert into public.branches (id, company_id, name, address) values
  ('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', 'Santiago - Planta',         'Av. Circunvalación, Santiago'),
  ('20000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000001', 'Santo Domingo - Almacén',   'Av. Charles de Gaulle, Santo Domingo Este'),
  ('20000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000002', 'Principal',                 'Calle El Sol, Santiago');

insert into public.departments (id, company_id, name) values
  ('30000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', 'Empaque'),
  ('30000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000001', 'Almacén'),
  ('30000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000001', 'Administración'),
  ('30000000-0000-4000-8000-000000000004', '10000000-0000-4000-8000-000000000002', 'Producción'),
  ('30000000-0000-4000-8000-000000000005', '10000000-0000-4000-8000-000000000002', 'Ventas');

insert into public.positions (id, company_id, name) values
  ('40000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', 'Empacador(a)'),
  ('40000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000001', 'Montacarguista'),
  ('40000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000001', 'Auxiliar administrativo'),
  ('40000000-0000-4000-8000-000000000004', '10000000-0000-4000-8000-000000000002', 'Panadero(a)'),
  ('40000000-0000-4000-8000-000000000005', '10000000-0000-4000-8000-000000000002', 'Cajero(a)');

-- ---------------------------------------------------------------------------
-- Membresías
-- ---------------------------------------------------------------------------
insert into public.memberships (user_id, company_id, role, branch_id) values
  ('00000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', 'admin', null),
  ('00000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000002', 'admin', null),
  ('00000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000001', 'supervisor', '20000000-0000-4000-8000-000000000001'),
  ('00000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000001', 'employee', null);

-- ---------------------------------------------------------------------------
-- 10 empleados ficticios
-- ---------------------------------------------------------------------------
insert into public.employees (id, company_id, branch_id, department_id, position_id, user_id, code, first_name, last_name, cedula, phone, hire_date) values
  ('50000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000003', 'E0001', 'Ana',      'Rodríguez',  '40200000012', '809-555-0101', '2024-02-01'),
  ('50000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000001', null, 'E0002', 'Luis',     'Peña',       '40200000020', '809-555-0102', '2023-06-15'),
  ('50000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000001', null, 'E0003', 'María',    'Santos',     '40200000038', '829-555-0103', '2025-01-10'),
  ('50000000-0000-4000-8000-000000000004', '10000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000002', '40000000-0000-4000-8000-000000000002', null, 'E0004', 'José',     'Almonte',    '40200000046', '849-555-0104', '2022-09-05'),
  ('50000000-0000-4000-8000-000000000005', '10000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000003', '40000000-0000-4000-8000-000000000003', null, 'E0005', 'Carmen',   'De la Cruz', '40200000053', '809-555-0105', '2021-03-20'),
  ('50000000-0000-4000-8000-000000000006', '10000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000002', '30000000-0000-4000-8000-000000000002', '40000000-0000-4000-8000-000000000002', null, 'E0006', 'Pedro',    'Martínez',   '40200000061', '829-555-0106', '2024-11-01'),
  ('50000000-0000-4000-8000-000000000007', '10000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000002', '30000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000001', null, 'E0007', 'Yaritza',  'Fernández',  '40200000079', '849-555-0107', '2025-07-14'),
  ('50000000-0000-4000-8000-000000000008', '10000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000003', '30000000-0000-4000-8000-000000000004', '40000000-0000-4000-8000-000000000004', null, 'E0001', 'Ramón',    'Batista',    '40200000087', '809-555-0108', '2020-01-15'),
  ('50000000-0000-4000-8000-000000000009', '10000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000003', '30000000-0000-4000-8000-000000000004', '40000000-0000-4000-8000-000000000004', null, 'E0002', 'Juana',    'Taveras',    '40200000095', '829-555-0109', '2023-04-03'),
  ('50000000-0000-4000-8000-000000000010', '10000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000003', '30000000-0000-4000-8000-000000000005', '40000000-0000-4000-8000-000000000005', null, 'E0003', 'Esmeralda','Guzmán',     '40200000103', '849-555-0110', '2024-08-19');

insert into public.employee_compensation (employee_id, company_id, pay_type, hourly_rate, bank_id) values
  ('50000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', 'mixed',  120.00, 1),
  ('50000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000001', 'mixed',  120.00, 2),
  ('50000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000001', 'piece',    0.00, 3),
  ('50000000-0000-4000-8000-000000000004', '10000000-0000-4000-8000-000000000001', 'hourly', 165.00, 1),
  ('50000000-0000-4000-8000-000000000005', '10000000-0000-4000-8000-000000000001', 'hourly', 190.00, 2),
  ('50000000-0000-4000-8000-000000000006', '10000000-0000-4000-8000-000000000001', 'hourly', 165.00, 1),
  ('50000000-0000-4000-8000-000000000007', '10000000-0000-4000-8000-000000000001', 'mixed',  115.00, null),
  ('50000000-0000-4000-8000-000000000008', '10000000-0000-4000-8000-000000000002', 'hourly', 175.00, 2),
  ('50000000-0000-4000-8000-000000000009', '10000000-0000-4000-8000-000000000002', 'piece',    0.00, null),
  ('50000000-0000-4000-8000-000000000010', '10000000-0000-4000-8000-000000000002', 'hourly', 130.00, 3);

insert into public.employee_credentials (employee_id, kiosk_pin_hash)
select id, extensions.crypt('1234', extensions.gen_salt('bf', 10)) from public.employees;

-- ---------------------------------------------------------------------------
-- Turnos y asignaciones (Fase 3)
-- ---------------------------------------------------------------------------
insert into public.shifts (id, company_id, name, start_time, end_time, days_of_week, lunch_minutes, lunch_paid, color) values
  ('60000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', 'Diurno',    '08:00', '17:00', '{1,2,3,4,5}',   60, false, 'yellow'),
  ('60000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000001', 'Mixto',     '07:00', '15:00', '{1,2,3,4,5,6}', 30, false, 'green'),
  ('60000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000001', 'Nocturno',  '22:00', '06:00', '{1,2,3,4,5}',    0, true,  'blue'),
  ('60000000-0000-4000-8000-000000000004', '10000000-0000-4000-8000-000000000002', 'Madrugada', '04:00', '12:00', '{1,2,3,4,5,6}', 30, false, 'purple');


-- ---------------------------------------------------------------------------
-- Ponches de ejemplo de la última semana completa (lunes a sábado), relativos a la fecha
-- en que se corre el seed, para ver tardanzas, horas extra, ausencias e incompletos.
-- ---------------------------------------------------------------------------
do $$
declare
  tz     constant text := 'America/Santo_Domingo';
  -- Lunes de la última semana cuyo sábado ya pasó (hoy domingo → esta semana; hoy sábado → la anterior)
  monday date := date_trunc('week', (now() at time zone tz)::date - 6)::date;
  d      date;
  i      int;
  c1     constant uuid := '10000000-0000-4000-8000-000000000001';
  c2     constant uuid := '10000000-0000-4000-8000-000000000002';
  b1     constant uuid := '20000000-0000-4000-8000-000000000001';
  b2     constant uuid := '20000000-0000-4000-8000-000000000002';
  b3     constant uuid := '20000000-0000-4000-8000-000000000003';
begin
  -- Turnos vigentes desde el lunes de la semana de ejemplo (antes no hay ponches: serían ausencias falsas)
  insert into public.employee_shifts (company_id, employee_id, shift_id, valid_from) values
    ('10000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-000000000001', '60000000-0000-4000-8000-000000000001', monday),
    ('10000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-000000000002', '60000000-0000-4000-8000-000000000001', monday),
    ('10000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-000000000003', '60000000-0000-4000-8000-000000000001', monday),
    ('10000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-000000000004', '60000000-0000-4000-8000-000000000002', monday),
    ('10000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-000000000005', '60000000-0000-4000-8000-000000000001', monday),
    ('10000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-000000000006', '60000000-0000-4000-8000-000000000003', monday),
    ('10000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-000000000007', '60000000-0000-4000-8000-000000000001', monday),
    ('10000000-0000-4000-8000-000000000002', '50000000-0000-4000-8000-000000000008', '60000000-0000-4000-8000-000000000004', monday),
    ('10000000-0000-4000-8000-000000000002', '50000000-0000-4000-8000-000000000009', '60000000-0000-4000-8000-000000000004', monday),
    ('10000000-0000-4000-8000-000000000002', '50000000-0000-4000-8000-000000000010', '60000000-0000-4000-8000-000000000004', monday);

  -- Ponches a la hora local indicada
  create temporary table _p (company uuid, branch uuid, emp uuid, t timestamptz, type public.punch_type) on commit drop;

  for i in 0..4 loop  -- lunes a viernes
    d := monday + i;
    -- Ana (E0001): puntual, ponchea el almuerzo; el martes llega 25 min tarde
    insert into _p values
      (c1, b1, '50000000-0000-4000-8000-000000000001', ((d + case when i = 1 then time '08:25' else time '07:56' end) at time zone tz), 'in'),
      (c1, b1, '50000000-0000-4000-8000-000000000001', ((d + time '12:00') at time zone tz), 'lunch_out'),
      (c1, b1, '50000000-0000-4000-8000-000000000001', ((d + time '13:00') at time zone tz), 'lunch_in'),
      (c1, b1, '50000000-0000-4000-8000-000000000001', ((d + time '17:03') at time zone tz), 'out');
    -- Luis (E0002): jornadas largas → horas extra
    insert into _p values
      (c1, b1, '50000000-0000-4000-8000-000000000002', ((d + time '07:00') at time zone tz), 'in'),
      (c1, b1, '50000000-0000-4000-8000-000000000002', ((d + time '12:00') at time zone tz), 'lunch_out'),
      (c1, b1, '50000000-0000-4000-8000-000000000002', ((d + time '12:45') at time zone tz), 'lunch_in'),
      (c1, b1, '50000000-0000-4000-8000-000000000002', ((d + time '19:15') at time zone tz), 'out');
    -- María (E0003): falta el miércoles
    if i <> 2 then
      insert into _p values
        (c1, b1, '50000000-0000-4000-8000-000000000003', ((d + time '08:02') at time zone tz), 'in'),
        (c1, b1, '50000000-0000-4000-8000-000000000003', ((d + time '17:00') at time zone tz), 'out');
    end if;
    -- Carmen (E0005): el viernes olvida ponchar la salida
    insert into _p values (c1, b1, '50000000-0000-4000-8000-000000000005', ((d + time '07:50') at time zone tz), 'in');
    if i < 4 then
      insert into _p values (c1, b1, '50000000-0000-4000-8000-000000000005', ((d + time '17:05') at time zone tz), 'out');
    end if;
    -- Pedro (E0006): turno nocturno de lunes a jueves (sale al día siguiente)
    if i < 4 then
      insert into _p values
        (c1, b2, '50000000-0000-4000-8000-000000000006', ((d + time '21:55') at time zone tz), 'in'),
        (c1, b2, '50000000-0000-4000-8000-000000000006', ((d + 1 + time '06:00') at time zone tz), 'out');
    end if;
    -- Yaritza (E0007): no ponchea el almuerzo; el jueves está de licencia médica
    if i <> 3 then
      insert into _p values
        (c1, b2, '50000000-0000-4000-8000-000000000007', ((d + time '08:00') at time zone tz), 'in'),
        (c1, b2, '50000000-0000-4000-8000-000000000007', ((d + time '16:30') at time zone tz), 'out');
    end if;
    -- Ramón y Juana (panadería, madrugada)
    insert into _p values
      (c2, b3, '50000000-0000-4000-8000-000000000008', ((d + time '03:55') at time zone tz), 'in'),
      (c2, b3, '50000000-0000-4000-8000-000000000008', ((d + time '12:05') at time zone tz), 'out'),
      (c2, b3, '50000000-0000-4000-8000-000000000009', ((d + time '04:20') at time zone tz), 'in'),
      (c2, b3, '50000000-0000-4000-8000-000000000009', ((d + time '12:00') at time zone tz), 'out');
  end loop;

  -- José (E0004, turno mixto de lunes a sábado)
  for i in 0..5 loop
    d := monday + i;
    insert into _p values
      (c1, b1, '50000000-0000-4000-8000-000000000004', ((d + time '06:58') at time zone tz), 'in'),
      (c1, b1, '50000000-0000-4000-8000-000000000004', ((d + time '11:30') at time zone tz), 'lunch_out'),
      (c1, b1, '50000000-0000-4000-8000-000000000004', ((d + time '12:00') at time zone tz), 'lunch_in'),
      (c1, b1, '50000000-0000-4000-8000-000000000004', ((d + time '15:00') at time zone tz), 'out');
  end loop;

  insert into public.punches (company_id, branch_id, employee_id, type, punched_at, source, similarity, liveness_method, liveness_score)
  select company, branch, emp, type, t, 'face', 0.82, 'blink', 0.9 from _p where t < now();

  insert into public.leaves (company_id, employee_id, type, start_date, end_date, paid, note) values
    (c1, '50000000-0000-4000-8000-000000000007', 'medical', monday + 3, monday + 3, true, 'Cita médica (demo)');
end $$;

-- ---------------------------------------------------------------------------
-- Producción (Fase 4): catálogo, metas y registros de las últimas dos semanas
-- ---------------------------------------------------------------------------
insert into public.production_items (id, company_id, code, name, unit, rate_per_unit) values
  ('70000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', 'CAJA',  'Caja empacada',      'caja',    5.0000),
  ('70000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000001', 'ETIQ',  'Etiquetado',         'docena',  2.5000),
  ('70000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000001', 'FUNDA', 'Funda sellada',      'funda',   3.7500),
  ('70000000-0000-4000-8000-000000000004', '10000000-0000-4000-8000-000000000001', 'PALET', 'Paleta armada',      'paleta', 45.0000),
  ('70000000-0000-4000-8000-000000000005', '10000000-0000-4000-8000-000000000002', 'PAN',   'Bandeja de pan',     'bandeja', 12.0000),
  ('70000000-0000-4000-8000-000000000006', '10000000-0000-4000-8000-000000000002', 'BIZ',   'Bizcocho decorado',  'unidad', 85.0000);
update public.production_items set active = false where id = '70000000-0000-4000-8000-000000000004';

insert into public.production_goals (company_id, item_id, employee_id, department_id, daily_target_qty, bonus_type, bonus_value, valid_from) values
  -- Empaque: 120 cajas al día → 10 % extra sobre lo producido ese día
  ('10000000-0000-4000-8000-000000000001', '70000000-0000-4000-8000-000000000001', null, '30000000-0000-4000-8000-000000000001', 120, 'percent', 10, '2026-01-01'),
  -- Todos: 80 fundas al día → RD$150
  ('10000000-0000-4000-8000-000000000001', '70000000-0000-4000-8000-000000000003', null, null, 80, 'fixed', 150, '2026-01-01'),
  -- Ana: meta personal de etiquetado
  ('10000000-0000-4000-8000-000000000001', '70000000-0000-4000-8000-000000000002', '50000000-0000-4000-8000-000000000001', null, 50, 'fixed', 100, '2026-01-01'),
  -- Panadería: 40 bandejas → RD$200
  ('10000000-0000-4000-8000-000000000002', '70000000-0000-4000-8000-000000000005', null, null, 40, 'fixed', 200, '2026-01-01');

do $$
declare
  tz     constant text := 'America/Santo_Domingo';
  today  date := (now() at time zone tz)::date;
  monday date := date_trunc('week', today - 6)::date;   -- misma semana de ejemplo que los ponches
  d      date;
  n      int;
  c1     constant uuid := '10000000-0000-4000-8000-000000000001';
  c2     constant uuid := '10000000-0000-4000-8000-000000000002';
  caja   constant uuid := '70000000-0000-4000-8000-000000000001';
  etiq   constant uuid := '70000000-0000-4000-8000-000000000002';
  funda  constant uuid := '70000000-0000-4000-8000-000000000003';
  pan    constant uuid := '70000000-0000-4000-8000-000000000005';
  biz    constant uuid := '70000000-0000-4000-8000-000000000006';
begin
  -- Desde el lunes anterior a la semana de ejemplo hasta ayer, lunes a viernes
  for d in select g::date from generate_series(monday - 7, today - 1, interval '1 day') g where extract(isodow from g) < 6 loop
    n := extract(doy from d)::int;                         -- variación determinista por día
    -- Ana: cajas (a veces cumple la meta de 120) y etiquetado
    insert into public.production_entries (company_id, branch_id, employee_id, item_id, work_date, quantity, rate_snapshot) values
      (c1, '20000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-000000000001', caja, d, 105 + (n * 37) % 30, 0),
      (c1, '20000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-000000000001', etiq, d, 40 + (n * 11) % 20, 0),
      -- Luis: rápido, casi siempre cumple
      (c1, '20000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-000000000002', caja, d, 118 + (n * 13) % 25, 0),
      (c1, '20000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-000000000002', funda, d, 70 + (n * 7) % 20, 0);
    -- María (a destajo) no vino el miércoles de la semana de ejemplo
    if d <> monday + 2 then
      insert into public.production_entries (company_id, branch_id, employee_id, item_id, work_date, quantity, rate_snapshot) values
        (c1, '20000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-000000000003', caja, d, 125 + (n * 17) % 30, 0),
        (c1, '20000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-000000000003', funda, d, 78 + (n * 5) % 12, 0);
    end if;
    -- Yaritza (Santiago) con permiso médico el jueves de la semana de ejemplo
    if d <> monday + 3 then
      insert into public.production_entries (company_id, branch_id, employee_id, item_id, work_date, quantity, rate_snapshot, note) values
        (c1, '20000000-0000-4000-8000-000000000002', '50000000-0000-4000-8000-000000000007', caja, d, 95 + (n * 23) % 35, 0, case when n % 4 = 0 then 'Turno de la tarde' end);
    end if;
    -- Panadería: Juana (a destajo)
    insert into public.production_entries (company_id, branch_id, employee_id, item_id, work_date, quantity, rate_snapshot) values
      (c2, '20000000-0000-4000-8000-000000000003', '50000000-0000-4000-8000-000000000009', pan, d, 34 + (n * 3) % 12, 0),
      (c2, '20000000-0000-4000-8000-000000000003', '50000000-0000-4000-8000-000000000009', biz, d, 2 + n % 4, 0);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- Nómina (Fase 5): conceptos, un descuento recurrente, un avance y un préstamo
-- ---------------------------------------------------------------------------
insert into public.pay_concepts (id, company_id, code, name, kind, affects_tss, affects_isr) values
  ('80000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', 'INCENTIVO', 'Incentivo por asistencia', 'income', true, true),
  ('80000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000001', 'VIATICO', 'Viático de transporte', 'income', false, false),
  ('80000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000001', 'COOP', 'Cooperativa de empleados', 'deduction', false, false),
  ('80000000-0000-4000-8000-000000000004', '10000000-0000-4000-8000-000000000001', 'SEGURO', 'Seguro médico complementario', 'deduction', false, false),
  ('80000000-0000-4000-8000-000000000005', '10000000-0000-4000-8000-000000000002', 'COOP', 'Cooperativa', 'deduction', false, false);

do $$
declare
  tz     constant text := 'America/Santo_Domingo';
  monday date := date_trunc('week', (now() at time zone tz)::date - 6)::date;
  c1     constant uuid := '10000000-0000-4000-8000-000000000001';
begin
  insert into public.employee_concepts (company_id, employee_id, concept_id, amount, valid_from) values
    -- Luis aporta a la cooperativa; José recibe viático (no cotiza ni paga ISR)
    (c1, '50000000-0000-4000-8000-000000000002', '80000000-0000-4000-8000-000000000003', 500, monday - 30),
    (c1, '50000000-0000-4000-8000-000000000004', '80000000-0000-4000-8000-000000000002', 750, monday - 30);
  insert into public.loans (company_id, employee_id, kind, principal, installments, installment_amount, balance, start_date, note) values
    -- Avance de RD$3,000 a María: se descuenta completo en la próxima nómina
    (c1, '50000000-0000-4000-8000-000000000003', 'advance', 3000, 1, 3000, 3000, monday - 7, 'Gastos escolares'),
    -- Préstamo de RD$9,000 a Luis en 3 cuotas
    (c1, '50000000-0000-4000-8000-000000000002', 'loan', 9000, 3, 3000, 9000, monday - 7, 'Reparación de vivienda');
end $$;
