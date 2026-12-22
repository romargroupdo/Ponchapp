-- PonchApp · 0005 · Auditoría
-- Registro de solo inserción. Se llena con triggers; el motivo se pasa desde las
-- RPC con set_config('app.audit_reason', ..., true) y el tipo de actor con
-- set_config('app.actor_kind', 'kiosk', true).

create table public.audit_log (
  id              bigint generated always as identity primary key,
  company_id      uuid references public.companies(id) on delete cascade,
  table_name      text not null,
  record_id       text not null,
  action          text not null check (action in ('insert', 'update', 'delete')),
  old_data        jsonb,
  new_data        jsonb,
  changed_fields  text[],
  reason          text,
  actor_id        uuid,
  actor_kind      text not null default 'user' check (actor_kind in ('user', 'kiosk', 'system')),
  created_at      timestamptz not null default now()
);
create index audit_log_lookup_idx on public.audit_log (company_id, table_name, record_id, created_at desc);
create index audit_log_company_time_idx on public.audit_log (company_id, created_at desc);

alter table public.audit_log enable row level security;
create policy audit_log_select on public.audit_log for select to authenticated
  using (company_id is not null and public.is_admin(company_id));
revoke insert, update, delete, truncate on public.audit_log from anon, authenticated;

-- Trigger genérico. TG_ARGV = columnas sensibles: se registra QUE cambiaron, pero no su valor.
create or replace function public.audit_row()
returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_old      jsonb;
  v_new      jsonb;
  v_changed  text[];
  v_company  uuid;
  v_record   text;
  v_hidden   text[] := coalesce(tg_argv::text[], '{}');
  v_kind     text;
begin
  if tg_op in ('UPDATE', 'DELETE') then v_old := to_jsonb(old); end if;
  if tg_op in ('INSERT', 'UPDATE') then v_new := to_jsonb(new); end if;

  if tg_op = 'UPDATE' then
    select array_agg(n.key order by n.key) into v_changed
    from jsonb_each(v_new) n
    where n.key not in ('updated_at') and n.value is distinct from v_old -> n.key;
    if v_changed is null then
      return new;  -- nada relevante cambió
    end if;
  end if;

  v_company := case when tg_table_name = 'companies'
                    then coalesce(v_new, v_old) ->> 'id'
                    else coalesce(v_new, v_old) ->> 'company_id' end;
  v_record := coalesce(coalesce(v_new, v_old) ->> 'id', coalesce(v_new, v_old) ->> 'employee_id');

  v_kind := coalesce(nullif(current_setting('app.actor_kind', true), ''),
                     case when (select auth.uid()) is null then 'system' else 'user' end);

  insert into public.audit_log (company_id, table_name, record_id, action, old_data, new_data, changed_fields, reason, actor_id, actor_kind)
  values (
    v_company, tg_table_name, v_record, lower(tg_op),
    v_old - v_hidden, v_new - v_hidden, v_changed,
    nullif(current_setting('app.audit_reason', true), ''),
    (select auth.uid()), v_kind
  );
  return coalesce(new, old);
end;
$$;

create trigger audit_companies after update on public.companies
  for each row execute function public.audit_row();
create trigger audit_memberships after insert or update or delete on public.memberships
  for each row execute function public.audit_row();
create trigger audit_employees after insert or update or delete on public.employees
  for each row execute function public.audit_row();
create trigger audit_employee_compensation after insert or update or delete on public.employee_compensation
  for each row execute function public.audit_row('bank_account_enc');
create trigger audit_employee_credentials after insert or update or delete on public.employee_credentials
  for each row execute function public.audit_row('kiosk_pin_hash');
create trigger audit_face_embeddings after insert or delete on public.face_embeddings
  for each row execute function public.audit_row('embedding');
create trigger audit_biometric_consents after insert or update on public.biometric_consents
  for each row execute function public.audit_row();
