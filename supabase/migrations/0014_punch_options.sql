-- PonchApp · 0014 · Opciones de ponche por empresa
--
--  * require_blink: pedir un parpadeo (o giro de cabeza) antes de ponchar. Apagado por defecto:
--    basta con mirar a la cámara; los modelos antifraude revisan los cuadros igual.
--  * punch_lunch: ponchar la salida y el regreso del almuerzo. Apagado = solo entrada y salida.

alter table public.companies
  add column require_blink boolean not null default false,
  add column punch_lunch   boolean not null default true;

comment on column public.companies.require_blink is 'El kiosco exige parpadear o girar la cabeza antes de ponchar.';
comment on column public.companies.punch_lunch is 'Se poncha el almuerzo. Si es false, el kiosco solo registra entrada y salida.';

-- 'passive' = sin gesto: solo los modelos antifraude
alter table public.punches drop constraint punches_liveness_method_check;
alter table public.punches add constraint punches_liveness_method_check
  check (liveness_method is null or liveness_method in ('blink', 'head_turn', 'passive'));

create or replace function public.kiosk_device(p_device_id uuid)
returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', d.id, 'name', d.name, 'active', d.active, 'token_version', d.token_version,
    'company_id', d.company_id, 'company_name', c.name, 'branch_id', d.branch_id, 'branch_name', b.name,
    'threshold', coalesce(d.similarity_threshold, c.face_match_threshold),
    'min_margin', c.face_min_margin, 'timezone', c.timezone,
    'require_blink', c.require_blink, 'punch_lunch', c.punch_lunch)
  from public.devices d
  join public.companies c on c.id = d.company_id
  join public.branches b on b.id = d.branch_id
  where d.id = p_device_id;
$$;

-- Igual que en 0007, pero sin sugerir "salida a almuerzo" si la empresa no poncha el almuerzo.
-- Quien ya estaba en almuerzo cuando se apagó la opción puede ponchar su regreso.
create or replace function public.suggest_punch_type(p_employee_id uuid, p_at timestamptz, p_tz text)
returns public.punch_type
language plpgsql stable security definer set search_path = '' as $$
declare
  v_last record;
  v_lunch boolean;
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

  select c.punch_lunch into v_lunch
  from public.employees e join public.companies c on c.id = e.company_id
  where e.id = p_employee_id;
  -- Último fue 'in': salida a almuerzo si es mediodía y lleva menos de 6 h; si no, salida
  if v_lunch and v_local_hour between 11 and 14 and p_at - v_last.punched_at < interval '6 hours' then
    return 'lunch_out';
  end if;
  return 'out';
end;
$$;

-- Igual que en 0007, pero no deja cambiar a almuerzo si la empresa no lo poncha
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
  if p_type in ('lunch_out', 'lunch_in')
     and not (select c.punch_lunch from public.companies c where c.id = v_punch.company_id) then
    return jsonb_build_object('ok', false, 'error', 'En esta empresa no se poncha el almuerzo');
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

-- Igual que en 0007, pero devuelve false (no null) cuando no hay ponche anterior. Con null, cambiar
-- el primer ponche a "Salida" fallaba, y una salida sin entrada no quedaba para revisión.
create or replace function public.punch_type_valid(p_employee_id uuid, p_type public.punch_type, p_at timestamptz)
returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare v_last public.punch_type;
begin
  select type into v_last from public.punches
  where employee_id = p_employee_id and not voided
    and punched_at > p_at - interval '16 hours' and punched_at <= p_at
  order by punched_at desc limit 1;
  return coalesce(case p_type
    when 'in' then v_last is null or v_last = 'out'
    when 'lunch_out' then v_last in ('in', 'lunch_in')
    when 'lunch_in' then v_last = 'lunch_out'
    when 'out' then v_last in ('in', 'lunch_in')
  end, false);
end;
$$;
