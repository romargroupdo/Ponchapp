-- Corrección: face_similarity(null) devolvía 1 (greatest/least ignoran NULL).
-- Cuando solo había un candidato, el "segundo" contaba como idéntico y todo ponche
-- salía "ambiguo". Con STRICT, una distancia nula devuelve NULL (no hay segundo candidato).
create or replace function public.face_similarity(p_l2_distance double precision)
returns real language sql immutable strict set search_path = '' as $$
  select greatest(0, least(1, (0.8 - 0.05 * p_l2_distance) / 0.6))::real;
$$;
