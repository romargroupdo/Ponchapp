-- =============================================================================
-- PonchApp · Fase 6 · Tiempo real
-- El dashboard "Hoy" se suscribe a los cambios de ponches y asistencia.
-- Supabase Realtime respeta RLS: cada usuario solo recibe las filas que puede leer
-- (el supervisor, solo su sucursal; el empleado, solo lo suyo).
-- =============================================================================

do $$
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    create publication supabase_realtime;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'punches'
  ) then
    alter publication supabase_realtime add table public.punches;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'attendance_days'
  ) then
    alter publication supabase_realtime add table public.attendance_days;
  end if;
end $$;
