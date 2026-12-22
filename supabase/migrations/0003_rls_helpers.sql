-- PonchApp · 0003 · Funciones auxiliares de RLS y políticas de multiempresa
-- Todas son SECURITY DEFINER + STABLE para evitar recursión en políticas y
-- para que Postgres pueda cachear el resultado dentro de una consulta.

create or replace function public.is_member(p_company uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.memberships m
    where m.user_id = (select auth.uid()) and m.company_id = p_company and m.active
  );
$$;

create or replace function public.is_admin(p_company uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.memberships m
    where m.user_id = (select auth.uid()) and m.company_id = p_company and m.active and m.role = 'admin'
  );
$$;

-- Admin o supervisor (de cualquier sucursal) de la empresa
create or replace function public.is_staff(p_company uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.memberships m
    where m.user_id = (select auth.uid()) and m.company_id = p_company and m.active
      and m.role in ('admin', 'supervisor')
  );
$$;

-- Admin de la empresa, o supervisor de esa sucursal en particular
create or replace function public.can_access_branch(p_company uuid, p_branch uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.memberships m
    where m.user_id = (select auth.uid()) and m.company_id = p_company and m.active
      and (m.role = 'admin' or (m.role = 'supervisor' and m.branch_id = p_branch))
  );
$$;

-- ¿Comparto alguna empresa con este usuario? (para ver perfiles de compañeros)
create or replace function public.shares_company_with(p_user uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.memberships mine
    join public.memberships theirs on theirs.company_id = mine.company_id
    where mine.user_id = (select auth.uid()) and mine.active
      and mine.role in ('admin', 'supervisor')
      and theirs.user_id = p_user
  );
$$;

revoke execute on function public.is_member(uuid), public.is_admin(uuid), public.is_staff(uuid),
  public.can_access_branch(uuid, uuid), public.shares_company_with(uuid) from anon, public;
grant execute on function public.is_member(uuid), public.is_admin(uuid), public.is_staff(uuid),
  public.can_access_branch(uuid, uuid), public.shares_company_with(uuid) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------
alter table public.companies   enable row level security;
alter table public.branches    enable row level security;
alter table public.departments enable row level security;
alter table public.positions   enable row level security;
alter table public.profiles    enable row level security;
alter table public.memberships enable row level security;
alter table public.banks       enable row level security;

-- companies: los miembros leen; solo el admin edita. Se crean con create_company().
create policy companies_select on public.companies for select to authenticated
  using (public.is_member(id));
create policy companies_update on public.companies for update to authenticated
  using (public.is_admin(id)) with check (public.is_admin(id));

-- branches / departments / positions: miembros leen, admin escribe
create policy branches_select on public.branches for select to authenticated using (public.is_member(company_id));
create policy branches_write  on public.branches for all    to authenticated
  using (public.is_admin(company_id)) with check (public.is_admin(company_id));

create policy departments_select on public.departments for select to authenticated using (public.is_member(company_id));
create policy departments_write  on public.departments for all    to authenticated
  using (public.is_admin(company_id)) with check (public.is_admin(company_id));

create policy positions_select on public.positions for select to authenticated using (public.is_member(company_id));
create policy positions_write  on public.positions for all    to authenticated
  using (public.is_admin(company_id)) with check (public.is_admin(company_id));

-- profiles: cada quien el suyo; admin/supervisor ven a sus compañeros
create policy profiles_select on public.profiles for select to authenticated
  using (id = (select auth.uid()) or public.shares_company_with(id));
create policy profiles_update on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- memberships: cada quien ve las suyas; el admin gestiona las de su empresa
create policy memberships_select on public.memberships for select to authenticated
  using (user_id = (select auth.uid()) or public.is_admin(company_id));
create policy memberships_insert on public.memberships for insert to authenticated
  with check (public.is_admin(company_id));
create policy memberships_update on public.memberships for update to authenticated
  using (public.is_admin(company_id)) with check (public.is_admin(company_id));
create policy memberships_delete on public.memberships for delete to authenticated
  using (public.is_admin(company_id) and user_id <> (select auth.uid()));

-- banks: catálogo de solo lectura
create policy banks_select on public.banks for select to authenticated using (true);

-- Un admin no puede quitarse a sí mismo el rol si es el último admin activo
create or replace function public.guard_last_admin()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if old.role = 'admin' and old.active
     and (tg_op = 'DELETE' or new.role <> 'admin' or not new.active) then
    if not exists (
      select 1 from public.memberships
      where company_id = old.company_id and role = 'admin' and active and id <> old.id
    ) then
      raise exception 'La empresa debe tener al menos un administrador activo';
    end if;
  end if;
  return coalesce(new, old);
end;
$$;
create trigger memberships_guard_last_admin before update or delete on public.memberships
  for each row execute function public.guard_last_admin();

-- Quitar acentos sin depender de la extensión unaccent
create or replace function public.unaccent_safe(p text)
returns text language sql immutable set search_path = '' as $$
  select translate(p, 'áéíóúüñÁÉÍÓÚÜÑ', 'aeiouunAEIOUUN');
$$;

-- ---------------------------------------------------------------------------
-- Crear empresa (onboarding): el usuario que la crea queda como admin.
-- ---------------------------------------------------------------------------
create or replace function public.create_company(p_name text, p_rnc text default null, p_branch_name text default 'Principal')
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_uid  uuid := (select auth.uid());
  v_id   uuid;
  v_slug text;
begin
  if v_uid is null then
    raise exception 'Debes iniciar sesión' using errcode = '42501';
  end if;

  v_slug := trim(both '-' from regexp_replace(lower(public.unaccent_safe(p_name)), '[^a-z0-9]+', '-', 'g'));
  v_slug := left(coalesce(nullif(v_slug, ''), 'empresa'), 50) || '-' || substr(md5(random()::text), 1, 6);

  insert into public.companies (name, rnc, slug)
  values (trim(p_name), nullif(trim(p_rnc), ''), v_slug)
  returning id into v_id;

  insert into public.memberships (user_id, company_id, role, created_by)
  values (v_uid, v_id, 'admin', v_uid);

  insert into public.branches (company_id, name) values (v_id, coalesce(nullif(trim(p_branch_name), ''), 'Principal'));

  insert into public.departments (company_id, name)
  values (v_id, 'Administración'), (v_id, 'Producción'), (v_id, 'Ventas');

  return v_id;
end;
$$;

revoke execute on function public.create_company(text, text, text) from anon, public;
grant execute on function public.create_company(text, text, text) to authenticated;

-- Buscar un usuario de Auth por correo. Solo para el servidor (service role),
-- usado al invitar usuarios a una empresa.
create or replace function public.user_id_by_email(p_email text)
returns uuid language sql stable security definer set search_path = '' as $$
  select id from auth.users where lower(email) = lower(trim(p_email)) limit 1;
$$;
revoke execute on function public.user_id_by_email(text) from anon, authenticated, public;
grant execute on function public.user_id_by_email(text) to service_role;
