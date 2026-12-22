-- PonchApp · 0002 · Multiempresa, sucursales, usuarios y membresías

create table public.companies (
  id                    uuid primary key default gen_random_uuid(),
  name                  text not null check (length(trim(name)) between 2 and 120),
  rnc                   text check (rnc is null or rnc ~ '^[0-9-]{9,13}$'),
  slug                  text not null unique check (slug ~ '^[a-z0-9-]{3,60}$'),
  timezone              text not null default 'America/Santo_Domingo',
  currency              text not null default 'DOP',
  logo_path             text,
  pay_frequency         public.pay_frequency not null default 'biweekly',
  period_anchor_date    date not null default date '2027-01-01',
  -- Umbral de similitud coseno para reconocer un rostro (se calibra con datos reales)
  face_match_threshold  real not null default 0.55 check (face_match_threshold between 0.3 and 0.95),
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now()
);
create trigger companies_touch before update on public.companies
  for each row execute function public.touch_updated_at();

create table public.branches (
  id          uuid primary key default gen_random_uuid(),
  company_id  uuid not null references public.companies(id) on delete cascade,
  name        text not null check (length(trim(name)) between 2 and 120),
  address     text,
  phone       text,
  active      boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (company_id, name)
);
create index branches_company_idx on public.branches (company_id);
create trigger branches_touch before update on public.branches
  for each row execute function public.touch_updated_at();

create table public.departments (
  id          uuid primary key default gen_random_uuid(),
  company_id  uuid not null references public.companies(id) on delete cascade,
  name        text not null check (length(trim(name)) between 2 and 80),
  active      boolean not null default true,
  created_at  timestamptz not null default now(),
  unique (company_id, name)
);
create index departments_company_idx on public.departments (company_id);

create table public.positions (
  id          uuid primary key default gen_random_uuid(),
  company_id  uuid not null references public.companies(id) on delete cascade,
  name        text not null check (length(trim(name)) between 2 and 80),
  active      boolean not null default true,
  created_at  timestamptz not null default now(),
  unique (company_id, name)
);
create index positions_company_idx on public.positions (company_id);

-- Perfil de cada usuario de Auth
create table public.profiles (
  id           uuid primary key references auth.users(id) on delete cascade,
  full_name    text not null default '',
  email        text,
  phone        text,
  avatar_path  text,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create trigger profiles_touch before update on public.profiles
  for each row execute function public.touch_updated_at();

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, full_name, email)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'full_name', split_part(new.email, '@', 1)), new.email)
  on conflict (id) do update set email = excluded.email;
  return new;
end;
$$;
create trigger on_auth_user_created after insert or update of email on auth.users
  for each row execute function public.handle_new_user();

-- Membresía = rol de un usuario dentro de una empresa.
--   admin       → branch_id NULL (toda la empresa)
--   supervisor  → una fila por sucursal que supervisa
--   employee    → branch_id NULL (su acceso se limita a sus propios datos)
create table public.memberships (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users(id) on delete cascade,
  company_id  uuid not null references public.companies(id) on delete cascade,
  role        public.app_role not null,
  branch_id   uuid references public.branches(id) on delete cascade,
  active      boolean not null default true,
  created_at  timestamptz not null default now(),
  created_by  uuid references auth.users(id),
  constraint memberships_branch_rule check (
    (role = 'supervisor' and branch_id is not null) or (role <> 'supervisor' and branch_id is null)
  ),
  constraint memberships_unique unique nulls not distinct (user_id, company_id, role, branch_id)
);
create index memberships_user_idx on public.memberships (user_id) where active;
create index memberships_company_idx on public.memberships (company_id);

-- Catálogo global de bancos de República Dominicana
create table public.banks (
  id    smallint generated always as identity primary key,
  name  text not null unique,
  code  text,
  swift text
);

insert into public.banks (name, code, swift) values
  ('Banco Popular Dominicano', 'BPD', 'BPDODOSX'),
  ('Banreservas', 'BRRD', 'BRRDDOSD'),
  ('Banco BHD', 'BHD', 'BCBHDOSD'),
  ('Scotiabank', 'SCOTIA', 'NOSCDOSD'),
  ('Banco Santa Cruz', 'BSC', 'BSCRDOSD'),
  ('Banesco', 'BANESCO', 'BNSCDOSD'),
  ('Banco Promerica', 'PROMERICA', 'PRDMDOSD'),
  ('Banco Caribe', 'CARIBE', 'BCCRDOSD'),
  ('Banco López de Haro', 'BLH', 'LDHDDOSD'),
  ('Banco BDI', 'BDI', 'BDIDDOSD'),
  ('Banco Vimenca', 'VIMENCA', 'VIMEDOSD'),
  ('Banco Lafise', 'LAFISE', 'LAFIDOSD'),
  ('Banco Ademi', 'ADEMI', null),
  ('Banco Activo', 'ACTIVO', null),
  ('Citibank', 'CITI', 'CITIDOSD'),
  ('Asociación Popular de Ahorros y Préstamos', 'APAP', null),
  ('Asociación Cibao de Ahorros y Préstamos', 'ACAP', null),
  ('Asociación La Nacional de Ahorros y Préstamos', 'ALNAP', null);
