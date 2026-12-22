-- PonchApp · 0007 · Kiosco: dispositivos, ponches y evidencia
--
-- Seguridad:
--  * El kiosco NO tiene usuario de Supabase. Se vincula con código + PIN y recibe
--    un token firmado (cookie httpOnly). Sus rutas /api/kiosk/* usan la service role
--    y solo llaman funciones kiosk_* / register_punch, que NO están concedidas a
--    anon ni authenticated.
--  * punches: los usuarios solo leen (RLS). Revisar/anular va por RPC con motivo.

-- Ajustes de ponche por empresa
alter table public.companies
  add column duplicate_window_min smallint not null default 2 check (duplicate_window_min between 0 and 30),
  add column face_min_margin real not null default 0.04 check (face_min_margin between 0 and 0.3);

comment on column public.companies.face_min_margin is
  'Diferencia mínima de similitud entre el mejor y el segundo candidato. Si es menor, el ponche es ambiguo y se rechaza.';

-- ---------------------------------------------------------------------------
-- Dispositivos (kioscos)
-- ---------------------------------------------------------------------------
create table public.devices (
  id                    uuid primary key default gen_random_uuid(),
  company_id            uuid not null references public.companies(id) on delete cascade,
  branch_id             uuid not null references public.branches(id) on delete cascade,
  name                  text not null check (length(trim(name)) between 2 and 60),
  pairing_code          text not null unique check (pairing_code ~ '^[A-Z2-9]{8}$'),
  pin_hash              text not null,
  token_version         integer not null default 1,
  similarity_threshold  real check (similarity_threshold is null or similarity_threshold between 0.3 and 0.95),
  failed_attempts       smallint not null default 0,
  locked_until          timestamptz,
  paired_at             timestamptz,
  last_seen_at          timestamptz,
  clock_offset_ms       integer,
  user_agent            text,
  active                boolean not null default true,
  created_by            uuid references auth.users(id),
  created_at            timestamptz not null default now()
);
create index devices_company_idx on public.devices (company_id, branch_id);

create or replace function public.devices_check_tenancy()
returns trigger language plpgsql set search_path = '' as $$
begin
  if not exists (select 1 from public.branches b where b.id = new.branch_id and b.company_id = new.company_id) then
    raise exception 'La sucursal no pertenece a la empresa';
  end if;
  return new;
end;
$$;
create trigger devices_tenancy before insert or update on public.devices
  for each row execute function public.devices_check_tenancy();

-- Código de vinculación: 8 caracteres sin ambiguos (sin 0/O, 1/I/L)
create or replace function public.gen_pairing_code()
returns text language plpgsql volatile set search_path = '' as $$
declare
  alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  code text;
begin
  loop
    code := '';
    for i in 1..8 loop
      code := code || substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1);
    end loop;
    exit when not exists (select 1 from public.devices where pairing_code = code);
  end loop;
  return code;
end;
$$;

-- ---------------------------------------------------------------------------
-- Ponches
-- ---------------------------------------------------------------------------
create table public.punches (
  id                 uuid primary key default gen_random_uuid(),
  company_id         uuid not null references public.companies(id) on delete cascade,
  branch_id          uuid not null references public.branches(id),
  employee_id        uuid not null references public.employees(id) on delete cascade,
  device_id          uuid references public.devices(id) on delete set null,
  type               public.punch_type not null,
  punched_at         timestamptz not null default now(),
  source             public.punch_source not null,
  similarity         real,
  liveness_method    text check (liveness_method is null or liveness_method in ('blink', 'head_turn')),
  liveness_score     real,
  evidence_path      text,
  needs_review       boolean not null default false,
  review_note        text,
  reviewed_by        uuid references auth.users(id),
  reviewed_at        timestamptz,
  client_uuid        uuid unique,
  client_captured_at timestamptz,
  voided             boolean not null default false,
  void_reason        text,
  voided_by          uuid references auth.users(id),
  created_at         timestamptz not null default now()
);
create index punches_employee_time_idx on public.punches (employee_id, punched_at desc);
create index punches_company_branch_time_idx on public.punches (company_id, branch_id, punched_at desc);
create index punches_review_idx on public.punches (company_id) where needs_review and not voided;

alter table public.devices enable row level security;
alter table public.punches enable row level security;

create policy devices_select on public.devices for select to authenticated
  using (public.can_access_branch(company_id, branch_id));
create policy devices_update on public.devices for update to authenticated
  using (public.is_admin(company_id)) with check (public.is_admin(company_id));
create policy devices_delete on public.devices for delete to authenticated
  using (public.is_admin(company_id));
-- Los dispositivos se crean con create_device() (genera código y PIN con hash)
revoke insert on public.devices from anon, authenticated;
-- Nunca exponer el hash del PIN. OJO: revocar solo una columna no basta si existe el
-- privilegio a nivel de tabla, así que se revoca todo y se conceden columnas explícitas.
revoke all on public.devices from anon, authenticated;
grant select (id, company_id, branch_id, name, pairing_code, token_version, similarity_threshold,
              failed_attempts, locked_until, paired_at, last_seen_at, clock_offset_ms, user_agent,
              active, created_by, created_at)
  on public.devices to authenticated;
grant update (name, branch_id, similarity_threshold, active) on public.devices to authenticated;
grant delete on public.devices to authenticated;

create policy punches_select on public.punches for select to authenticated
  using (public.can_access_branch(company_id, branch_id) or employee_id in (select public.my_employee_ids()));
revoke insert, update, delete on public.punches from anon, authenticated;

-- Auditoría. Los cambios operativos (latido cada minuto, desfase del reloj, contador de
-- intentos, ruta de la evidencia) NO se auditan: inundarían el registro sin aportar nada.
-- El bloqueo por intentos (locked_until) sí queda registrado.
create trigger audit_devices after insert or delete on public.devices
  for each row execute function public.audit_row('pin_hash', 'pairing_code');
create trigger audit_devices_update after update on public.devices
  for each row
  when ((to_jsonb(old) - '{last_seen_at,clock_offset_ms,failed_attempts,user_agent}'::text[])
        is distinct from (to_jsonb(new) - '{last_seen_at,clock_offset_ms,failed_attempts,user_agent}'::text[]))
  execute function public.audit_row('pin_hash', 'pairing_code');
create trigger audit_punches after insert or delete on public.punches
  for each row execute function public.audit_row();
create trigger audit_punches_update after update on public.punches
  for each row
  when ((to_jsonb(old) - 'evidence_path') is distinct from (to_jsonb(new) - 'evidence_path'))
  execute function public.audit_row();

-- ---------------------------------------------------------------------------
-- Panel: gestión de dispositivos (admin)
-- ---------------------------------------------------------------------------
create or replace function public.create_device(p_branch_id uuid, p_name text, p_pin text)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_company uuid;
  v_dev public.devices;
begin
  select company_id into v_company from public.branches where id = p_branch_id;
  if v_company is null or not public.is_admin(v_company) then
    raise exception 'No autorizado' using errcode = '42501';
  end if;
  if p_pin !~ '^[0-9]{4,8}$' then
    raise exception 'El PIN del dispositivo debe tener entre 4 y 8 dígitos';
  end if;
  insert into public.devices (company_id, branch_id, name, pairing_code, pin_hash, created_by)
  values (v_company, p_branch_id, trim(p_name), public.gen_pairing_code(),
          extensions.crypt(p_pin, extensions.gen_salt('bf', 10)), (select auth.uid()))
  returning * into v_dev;
  return jsonb_build_object('id', v_dev.id, 'pairing_code', v_dev.pairing_code);
end;
$$;

-- Revoca la sesión actual del kiosco y genera un código nuevo (opcionalmente un PIN nuevo)
create or replace function public.reset_device(p_device_id uuid, p_new_pin text default null)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_dev public.devices;
begin
  select * into v_dev from public.devices where id = p_device_id;
  if not found or not public.is_admin(v_dev.company_id) then
    raise exception 'No autorizado' using errcode = '42501';
  end if;
  if p_new_pin is not null and p_new_pin !~ '^[0-9]{4,8}$' then
    raise exception 'El PIN del dispositivo debe tener entre 4 y 8 dígitos';
  end if;
  perform set_config('app.audit_reason', 'Reinicio de vinculación del kiosco', true);
  update public.devices
     set token_version = token_version + 1,
         pairing_code = public.gen_pairing_code(),
         pin_hash = coalesce(extensions.crypt(p_new_pin, extensions.gen_salt('bf', 10)), pin_hash),
         paired_at = null, failed_attempts = 0, locked_until = null
   where id = p_device_id
  returning * into v_dev;
  return jsonb_build_object('id', v_dev.id, 'pairing_code', v_dev.pairing_code);
end;
$$;

revoke execute on function public.create_device(uuid, text, text), public.reset_device(uuid, text) from anon, public;
grant execute on function public.create_device(uuid, text, text), public.reset_device(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Kiosco (SOLO service_role)
-- ---------------------------------------------------------------------------

-- Vincular: código + PIN. Bloqueo de 15 min tras 5 intentos fallidos.
create or replace function public.kiosk_pair(p_code text, p_pin text, p_user_agent text default null)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_dev public.devices;
begin
  select * into v_dev from public.devices where pairing_code = upper(trim(p_code)) and active;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'Código de vinculación inválido');
  end if;
  if v_dev.locked_until is not null and v_dev.locked_until > now() then
    return jsonb_build_object('ok', false, 'error', 'Demasiados intentos. Espera 15 minutos.');
  end if;
  if v_dev.paired_at is not null then
    -- El código sirve una sola vez: evita clonar un kiosco con un código + PIN filtrados
    return jsonb_build_object('ok', false, 'error', 'Este kiosco ya está vinculado en otro equipo. Pide al administrador que reinicie la vinculación.');
  end if;
  if v_dev.pin_hash <> extensions.crypt(p_pin, v_dev.pin_hash) then
    update public.devices
       set failed_attempts = failed_attempts + 1,
           locked_until = case when failed_attempts + 1 >= 5 then now() + interval '15 minutes' else null end
     where id = v_dev.id;
    return jsonb_build_object('ok', false, 'error', 'PIN incorrecto');
  end if;
  perform set_config('app.actor_kind', 'kiosk', true);
  perform set_config('app.audit_reason', 'Kiosco vinculado', true);
  update public.devices
     set failed_attempts = 0, locked_until = null, paired_at = now(), last_seen_at = now(),
         user_agent = left(p_user_agent, 250)
   where id = v_dev.id;
  return jsonb_build_object('ok', true, 'device_id', v_dev.id, 'company_id', v_dev.company_id,
                            'branch_id', v_dev.branch_id, 'token_version', v_dev.token_version);
end;
$$;

-- Verifica el PIN del dispositivo (para salir del modo kiosco)
create or replace function public.kiosk_check_pin(p_device_id uuid, p_pin text)
returns boolean
language plpgsql security definer set search_path = '' as $$
declare v_dev public.devices;
begin
  select * into v_dev from public.devices where id = p_device_id;
  if not found or (v_dev.locked_until is not null and v_dev.locked_until > now()) then
    return false;
  end if;
  if v_dev.pin_hash = extensions.crypt(p_pin, v_dev.pin_hash) then
    update public.devices set failed_attempts = 0 where id = p_device_id;
    return true;
  end if;
  update public.devices
     set failed_attempts = failed_attempts + 1,
         locked_until = case when failed_attempts + 1 >= 5 then now() + interval '15 minutes' else null end
   where id = p_device_id;
  return false;
end;
$$;

-- Salir del modo kiosco (tras verificar el PIN): libera la vinculación e invalida el token
create or replace function public.kiosk_unpair(p_device_id uuid)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform set_config('app.actor_kind', 'kiosk', true);
  perform set_config('app.audit_reason', 'Kiosco desvinculado desde el propio equipo', true);
  update public.devices set paired_at = null, token_version = token_version + 1 where id = p_device_id;
end;
$$;

-- Estado del dispositivo para validar el token en cada solicitud
create or replace function public.kiosk_device(p_device_id uuid)
returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', d.id, 'name', d.name, 'active', d.active, 'token_version', d.token_version,
    'company_id', d.company_id, 'company_name', c.name, 'branch_id', d.branch_id, 'branch_name', b.name,
    'threshold', coalesce(d.similarity_threshold, c.face_match_threshold),
    'min_margin', c.face_min_margin, 'timezone', c.timezone)
  from public.devices d
  join public.companies c on c.id = d.company_id
  join public.branches b on b.id = d.branch_id
  where d.id = p_device_id;
$$;

-- Identificación facial: mejor candidato y segundo candidato (de otro empleado)
create or replace function public.kiosk_identify(p_company_id uuid, p_embedding text)
returns table (employee_id uuid, similarity real, second_similarity real)
language plpgsql security definer set search_path = '' as $$
declare v extensions.vector(1024) := p_embedding::extensions.vector(1024);
begin
  -- Búsqueda HNSW iterativa: sigue buscando hasta llenar el LIMIT respetando el filtro por empresa
  perform set_config('hnsw.ef_search', '100', true);
  perform set_config('hnsw.iterative_scan', 'relaxed_order', true);
  return query
  with near as materialized (
    select f.employee_id as emp, f.embedding operator(extensions.<->) v as d
    from public.face_embeddings f
    where f.company_id = p_company_id
    order by f.embedding operator(extensions.<->) v
    limit 40
  ), per_emp as (
    select n.emp, min(n.d) as d
    from near n
    join public.employees e on e.id = n.emp and e.status = 'active'
    group by n.emp
    order by 2
    limit 2
  )
  select (array_agg(p.emp order by p.d))[1],
         public.face_similarity(min(p.d)),
         public.face_similarity((array_agg(p.d order by p.d))[2])
  from per_emp p
  having count(*) > 0;
end;
$$;

-- Sugerencia del siguiente tipo de ponche (heurística; en la Fase 3 usará el turno asignado).
-- Mira el último ponche de las últimas 16 h (soporta turnos que cruzan la medianoche).
create or replace function public.suggest_punch_type(p_employee_id uuid, p_at timestamptz, p_tz text)
returns public.punch_type
language plpgsql stable security definer set search_path = '' as $$
declare
  v_last record;
  v_local_hour int := extract(hour from p_at at time zone p_tz);
begin
  select type, punched_at into v_last
  from public.punches
  where employee_id = p_employee_id and not voided
    and punched_at > p_at - interval '16 hours' and punched_at <= p_at
  order by punched_at desc limit 1;

  if v_last is null or v_last.type = 'out' then return 'in'; end if;
  if v_last.type = 'lunch_out' then return 'lunch_in'; end if;
  if v_last.type = 'lunch_in' then return 'out'; end if;
  -- Último fue 'in': salida a almuerzo si es mediodía y lleva menos de 6 h; si no, salida
  if v_local_hour between 11 and 14 and p_at - v_last.punched_at < interval '6 hours' then
    return 'lunch_out';
  end if;
  return 'out';
end;
$$;

-- ¿El tipo es coherente con la secuencia? (si no, el ponche queda para revisión)
create or replace function public.punch_type_valid(p_employee_id uuid, p_type public.punch_type, p_at timestamptz)
returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare v_last public.punch_type;
begin
  select type into v_last from public.punches
  where employee_id = p_employee_id and not voided
    and punched_at > p_at - interval '16 hours' and punched_at <= p_at
  order by punched_at desc limit 1;
  return case p_type
    when 'in' then v_last is null or v_last = 'out'
    when 'lunch_out' then v_last in ('in', 'lunch_in')
    when 'lunch_in' then v_last = 'lunch_out'
    when 'out' then v_last in ('in', 'lunch_in')
  end;
end;
$$;

-- Registrar ponche. Hora del SERVIDOR (salvo sincronización offline, que se marca para revisión).
create or replace function public.register_punch(
  p_device_id        uuid,
  p_employee_id      uuid,
  p_source           public.punch_source,
  p_type             public.punch_type default null,
  p_similarity       real default null,
  p_liveness_method  text default null,
  p_liveness_score   real default null,
  p_client_uuid      uuid default null,
  p_captured_at      timestamptz default null,
  p_needs_review     boolean default false,
  p_review_note      text default null
)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_dev      record;
  v_emp      record;
  v_existing public.punches;
  v_last     public.punches;
  v_at       timestamptz;
  v_type     public.punch_type;
  v_review   boolean := p_needs_review;
  v_note     text := p_review_note;
  v_punch    public.punches;
begin
  select d.id, d.company_id, d.branch_id, d.active, c.timezone, c.duplicate_window_min
    into v_dev
  from public.devices d join public.companies c on c.id = d.company_id
  where d.id = p_device_id;
  if not found or not v_dev.active then
    return jsonb_build_object('status', 'error', 'error', 'Dispositivo inactivo');
  end if;

  select e.id, e.first_name, e.last_name, e.code, e.photo_path, e.status, e.company_id
    into v_emp
  from public.employees e where e.id = p_employee_id;
  if not found or v_emp.company_id <> v_dev.company_id then
    return jsonb_build_object('status', 'error', 'error', 'Empleado no encontrado');
  end if;
  if v_emp.status <> 'active' then
    return jsonb_build_object('status', 'error', 'error', 'Empleado inactivo');
  end if;

  -- Idempotencia (reintentos y sincronización offline)
  if p_client_uuid is not null then
    select * into v_existing from public.punches where client_uuid = p_client_uuid;
    if found then
      return jsonb_build_object('status', 'ok', 'replayed', true, 'punch_id', v_existing.id,
        'type', v_existing.type, 'punched_at', v_existing.punched_at,
        'employee', jsonb_build_object('id', v_emp.id, 'first_name', v_emp.first_name,
          'last_name', v_emp.last_name, 'code', v_emp.code, 'photo_path', v_emp.photo_path));
    end if;
  end if;

  if p_source = 'offline_sync' and p_captured_at is not null then
    v_at := least(p_captured_at, now());
    v_review := true;
    v_note := coalesce(v_note, 'Ponche registrado sin conexión');
  else
    v_at := now();
  end if;

  -- Anti-duplicado
  select * into v_last from public.punches
  where employee_id = p_employee_id and not voided and punched_at <= v_at
  order by punched_at desc limit 1;
  if v_last.id is not null and v_at - v_last.punched_at < make_interval(mins => v_dev.duplicate_window_min) then
    return jsonb_build_object('status', 'duplicate', 'last_type', v_last.type, 'last_at', v_last.punched_at,
      'employee', jsonb_build_object('id', v_emp.id, 'first_name', v_emp.first_name, 'last_name', v_emp.last_name,
        'code', v_emp.code, 'photo_path', v_emp.photo_path));
  end if;

  v_type := coalesce(p_type, public.suggest_punch_type(p_employee_id, v_at, v_dev.timezone));
  if not public.punch_type_valid(p_employee_id, v_type, v_at) then
    v_review := true;
    v_note := coalesce(v_note, 'Tipo de ponche fuera de secuencia');
  end if;
  if p_source = 'manual_pin' then
    v_review := true;
    v_note := coalesce(v_note, 'Ponche con cédula y PIN (rostro no reconocido)');
  end if;

  perform set_config('app.actor_kind', 'kiosk', true);
  perform set_config('app.audit_reason', coalesce(v_note, ''), true);
  insert into public.punches (company_id, branch_id, employee_id, device_id, type, punched_at, source,
    similarity, liveness_method, liveness_score, needs_review, review_note, client_uuid, client_captured_at)
  values (v_dev.company_id, v_dev.branch_id, p_employee_id, p_device_id, v_type, v_at, p_source,
    p_similarity, p_liveness_method, p_liveness_score, v_review, v_note, p_client_uuid, p_captured_at)
  returning * into v_punch;

  update public.devices set last_seen_at = now() where id = p_device_id;

  return jsonb_build_object('status', 'ok', 'punch_id', v_punch.id, 'type', v_punch.type,
    'punched_at', v_punch.punched_at, 'needs_review', v_punch.needs_review,
    'employee', jsonb_build_object('id', v_emp.id, 'first_name', v_emp.first_name,
      'last_name', v_emp.last_name, 'code', v_emp.code, 'photo_path', v_emp.photo_path));
end;
$$;

-- Cambiar el tipo sugerido justo después de ponchar (mismo kiosco, máx. 60 s)
create or replace function public.kiosk_change_punch_type(p_device_id uuid, p_punch_id uuid, p_type public.punch_type)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_punch public.punches;
begin
  select * into v_punch from public.punches where id = p_punch_id;
  if not found or v_punch.device_id is distinct from p_device_id or v_punch.voided then
    return jsonb_build_object('ok', false, 'error', 'Ponche no encontrado');
  end if;
  if now() - v_punch.created_at > interval '60 seconds' then
    return jsonb_build_object('ok', false, 'error', 'Ya no se puede cambiar este ponche');
  end if;
  perform set_config('app.actor_kind', 'kiosk', true);
  perform set_config('app.audit_reason', 'Tipo cambiado por el empleado en el kiosco', true);
  update public.punches
     set type = p_type,
         needs_review = needs_review or not public.punch_type_valid(employee_id, p_type, punched_at - interval '1 millisecond'),
         review_note = case when public.punch_type_valid(employee_id, p_type, punched_at - interval '1 millisecond')
                            then review_note else coalesce(review_note, 'Tipo de ponche fuera de secuencia') end
   where id = p_punch_id;
  return jsonb_build_object('ok', true, 'type', p_type);
end;
$$;

-- Ponche manual: cédula + PIN del empleado (bloqueo tras 5 intentos)
create or replace function public.kiosk_verify_employee_pin(p_company_id uuid, p_cedula text, p_pin text)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_emp  record;
  v_cred public.employee_credentials;
begin
  select e.id, e.status into v_emp from public.employees e
  where e.company_id = p_company_id and e.cedula = regexp_replace(p_cedula, '\D', '', 'g');
  if not found or v_emp.status <> 'active' then
    return jsonb_build_object('ok', false, 'error', 'Cédula o PIN incorrectos');
  end if;
  select * into v_cred from public.employee_credentials where employee_id = v_emp.id;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'No tienes PIN asignado. Habla con tu supervisor.');
  end if;
  if v_cred.locked_until is not null and v_cred.locked_until > now() then
    return jsonb_build_object('ok', false, 'error', 'PIN bloqueado por intentos fallidos. Espera 15 minutos.');
  end if;
  if v_cred.kiosk_pin_hash <> extensions.crypt(p_pin, v_cred.kiosk_pin_hash) then
    update public.employee_credentials
       set failed_attempts = failed_attempts + 1,
           locked_until = case when failed_attempts + 1 >= 5 then now() + interval '15 minutes' else null end
     where employee_id = v_emp.id;
    return jsonb_build_object('ok', false, 'error', 'Cédula o PIN incorrectos');
  end if;
  update public.employee_credentials set failed_attempts = 0, locked_until = null where employee_id = v_emp.id;
  return jsonb_build_object('ok', true, 'employee_id', v_emp.id);
end;
$$;

-- Guardar la ruta de la evidencia una vez subida
create or replace function public.kiosk_set_evidence(p_device_id uuid, p_punch_id uuid, p_path text)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform set_config('app.actor_kind', 'kiosk', true);
  update public.punches set evidence_path = p_path
  where id = p_punch_id and device_id = p_device_id and evidence_path is null;
end;
$$;

create or replace function public.kiosk_heartbeat(p_device_id uuid, p_clock_offset_ms integer)
returns void
language sql security definer set search_path = '' as $$
  update public.devices set last_seen_at = now(), clock_offset_ms = p_clock_offset_ms where id = p_device_id;
$$;

do $$
declare f text;
begin
  foreach f in array array[
    'public.kiosk_pair(text, text, text)',
    'public.kiosk_check_pin(uuid, text)',
    'public.kiosk_unpair(uuid)',
    'public.kiosk_device(uuid)',
    'public.kiosk_identify(uuid, text)',
    'public.register_punch(uuid, uuid, public.punch_source, public.punch_type, real, text, real, uuid, timestamptz, boolean, text)',
    'public.kiosk_change_punch_type(uuid, uuid, public.punch_type)',
    'public.kiosk_verify_employee_pin(uuid, text, text)',
    'public.kiosk_set_evidence(uuid, uuid, text)',
    'public.kiosk_heartbeat(uuid, integer)',
    'public.suggest_punch_type(uuid, timestamptz, text)',
    'public.punch_type_valid(uuid, public.punch_type, timestamptz)',
    'public.gen_pairing_code()'
  ] loop
    execute format('revoke execute on function %s from anon, authenticated, public', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- Panel: revisar y anular ponches (admin o supervisor de la sucursal)
-- ---------------------------------------------------------------------------
create or replace function public.review_punch(p_punch_id uuid, p_note text default null)
returns void
language plpgsql security definer set search_path = '' as $$
declare v_punch public.punches;
begin
  select * into v_punch from public.punches where id = p_punch_id;
  if not found or not public.can_access_branch(v_punch.company_id, v_punch.branch_id) then
    raise exception 'No autorizado' using errcode = '42501';
  end if;
  perform set_config('app.actor_kind', 'user', true);
  perform set_config('app.audit_reason', coalesce(nullif(trim(p_note), ''), 'Ponche revisado'), true);
  update public.punches
     set needs_review = false, reviewed_by = (select auth.uid()), reviewed_at = now(),
         review_note = coalesce(nullif(trim(p_note), ''), review_note)
   where id = p_punch_id;
end;
$$;

create or replace function public.void_punch(p_punch_id uuid, p_reason text)
returns void
language plpgsql security definer set search_path = '' as $$
declare v_punch public.punches;
begin
  select * into v_punch from public.punches where id = p_punch_id;
  if not found or not public.can_access_branch(v_punch.company_id, v_punch.branch_id) then
    raise exception 'No autorizado' using errcode = '42501';
  end if;
  if coalesce(length(trim(p_reason)), 0) < 3 then
    raise exception 'Debes indicar el motivo';
  end if;
  perform set_config('app.actor_kind', 'user', true);
  perform set_config('app.audit_reason', p_reason, true);
  update public.punches
     set voided = true, void_reason = p_reason, voided_by = (select auth.uid()), needs_review = false
   where id = p_punch_id;
end;
$$;

revoke execute on function public.review_punch(uuid, text), public.void_punch(uuid, text) from anon, public;
grant execute on function public.review_punch(uuid, text), public.void_punch(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Storage: evidencia de ponches (privado)
-- Ruta: punch-evidence/{company_id}/{branch_id}/{yyyy-mm}/{punch_id}.webp
-- Solo la service role sube; lee el admin o el supervisor de la sucursal.
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('punch-evidence', 'punch-evidence', false, 204800, array['image/webp', 'image/jpeg'])
on conflict (id) do nothing;

create or replace function public.storage_uuid_at(p_name text, p_index int)
returns uuid language plpgsql stable set search_path = '' as $$
declare v text := (storage.foldername(p_name))[p_index];
begin
  if v ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then return v::uuid; end if;
  return null;
end;
$$;

create policy "punch_evidence_select" on storage.objects for select to authenticated
  using (bucket_id = 'punch-evidence'
         and public.can_access_branch(public.storage_uuid_at(name, 1), public.storage_uuid_at(name, 2)));

-- Corregir hora y/o tipo de un ponche (motivo obligatorio; el audit_log guarda antes/después)
create or replace function public.correct_punch(p_punch_id uuid, p_new_time timestamptz, p_new_type public.punch_type, p_reason text)
returns void
language plpgsql security definer set search_path = '' as $$
declare v_punch public.punches;
begin
  select * into v_punch from public.punches where id = p_punch_id;
  if not found or not public.can_access_branch(v_punch.company_id, v_punch.branch_id) then
    raise exception 'No autorizado' using errcode = '42501';
  end if;
  if v_punch.voided then raise exception 'El ponche está anulado'; end if;
  if coalesce(length(trim(p_reason)), 0) < 3 then raise exception 'Debes indicar el motivo'; end if;
  if p_new_time > now() + interval '5 minutes' then raise exception 'La hora no puede estar en el futuro'; end if;
  perform set_config('app.actor_kind', 'user', true);
  perform set_config('app.audit_reason', p_reason, true);
  update public.punches
     set punched_at = coalesce(p_new_time, punched_at),
         type = coalesce(p_new_type, type),
         needs_review = false, reviewed_by = (select auth.uid()), reviewed_at = now(),
         review_note = p_reason
   where id = p_punch_id;
end;
$$;

-- Ponche registrado por un supervisor/admin (olvido, falla del kiosco). Motivo obligatorio.
create or replace function public.add_staff_punch(p_employee_id uuid, p_at timestamptz, p_type public.punch_type, p_reason text)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_emp public.employees;
  v_id  uuid;
begin
  select * into v_emp from public.employees where id = p_employee_id;
  if not found or not public.can_access_branch(v_emp.company_id, v_emp.branch_id) then
    raise exception 'No autorizado' using errcode = '42501';
  end if;
  if coalesce(length(trim(p_reason)), 0) < 3 then raise exception 'Debes indicar el motivo'; end if;
  if p_at > now() + interval '5 minutes' then raise exception 'La hora no puede estar en el futuro'; end if;
  if p_at < now() - interval '60 days' then raise exception 'Solo se pueden agregar ponches de los últimos 60 días'; end if;
  perform set_config('app.actor_kind', 'user', true);
  perform set_config('app.audit_reason', p_reason, true);
  insert into public.punches (company_id, branch_id, employee_id, type, punched_at, source, review_note, reviewed_by, reviewed_at)
  values (v_emp.company_id, v_emp.branch_id, v_emp.id, p_type, p_at, 'supervisor', p_reason, (select auth.uid()), now())
  returning id into v_id;
  return v_id;
end;
$$;

revoke execute on function public.correct_punch(uuid, timestamptz, public.punch_type, text),
                           public.add_staff_punch(uuid, timestamptz, public.punch_type, text) from anon, public;
grant execute on function public.correct_punch(uuid, timestamptz, public.punch_type, text),
                          public.add_staff_punch(uuid, timestamptz, public.punch_type, text) to authenticated;
