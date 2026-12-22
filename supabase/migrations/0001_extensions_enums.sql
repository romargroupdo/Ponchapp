-- PonchApp · 0001 · Extensiones y tipos enumerados
-- Todos los enums del sistema se definen aquí para que las fases posteriores
-- no tengan que alterar tipos existentes.

create extension if not exists vector with schema extensions;      -- pgvector (embeddings faciales)
create extension if not exists pgcrypto with schema extensions;    -- gen_random_uuid(), crypt() para PINs
create extension if not exists btree_gist with schema extensions;  -- exclusión de rangos (asignación de turnos)

create type public.app_role        as enum ('admin', 'supervisor', 'employee');
create type public.pay_type        as enum ('hourly', 'piece', 'mixed');
create type public.employee_status as enum ('active', 'inactive');
create type public.bank_account_type as enum ('savings', 'checking');
create type public.punch_type      as enum ('in', 'lunch_out', 'lunch_in', 'out');
create type public.punch_source    as enum ('face', 'manual_pin', 'supervisor', 'offline_sync');
create type public.day_status      as enum ('present', 'late', 'absent', 'excused', 'holiday', 'rest', 'incomplete');
create type public.leave_type      as enum ('vacation', 'medical', 'permission', 'maternity', 'other');
create type public.pay_frequency   as enum ('weekly', 'biweekly', 'monthly');
create type public.payroll_status  as enum ('draft', 'review', 'approved', 'paid', 'voided');
create type public.payment_method  as enum ('transfer', 'cash', 'check');
create type public.loan_kind       as enum ('loan', 'advance');
create type public.loan_status     as enum ('active', 'paid', 'cancelled');
create type public.bonus_type      as enum ('fixed', 'percent');
create type public.line_kind       as enum ('income', 'deduction');

-- Utilidad: mantener updated_at
create or replace function public.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
