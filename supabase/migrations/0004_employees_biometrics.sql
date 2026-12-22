-- PonchApp · 0004 · Empleados, compensación, credenciales de kiosco y biometría
--
-- Diseño de seguridad:
--  * employees              → datos generales. Admin + supervisor de la sucursal + el propio empleado.
--  * employee_compensation  → tipo de pago, tarifa y cuenta bancaria (cifrada en la app). SOLO admin
--                             (y el propio empleado puede leer la suya).
--  * employee_credentials   → hash del PIN de kiosco. Sin políticas: solo funciones SECURITY DEFINER.
--  * face_embeddings        → vectores faciales. Sin políticas: solo funciones SECURITY DEFINER y
--                             la service role del kiosco. Nunca se devuelven al cliente.

create table public.employees (
  id                uuid primary key default gen_random_uuid(),
  company_id        uuid not null references public.companies(id) on delete cascade,
  branch_id         uuid not null references public.branches(id),
  department_id     uuid references public.departments(id) on delete set null,
  position_id       uuid references public.positions(id) on delete set null,
  user_id           uuid references auth.users(id) on delete set null,
  code              text not null,
  first_name        text not null check (length(trim(first_name)) between 1 and 80),
  last_name         text not null check (length(trim(last_name)) between 1 and 80),
  cedula            text not null check (cedula ~ '^[0-9]{11}$'),
  phone             text,
  email             text,
  photo_path        text,
  hire_date         date not null default current_date,
  termination_date  date,
  status            public.employee_status not null default 'active',
  created_by        uuid references auth.users(id),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  unique (company_id, cedula),
  unique (company_id, code),
  unique (company_id, user_id)
);
create index employees_company_branch_idx on public.employees (company_id, branch_id) where status = 'active';
create index employees_user_idx on public.employees (user_id) where user_id is not null;
create trigger employees_touch before update on public.employees
  for each row execute function public.touch_updated_at();

-- La sucursal del empleado debe pertenecer a su empresa (igual depto/puesto)
create or replace function public.employees_check_tenancy()
returns trigger language plpgsql set search_path = '' as $$
begin
  if not exists (select 1 from public.branches b where b.id = new.branch_id and b.company_id = new.company_id) then
    raise exception 'La sucursal no pertenece a la empresa';
  end if;
  if new.department_id is not null and not exists (
    select 1 from public.departments d where d.id = new.department_id and d.company_id = new.company_id) then
    raise exception 'El departamento no pertenece a la empresa';
  end if;
  if new.position_id is not null and not exists (
    select 1 from public.positions p where p.id = new.position_id and p.company_id = new.company_id) then
    raise exception 'El puesto no pertenece a la empresa';
  end if;
  if tg_op = 'UPDATE' and new.company_id <> old.company_id then
    raise exception 'No se puede cambiar la empresa de un empleado';
  end if;
  return new;
end;
$$;
create trigger employees_tenancy before insert or update on public.employees
  for each row execute function public.employees_check_tenancy();

create table public.employee_compensation (
  employee_id         uuid primary key references public.employees(id) on delete cascade,
  company_id          uuid not null references public.companies(id) on delete cascade,
  pay_type            public.pay_type not null default 'hourly',
  hourly_rate         numeric(12,2) not null default 0 check (hourly_rate >= 0),
  bank_id             smallint references public.banks(id),
  bank_account_type   public.bank_account_type,
  bank_account_enc    text,      -- AES-256-GCM (v{n}:iv:tag:ciphertext, base64) — cifrado en el servidor de la app
  bank_account_last4  text check (bank_account_last4 is null or bank_account_last4 ~ '^[0-9]{1,4}$'),
  bank_key_version    smallint,
  updated_at          timestamptz not null default now(),
  updated_by          uuid references auth.users(id)
);
create trigger employee_compensation_touch before update on public.employee_compensation
  for each row execute function public.touch_updated_at();

create table public.employee_credentials (
  employee_id     uuid primary key references public.employees(id) on delete cascade,
  kiosk_pin_hash  text not null,
  pin_set_at      timestamptz not null default now(),
  failed_attempts smallint not null default 0,
  locked_until    timestamptz
);

-- Texto de consentimiento versionado (company_id NULL = texto general del sistema)
create table public.consent_texts (
  id          uuid primary key default gen_random_uuid(),
  company_id  uuid references public.companies(id) on delete cascade,
  version     integer not null,
  body        text not null,
  active      boolean not null default true,
  created_at  timestamptz not null default now(),
  unique nulls not distinct (company_id, version)
);

insert into public.consent_texts (company_id, version, body) values (null, 1,
$txt$Autorizo a mi empleador a capturar y procesar una representación matemática (vector) de mi rostro con el único fin de registrar mi asistencia ("ponche") en los dispositivos de la empresa.

Entiendo que:
1. No se guardan fotografías de las muestras de enrolamiento, solo vectores numéricos que no permiten reconstruir mi imagen.
2. En cada ponche se guarda una miniatura como evidencia, accesible solo por personal autorizado.
3. Estos datos no se comparten con terceros ni se usan para otro fin.
4. Puedo solicitar en cualquier momento la eliminación de mis datos biométricos; en ese caso podré ponchar con mi cédula y PIN.
5. Mis datos se conservan mientras dure mi relación laboral o hasta que solicite su eliminación.$txt$);

create table public.biometric_consents (
  id                   uuid primary key default gen_random_uuid(),
  employee_id          uuid not null references public.employees(id) on delete cascade,
  company_id           uuid not null references public.companies(id) on delete cascade,
  consent_text_id      uuid not null references public.consent_texts(id),
  consent_text_sha256  text not null,
  accepted_at          timestamptz not null default now(),
  recorded_by          uuid references auth.users(id),
  device_info          text,
  revoked_at           timestamptz,
  revoked_by           uuid references auth.users(id),
  revoke_reason        text
);
create index biometric_consents_employee_idx on public.biometric_consents (employee_id) where revoked_at is null;

create table public.face_embeddings (
  id             uuid primary key default gen_random_uuid(),
  company_id     uuid not null references public.companies(id) on delete cascade,
  employee_id    uuid not null references public.employees(id) on delete cascade,
  embedding      extensions.vector(1024) not null,
  pose           text not null check (pose in ('front', 'left', 'right', 'up', 'down')),
  quality_score  real,
  model_version  text not null,
  created_by     uuid references auth.users(id),
  created_at     timestamptz not null default now()
);
-- Human compara rostros por distancia euclidiana → índice L2
create index face_embeddings_hnsw on public.face_embeddings using hnsw (embedding extensions.vector_l2_ops);
create index face_embeddings_company_idx on public.face_embeddings (company_id, employee_id);

-- ---------------------------------------------------------------------------
-- Similitud compatible con @vladmandic/human (match.similarity con
-- order=2, multiplier=25, min=0.2, max=0.8): > 0.5 se considera la misma persona.
--   dist = 25·d²  →  root = 5·d  →  sim = (1 − 0.05·d − 0.2) / 0.6
-- ---------------------------------------------------------------------------
create or replace function public.face_similarity(p_l2_distance double precision)
returns real language sql immutable set search_path = '' as $$
  select greatest(0, least(1, (0.8 - 0.05 * p_l2_distance) / 0.6))::real;
$$;

-- ---------------------------------------------------------------------------
-- Auxiliar: ¿puede el usuario actual ver/gestionar este empleado?
-- ---------------------------------------------------------------------------
create or replace function public.can_access_employee(p_employee uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.employees e
    where e.id = p_employee
      and (public.can_access_branch(e.company_id, e.branch_id) or e.user_id = (select auth.uid()))
  );
$$;

create or replace function public.can_manage_employee(p_employee uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.employees e
    where e.id = p_employee and public.can_access_branch(e.company_id, e.branch_id)
  );
$$;

create or replace function public.my_employee_ids()
returns setof uuid language sql stable security definer set search_path = '' as $$
  select id from public.employees where user_id = (select auth.uid());
$$;

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------
alter table public.employees             enable row level security;
alter table public.employee_compensation enable row level security;
alter table public.employee_credentials  enable row level security;
alter table public.consent_texts         enable row level security;
alter table public.biometric_consents    enable row level security;
alter table public.face_embeddings       enable row level security;

create policy employees_select on public.employees for select to authenticated
  using (public.can_access_branch(company_id, branch_id) or user_id = (select auth.uid()));
create policy employees_insert on public.employees for insert to authenticated
  with check (public.can_access_branch(company_id, branch_id));
create policy employees_update on public.employees for update to authenticated
  using (public.can_access_branch(company_id, branch_id))
  with check (public.can_access_branch(company_id, branch_id));
create policy employees_delete on public.employees for delete to authenticated
  using (public.is_admin(company_id));

create policy compensation_select on public.employee_compensation for select to authenticated
  using (public.is_admin(company_id) or employee_id in (select public.my_employee_ids()));
create policy compensation_write on public.employee_compensation for all to authenticated
  using (public.is_admin(company_id)) with check (public.is_admin(company_id));

-- employee_credentials y face_embeddings: RLS activo y SIN políticas → nadie con
-- rol anon/authenticated puede leerlas ni escribirlas directamente.
revoke all on public.employee_credentials from anon, authenticated;
revoke all on public.face_embeddings from anon, authenticated;

create policy consent_texts_select on public.consent_texts for select to authenticated
  using (company_id is null or public.is_member(company_id));
create policy consent_texts_write on public.consent_texts for all to authenticated
  using (company_id is not null and public.is_admin(company_id))
  with check (company_id is not null and public.is_admin(company_id));

create policy biometric_consents_select on public.biometric_consents for select to authenticated
  using (public.can_access_employee(employee_id));
create policy biometric_consents_insert on public.biometric_consents for insert to authenticated
  with check (public.can_manage_employee(employee_id) and recorded_by = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- RPC: estado biométrico (sin exponer vectores)
-- ---------------------------------------------------------------------------
create or replace function public.employee_biometric_status(p_employee_ids uuid[])
returns table (employee_id uuid, samples integer, enrolled_at timestamptz, has_consent boolean, has_pin boolean)
language sql stable security definer set search_path = '' as $$
  select e.id,
         (select count(*)::int from public.face_embeddings f where f.employee_id = e.id),
         (select max(f.created_at) from public.face_embeddings f where f.employee_id = e.id),
         exists (select 1 from public.biometric_consents c where c.employee_id = e.id and c.revoked_at is null),
         exists (select 1 from public.employee_credentials k where k.employee_id = e.id)
  from public.employees e
  where e.id = any (p_employee_ids) and public.can_access_employee(e.id);
$$;

-- ---------------------------------------------------------------------------
-- RPC: enrolar rostro. p_samples = [{ "embedding": [1024 floats], "pose": "front", "quality": 0.93 }, ...]
-- Reemplaza las muestras anteriores. Devuelve aviso si el rostro coincide con OTRO empleado.
-- ---------------------------------------------------------------------------
create or replace function public.enroll_face(p_employee_id uuid, p_samples jsonb, p_model_version text)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_emp        record;
  v_count      int;
  v_threshold  real;
  v_dup        record;
  v_sample     jsonb;
begin
  select e.id, e.company_id, e.branch_id, e.status into v_emp from public.employees e where e.id = p_employee_id;
  if not found or not public.can_access_branch(v_emp.company_id, v_emp.branch_id) then
    raise exception 'No autorizado' using errcode = '42501';
  end if;
  if v_emp.status <> 'active' then
    raise exception 'El empleado está inactivo';
  end if;
  if not exists (select 1 from public.biometric_consents c where c.employee_id = p_employee_id and c.revoked_at is null) then
    raise exception 'El empleado no ha aceptado el consentimiento biométrico';
  end if;
  if jsonb_typeof(p_samples) <> 'array' then
    raise exception 'Formato de muestras inválido';
  end if;
  v_count := jsonb_array_length(p_samples);
  if v_count < 3 or v_count > 5 then
    raise exception 'Se requieren entre 3 y 5 muestras (recibidas: %)', v_count;
  end if;
  for v_sample in select * from jsonb_array_elements(p_samples) loop
    if jsonb_array_length(v_sample -> 'embedding') <> 1024 then
      raise exception 'Cada muestra debe tener un vector de 1024 valores';
    end if;
  end loop;

  select c.face_match_threshold into v_threshold from public.companies c where c.id = v_emp.company_id;

  -- ¿Este rostro ya pertenece a otro empleado de la empresa?
  select f.employee_id, max(public.face_similarity(f.embedding operator(extensions.<->) ((s ->> 'embedding')::extensions.vector))) as sim
    into v_dup
  from jsonb_array_elements(p_samples) s
  cross join public.face_embeddings f
  where f.company_id = v_emp.company_id and f.employee_id <> p_employee_id
  group by f.employee_id
  order by sim desc
  limit 1;

  if v_dup.employee_id is not null and v_dup.sim >= v_threshold then
    return jsonb_build_object(
      'ok', false,
      'reason', 'duplicate',
      'duplicate_employee_id', v_dup.employee_id,
      'similarity', round(v_dup.sim::numeric, 3)
    );
  end if;

  perform set_config('app.audit_reason', 'Enrolamiento facial', true);
  delete from public.face_embeddings where employee_id = p_employee_id;

  insert into public.face_embeddings (company_id, employee_id, embedding, pose, quality_score, model_version, created_by)
  select v_emp.company_id, p_employee_id,
         (s ->> 'embedding')::extensions.vector,
         coalesce(s ->> 'pose', 'front'),
         nullif(s ->> 'quality', '')::real,
         p_model_version,
         (select auth.uid())
  from jsonb_array_elements(p_samples) s;

  return jsonb_build_object('ok', true, 'samples', v_count);
end;
$$;

-- ---------------------------------------------------------------------------
-- RPC: borrar datos biométricos de un empleado (derecho del empleado)
-- ---------------------------------------------------------------------------
create or replace function public.delete_biometrics(p_employee_id uuid, p_reason text)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.can_manage_employee(p_employee_id) then
    raise exception 'No autorizado' using errcode = '42501';
  end if;
  if coalesce(length(trim(p_reason)), 0) < 3 then
    raise exception 'Debes indicar el motivo';
  end if;
  perform set_config('app.audit_reason', p_reason, true);
  delete from public.face_embeddings where employee_id = p_employee_id;
  update public.biometric_consents
     set revoked_at = now(), revoked_by = (select auth.uid()), revoke_reason = p_reason
   where employee_id = p_employee_id and revoked_at is null;
end;
$$;

-- ---------------------------------------------------------------------------
-- RPC: asignar PIN de kiosco (4 a 6 dígitos), guardado con bcrypt
-- ---------------------------------------------------------------------------
create or replace function public.set_employee_pin(p_employee_id uuid, p_pin text)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.can_manage_employee(p_employee_id) then
    raise exception 'No autorizado' using errcode = '42501';
  end if;
  if p_pin !~ '^[0-9]{4,6}$' then
    raise exception 'El PIN debe tener entre 4 y 6 dígitos';
  end if;
  insert into public.employee_credentials (employee_id, kiosk_pin_hash, pin_set_at, failed_attempts, locked_until)
  values (p_employee_id, extensions.crypt(p_pin, extensions.gen_salt('bf', 10)), now(), 0, null)
  on conflict (employee_id) do update
    set kiosk_pin_hash = excluded.kiosk_pin_hash, pin_set_at = now(), failed_attempts = 0, locked_until = null;
end;
$$;

revoke execute on function
  public.employee_biometric_status(uuid[]),
  public.enroll_face(uuid, jsonb, text),
  public.delete_biometrics(uuid, text),
  public.set_employee_pin(uuid, text),
  public.can_access_employee(uuid),
  public.can_manage_employee(uuid),
  public.my_employee_ids()
from anon, public;
grant execute on function
  public.employee_biometric_status(uuid[]),
  public.enroll_face(uuid, jsonb, text),
  public.delete_biometrics(uuid, text),
  public.set_employee_pin(uuid, text),
  public.can_access_employee(uuid),
  public.can_manage_employee(uuid),
  public.my_employee_ids()
to authenticated, service_role;

-- Siguiente código de empleado de la empresa (E0001, E0002, ...)
create or replace function public.next_employee_code(p_company uuid)
returns text language sql stable security definer set search_path = '' as $$
  select 'E' || lpad((coalesce(max(nullif(regexp_replace(code, '\D', '', 'g'), '')::int), 0) + 1)::text, 4, '0')
  from public.employees where company_id = p_company and public.is_staff(p_company);
$$;
revoke execute on function public.next_employee_code(uuid) from anon, public;
grant execute on function public.next_employee_code(uuid) to authenticated;
