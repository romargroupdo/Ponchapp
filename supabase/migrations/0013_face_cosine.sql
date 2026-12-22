-- Reconocimiento facial más preciso: comparar la DIRECCIÓN de los vectores, no su distancia.
-- Un rostro borroso u oscuro da un vector "corto" que quedaba cerca del de cualquier persona.
-- Con vectores de largo 1 eso ya no influye (distancia L2 entre unitarios = coseno).
-- Medido con 36 personas distintas y umbral 0.55: confusiones de 6 a 1 en 775 comparaciones.
-- No hay que volver a registrar a nadie: los vectores guardados se normalizan aquí.

update public.face_embeddings set embedding = extensions.l2_normalize(embedding);

-- La escala conserva el sentido del umbral (0.55 ≈ coseno 0.69; 1.00 ≈ coseno 0.94 o más)
create or replace function public.face_similarity(p_l2_distance double precision)
returns real language sql immutable strict set search_path = '' as $$
  select greatest(0, least(1, (0.8 - 0.6 * p_l2_distance) / 0.6))::real;
$$;

-- Igual que antes, pero normaliza el vector recibido
create or replace function public.kiosk_identify(p_company_id uuid, p_embedding text)
returns table (employee_id uuid, similarity real, second_similarity real)
language plpgsql security definer set search_path = '' as $$
declare v extensions.vector(1024) := extensions.l2_normalize(p_embedding::extensions.vector(1024));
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

-- Igual que antes, pero normaliza las muestras al comparar y al guardar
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
  select f.employee_id, max(public.face_similarity(f.embedding operator(extensions.<->) extensions.l2_normalize((s ->> 'embedding')::extensions.vector))) as sim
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
         extensions.l2_normalize((s ->> 'embedding')::extensions.vector),
         coalesce(s ->> 'pose', 'front'),
         nullif(s ->> 'quality', '')::real,
         p_model_version,
         (select auth.uid())
  from jsonb_array_elements(p_samples) s;

  return jsonb_build_object('ok', true, 'samples', v_count);
end;
$$;
