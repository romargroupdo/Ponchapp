# PonchApp — Plan técnico (pendiente de aprobación)

> Estado: **APROBADO** (2026-12-20) · Fases 1 a 5 implementadas
> Ver "Cambios respecto al plan original" al final.

---

## 0. Decisiones de arquitectura clave

| Tema | Decisión | Motivo |
|---|---|---|
| Framework | Next.js 15 (App Router) + TypeScript estricto + Tailwind + shadcn/ui | Pedido |
| Backend | Supabase (Postgres 15, Auth, Storage, RLS, Realtime, `pgvector`) | Pedido |
| Reconocimiento facial | **@vladmandic/human** (no face-api.js) | face-api.js está sin mantenimiento desde 2020; Human está activo, trae detector + descriptor (vector de 1024 dims) + antispoof + liveness + detección de parpadeo y ángulos de cabeza |
| Comparación facial | El navegador calcula el vector; **el servidor** hace la búsqueda con pgvector (similitud coseno) y decide. Los vectores guardados **nunca** viajan al cliente | Requisito de seguridad |
| Dinero | `numeric(14,2)` en BD; el motor de cálculo trabaja en **centavos enteros** | Evita errores de redondeo con decimales |
| Zona horaria | Todo `timestamptz` en UTC; la "fecha laboral" se calcula en `America/Santo_Domingo` (UTC−4, sin horario de verano) | Pedido |
| Cifrado de cuentas bancarias | AES-256-GCM en el servidor (Node `crypto`) con llave en variable de entorno `BANK_ENCRYPTION_KEY` (con versión de llave). En BD: texto cifrado + últimos 4 dígitos | `pgsodium` está obsoleto en Supabase; así la llave nunca está en la BD |
| Kiosco | Sin usuario de Supabase. El dispositivo se vincula con código de empresa + PIN → el servidor emite un token firmado (JWT `jose`) en cookie `httpOnly`. Las rutas `/api/kiosk/*` validan el token y usan la service role | Kiosco sin login de persona |
| Motor de cálculo | Funciones **puras** en TypeScript (`lib/engine/*`), sin acceso a BD, 100 % testeadas con Vitest | Testeable y reproducible |
| Reglas laborales | Tabla `labor_rules` por empresa (clave/valor con validación Zod). La nómina guarda una **copia (snapshot)** de las reglas usadas | Editables y auditables |
| PWA | `@serwist/next` (sucesor de `next-pwa`) | `next-pwa` sin mantenimiento |
| Offline | Cola en IndexedDB (`idb`) + sincronización idempotente (`client_uuid` único) | Pedido |
| PDF | `@react-pdf/renderer` generado en el servidor (route handler) | Pedido |
| Excel | `exceljs` | Exportes .xlsx con formato |
| Tests | Vitest (motor), Playwright opcional para flujos críticos | Pedido |

---

## 1. Esquema de base de datos

### 1.1 Extensiones y tipos (enums)

```sql
create extension if not exists vector;      -- pgvector
create extension if not exists pgcrypto;    -- gen_random_uuid, crypt() para PINs
create extension if not exists btree_gist;  -- rangos sin solapamiento (asignación de turnos)

create type app_role        as enum ('admin','supervisor','employee');
create type pay_type        as enum ('hourly','piece','mixed');
create type employee_status as enum ('active','inactive');
create type punch_type      as enum ('in','lunch_out','lunch_in','out');
create type punch_source    as enum ('face','manual_pin','supervisor','offline_sync');
create type day_status      as enum ('present','late','absent','excused','holiday','rest','incomplete');
create type leave_type      as enum ('vacation','medical','permission','maternity','other');
create type pay_frequency   as enum ('weekly','biweekly','monthly');
create type payroll_status  as enum ('draft','review','approved','paid','voided');
create type payment_method  as enum ('transfer','cash','check');
create type loan_kind       as enum ('loan','advance');
create type loan_status     as enum ('active','paid','cancelled');
create type bonus_type      as enum ('fixed','percent');
create type line_kind       as enum ('income','deduction');
```

### 1.2 Multiempresa, sucursales y usuarios

| Tabla | Columnas principales | Notas |
|---|---|---|
| `companies` | id, name, rnc, slug (único), timezone (def. `America/Santo_Domingo`), currency (def. `DOP`), logo_path, pay_frequency, period_anchor_date, created_at | Un registro por negocio |
| `branches` | id, company_id → companies, name, address, phone, active | Sucursales |
| `departments` | id, company_id, name, active | |
| `positions` | id, company_id, name, active | Puestos |
| `profiles` | id = auth.users.id, full_name, phone, avatar_path | Se crea por trigger al registrarse |
| `memberships` | id, user_id → auth.users, company_id, role `app_role`, branch_id (nullable), active | Admin: branch_id NULL (toda la empresa). Supervisor: una fila por sucursal. Empleado: rol `employee`. `unique(user_id, company_id, role, branch_id)` |

### 1.3 Empleados y biometría

| Tabla | Columnas principales | Notas |
|---|---|---|
| `employees` | id, company_id, branch_id, department_id, position_id, user_id (nullable, para el portal), code, first_name, last_name, cedula, phone, email, photo_path, hire_date, termination_date, pay_type, hourly_rate numeric(12,2), bank_id, bank_account_type, **bank_account_enc** text, **bank_account_last4**, bank_key_version, **kiosk_pin_hash** (bcrypt vía pgcrypto), status, created_at, updated_at | `unique(company_id, cedula)`, `unique(company_id, code)`. Trigger: un supervisor no puede cambiar `hourly_rate` ni datos bancarios (solo admin) |
| `banks` | id, name, code, swift | Catálogo global (Popular, BHD, Banreservas, Scotiabank, etc.) |
| `biometric_consents` | id, employee_id, company_id, consent_version, consent_text_sha256, accepted_at, recorded_by, device_info, revoked_at, revoked_by | Se guarda el hash del texto aceptado y la versión |
| `face_embeddings` | id, employee_id, company_id, **embedding vector(1024)**, pose (`front`,`left`,`right`,`up`,`down`), quality_score, model_version, created_at | **Sin políticas para usuarios** → solo service role / funciones `security definer`. Índice HNSW coseno. Sin fotos |
| `consent_texts` | id, version, body, active, created_at | Texto de consentimiento versionado (editable por admin) |

**Borrado biométrico:** función `delete_biometrics(employee_id)` → borra `face_embeddings`, marca `revoked_at` en el consentimiento y deja registro en `audit_log`.

### 1.4 Kiosco y ponches

| Tabla | Columnas principales | Notas |
|---|---|---|
| `devices` | id, company_id, branch_id, name, pin_hash, token_version, similarity_threshold (nullable → usa el de la empresa), last_seen_at, clock_offset_ms, active, created_by | Cambiar `token_version` revoca el kiosco al instante |
| `punches` | id, company_id, branch_id, employee_id, device_id, type `punch_type`, **punched_at** timestamptz (`default now()` del servidor), source `punch_source`, similarity real, liveness_method (`blink`/`head_turn`), liveness_score, evidence_path, needs_review bool, review_note, reviewed_by, reviewed_at, **client_uuid** uuid unique, client_captured_at, voided bool, void_reason, created_at | El cliente **no** puede enviar `punched_at` (solo en sincronización offline, ver §5) |

**Funciones (RPC) clave**
- `kiosk_identify(company_id, branch_id, embedding, threshold)` → `security definer`, ejecutable **solo por service_role**. Devuelve el mejor candidato (`employee_id`, similitud, y la diferencia con el segundo candidato para detectar ambigüedad). Nunca devuelve vectores.
- `register_punch(...)` → valida empleado activo, sugiere/valida el tipo según el último ponche del día, **rechaza duplicados** (mismo empleado dentro de `duplicate_window_min`, por defecto 2 min) y fija la hora del servidor.
- `correct_punch(punch_id, new_time, new_type, reason)` → motivo **obligatorio**; guarda valor anterior/nuevo en `audit_log`.

### 1.5 Horarios, feriados y asistencia

| Tabla | Columnas principales | Notas |
|---|---|---|
| `shifts` | id, company_id, name, start_time, end_time, days_of_week int[] (0=dom), late_tolerance_min, early_leave_tolerance_min, lunch_minutes, lunch_paid bool, active | Si `end_time < start_time` el turno cruza la medianoche |
| `employee_shifts` | id, employee_id, shift_id, valid_from, valid_to | Restricción `exclude using gist` para que no se solapen |
| `holidays` | id, company_id (NULL = nacional), date, name, surcharge_pct (nullable → regla general), moved_from date | Precargados 2026–2027, marcados para verificar (Ley 139-97 de traslado) |
| `leaves` | id, employee_id, type `leave_type`, start_date, end_date, paid bool, note, approved_by | Generan el estado **excusado** (azul) |
| `labor_rules` | id, company_id, key, value jsonb, description, legal_reference, **verified** bool def. false, updated_by, updated_at | Ver valores por defecto en §2 |
| `attendance_days` | id, company_id, employee_id, work_date, shift_id, first_in, last_out, worked_min, regular_min, ot_tier1_min, ot_tier2_min, night_min, holiday_min, rest_day_min, late_min, early_leave_min, lunch_min, status `day_status`, computed_at, locked bool | Resultado del motor. `unique(employee_id, work_date)`. Un turno nocturno se asigna a la fecha en que **inicia**. `locked` = incluido en una nómina aprobada |

### 1.6 Productividad

| Tabla | Columnas principales | Notas |
|---|---|---|
| `production_items` | id, company_id, code, name, unit, rate_per_unit numeric(12,4), active | Ej.: "Caja empacada" = RD$5 |
| `production_entries` | id, company_id, branch_id, employee_id, item_id, work_date, quantity numeric(12,2), rate_snapshot, amount (columna generada), source (`manual`/`csv`), import_id, created_by | La tarifa se congela al registrar |
| `production_goals` | id, company_id, item_id, employee_id (nullable), department_id (nullable), daily_target_qty, bonus_type, bonus_value, valid_from, valid_to | Meta por empleado, por departamento o general |
| `production_imports` | id, company_id, file_name, total_rows, ok_rows, errors jsonb, created_by, created_at | Bitácora de importaciones CSV |

### 1.7 Nómina

| Tabla | Columnas principales | Notas |
|---|---|---|
| `payroll_runs` | id, company_id, branch_id (nullable = todas), period_start, period_end, frequency, status `payroll_status`, totals jsonb, **rules_snapshot** jsonb, created_by, reviewed_by, approved_by, approved_at, voided_by, voided_reason, replaces_run_id | Flujo Borrador → Revisión → Aprobada → Pagada; Anulada |
| `payroll_items` | id, run_id, employee_id, hourly_rate_snapshot, regular_hours, ot1_hours, ot2_hours, night_hours, holiday_hours, gross, tss_sfs, tss_afp, isr, total_deductions, net | `unique(run_id, employee_id)` |
| `payroll_item_lines` | id, item_id, kind `line_kind`, code, description, quantity, rate, amount, sort | Detalle del volante (cada ingreso/deducción) |
| `pay_concepts` | id, company_id, code, name, kind, affects_tss bool, affects_isr bool, calc (`fixed`/`percent`), default_value | Otros ingresos/descuentos configurables |
| `employee_concepts` | id, employee_id, concept_id, amount, valid_from, valid_to | Ingresos/descuentos recurrentes por empleado |
| `loans` | id, company_id, employee_id, kind `loan_kind`, principal, installments, installment_amount, balance, start_date, status, note, created_by | Préstamos y **avances** (avance = 1 cuota por defecto) |
| `loan_payments` | id, loan_id, payroll_item_id, amount, created_at | Se revierte si la nómina se anula |
| `payroll_payments` | id, run_id, payroll_item_id (nullable = todo el lote), method, reference, paid_at, recorded_by | La app **solo registra**; no mueve dinero |
| `bank_export_formats` | id, company_id, bank_id, name, delimiter, has_header, columns jsonb (orden, campo, formato, ancho), date_format, encoding | CSV de pago masivo configurable |

**Bloqueo de nómina:** trigger que impide `UPDATE/DELETE` en `payroll_items` / `payroll_item_lines` cuando la nómina está `approved` o `paid`, y una función `transition_payroll(run_id, to_status, reason)` que solo permite las transiciones válidas:

```
draft ⇄ review → approved → paid
draft/review/approved/paid → voided  (con motivo; desbloquea asistencia y revierte cuotas de préstamos)
```

### 1.8 Auditoría

`audit_log`: id, company_id, table_name, record_id, action (`insert`/`update`/`delete`), old_data jsonb, new_data jsonb, changed_fields text[], reason, actor_id, actor_kind (`user`/`kiosk`/`system`), created_at.

Se llena con **triggers** en: `punches`, `employees` (tarifas, banco, estado), `labor_rules`, `pay_concepts`, `payroll_runs`, `payroll_items`, `loans`, `face_embeddings` (solo alta/baja, sin el vector). El motivo se pasa con `set_config('app.audit_reason', ...)` dentro de las RPC. Solo inserción (sin update/delete para nadie).

### 1.9 Índices principales

```sql
create index on face_embeddings using hnsw (embedding vector_cosine_ops);
create index on face_embeddings (company_id);
create index on punches (employee_id, punched_at desc);
create index on punches (company_id, branch_id, punched_at desc);
create index on punches (needs_review) where needs_review;
create unique index on punches (client_uuid);
create unique index on attendance_days (employee_id, work_date);
create index on attendance_days (company_id, work_date);
create index on production_entries (employee_id, work_date);
create index on production_entries (company_id, work_date);
create unique index on payroll_items (run_id, employee_id);
create index on memberships (user_id) where active;
create index on employees (company_id, branch_id) where status = 'active';
create index on audit_log (company_id, table_name, record_id, created_at desc);
```

### 1.10 Políticas RLS

Funciones auxiliares (`security definer`, `stable`, `search_path` fijo):

- `is_member(company_id)` · `is_admin(company_id)`
- `can_access_branch(company_id, branch_id)` → admin de la empresa **o** supervisor de esa sucursal
- `my_employee_ids()` → empleados cuyo `user_id = auth.uid()`

| Tabla | Admin | Supervisor | Empleado | Kiosco |
|---|---|---|---|---|
| companies, branches, departments, positions | CRUD | Leer | Leer (la suya) | — |
| memberships | CRUD | Leer su sucursal | Leer la propia | — |
| employees | CRUD | CRUD en su sucursal (sin tarifa ni banco) | Leer el propio (sin PIN ni banco) | Vía service role |
| face_embeddings | Solo vía RPC | Solo vía RPC (enrolar/borrar en su sucursal) | ✗ | Solo `kiosk_identify` (service role) |
| biometric_consents | Leer/crear | Leer/crear en su sucursal | Leer el propio | — |
| devices | CRUD | Leer su sucursal | ✗ | — |
| punches | Leer todo, corregir vía RPC | Leer su sucursal, corregir vía RPC | Leer los propios | Insertar vía API |
| shifts, holidays, labor_rules | CRUD | Leer | Leer | — |
| leaves | CRUD | CRUD en su sucursal | Leer las propias | — |
| attendance_days | Leer/recalcular | Leer su sucursal | Leer las propias | — |
| production_* | CRUD | CRUD en su sucursal | Leer lo propio | — |
| payroll_runs / items / lines | CRUD (según estado) | ✗ (por defecto) | Leer lo propio si `approved`/`paid` | — |
| loans | CRUD | ✗ | Leer los propios | — |
| bank_export_formats, pay_concepts | CRUD | ✗ | ✗ | — |
| audit_log | Leer | Leer de su sucursal (ponches) | ✗ | — |

**Storage (todos privados)**, ruta con prefijo `{company_id}/...` y políticas según la primera carpeta:
- `employee-photos/{company_id}/{employee_id}.webp`
- `punch-evidence/{company_id}/{yyyy}/{mm}/{punch_id}.webp` (miniatura ~160 px)
- `imports/{company_id}/...` (CSV de producción)
- Los volantes PDF se generan **al vuelo** (no se almacenan); se pueden compartir con un enlace firmado de corta duración.

**Realtime:** publicación de `punches` y `attendance_days`; el dashboard se suscribe filtrando por `company_id` (Realtime respeta RLS).

---

## 2. Valores por defecto de reglas laborales (⚠️ TODOS marcados `verified = false` para que los revises)

| Clave | Valor por defecto | Referencia |
|---|---|---|
| `weekly_max_hours` | 44 | Código de Trabajo, art. 147 |
| `daily_max_hours` | 8 | art. 147 |
| `overtime_basis` | `weekly` (opción `daily_and_weekly`) | art. 203 |
| `overtime_tiers` | `[{hasta: 68 h/sem, recargo: 35 %}, {más de 68 h: 100 %}]` | art. 203 |
| `night_window` | 21:00–07:00 | art. 149 |
| `night_surcharge_pct` | 15 % | art. 204 |
| `holiday_surcharge_pct` | 100 % | art. 211 |
| `rest_day_surcharge_pct` | 100 % | arts. 163–164 |
| `duplicate_window_min` | 2 | Regla de la app |
| `similarity_threshold` | 0.55 (ajustable por dispositivo) | Regla de la app; se calibra con datos reales |
| `hourly_divisor` | 23.83 días × 8 h | Para convertir salario mensual a hora (si se usa) |
| `tss_sfs_employee_pct` | 3.04 % | Ley 87-01 |
| `tss_afp_employee_pct` | 2.87 % | Ley 87-01 |
| `tss_sfs_cap` / `tss_afp_cap` | 10 / 20 salarios mínimos cotizables (monto editable) | TSS |
| `isr_annual_scale` | Exento hasta RD$416,220.00 · 15 % del excedente hasta RD$624,329.00 · RD$31,216 + 20 % hasta RD$867,123.00 · RD$79,776 + 25 % del excedente | DGII (escala vigente; verificar ajuste por inflación) |

El ISR se calcula anualizando el salario del período menos TSS, aplicando la escala y prorrateando al período.

---

## 3. Motor de cálculo (`lib/engine`)

```
engine/
  time.ts          // fechas en America/Santo_Domingo, partir intervalos por medianoche y ventana nocturna
  pairing.ts       // empareja ponches (entrada/almuerzo/salida) → intervalos trabajados; detecta incompletos
  attendance.ts    // por día: trabajado, normal, nocturno, feriado, tardanza, salida temprana, ausencia, excusa
  overtime.ts      // pase semanal: reparte minutos en tramos (≤44 normal, 44–68 = 35 %, >68 = 100 %)
  production.ts    // monto por producción + bono de meta (fijo o %)
  deductions.ts    // TSS con topes, ISR anualizado, cuotas de préstamos/avances, otros
  payroll.ts       // ensambla el volante: líneas de ingreso/deducción, bruto, neto (centavos enteros)
  rules.ts         // esquema Zod de labor_rules + valores por defecto
```

**Casos de prueba (Vitest)** — mínimo:
1. Semana de 48 h → 44 normales + 4 al 35 %.
2. Semana de 72 h → 44 + 24 al 35 % + 4 al 100 %.
3. Trabajo en feriado → recargo de feriado (y sin contar como ausencia si no trabaja).
4. Turno 22:00–06:00 que cruza la medianoche → se asigna al día de inicio; 8 h nocturnas con 15 %.
5. Turno que cruza medianoche **y** un feriado al día siguiente.
6. Ausencia sin excusa vs. ausencia con licencia pagada (excusado).
7. Tardanza dentro y fuera de la tolerancia; salida temprana.
8. Ponches incompletos (entrada sin salida) → estado `incomplete`, requiere revisión.
9. Avance de RD$3,000 → se descuenta completo en la siguiente nómina; préstamo en 3 cuotas.
10. Deducción mayor que el neto → se limita y el saldo pasa a la siguiente nómina (con aviso).
11. TSS con tope; ISR en cada tramo de la escala.
12. Empleado mixto: horas + producción + bono por meta.

---

## 4. Reconocimiento facial y detección de vida

**Enrolamiento** (panel, cámara del supervisor o del kiosco):
1. Mostrar el texto de consentimiento → aceptar → se guarda `biometric_consents`.
2. Guía paso a paso: "Mira al frente" → "Gira un poco a la izquierda" → "A la derecha" → "Levanta un poco la barbilla" → "Baja un poco" (3 a 5 muestras).
3. Validación por muestra: exactamente 1 rostro, tamaño mínimo, rostro centrado, brillo adecuado, nitidez, ángulo correcto para el paso, `antispoof` bueno.
4. Se envían **solo los vectores** al servidor (`/api/employees/[id]/enroll`), que verifica permisos y llama la RPC. Las imágenes se descartan en el navegador.
5. Chequeo de duplicado: si el rostro ya coincide con **otro** empleado de la empresa, se avisa.

**Kiosco:**
1. Cámara activa → detecta rostro de calidad → **reto de vida aleatorio**: parpadear o girar la cabeza (izq./der.). Además se usan los modelos `antispoof` y `liveness` de Human.
2. Al pasar el reto, se envía al servidor: vector, miniatura de evidencia, método y puntaje de vida, `client_uuid`.
3. El servidor busca con pgvector, aplica el umbral y la **margen contra el segundo candidato**; si es ambiguo, no ponchea.
4. Confirmación grande: foto, nombre, tipo de ponche, hora y sonido. El tipo sugerido se puede cambiar con un toque durante 3 s.
5. Si no lo reconoce: botón "Ponchar con cédula + PIN" → se marca `manual_pin` + `needs_review`.

**Límite honesto:** como el vector lo calcula el navegador, un kiosco manipulado podría enviar un vector falso. Mitigaciones: token de dispositivo firmado y revocable, reto de vida, miniatura de evidencia en cada ponche, revisión de ponches con similitud baja, y alertas de patrones raros. (Ver decisión pendiente **D2**.)

---

## 5. Modo offline

- Los modelos de Human y la app del kiosco quedan en caché (Service Worker).
- Sin conexión **no se puede identificar en el servidor**, así que el kiosco guarda en IndexedDB: vector, miniatura, hora del dispositivo corregida con el `clock_offset_ms` medido en la última conexión, y `client_uuid`.
- Al volver la conexión, `/api/kiosk/sync` procesa la cola: identifica en el servidor, usa la hora capturada (fuente `offline_sync`) y marca `needs_review` si la desviación del reloj es grande o la similitud es baja. `client_uuid` garantiza que no se duplique.
- En pantalla se indica claramente "Sin conexión — ponche guardado, se confirmará al reconectar" (sin mostrar nombre, porque aún no se identificó).

---

## 6. Estructura de carpetas

```
PonchApp/
├─ app/
│  ├─ (auth)/
│  │  ├─ login/page.tsx
│  │  └─ recuperar/page.tsx
│  ├─ (panel)/                      # Admin y supervisor (layout con menú lateral y selector de empresa)
│  │  ├─ layout.tsx
│  │  ├─ page.tsx                   # Dashboard "Hoy" (tiempo real)
│  │  ├─ empleados/
│  │  │  ├─ page.tsx  nuevo/page.tsx
│  │  │  └─ [id]/page.tsx  [id]/enrolar/page.tsx
│  │  ├─ ponches/                   # Lista, revisión y corrección
│  │  ├─ asistencia/                # Resultado diario del motor
│  │  ├─ horarios/                  # Turnos y asignaciones
│  │  ├─ ausencias/                 # Licencias / excusas
│  │  ├─ produccion/                # Catálogo, registro, importar CSV, metas, tablero
│  │  ├─ nomina/  nomina/[id]/
│  │  ├─ prestamos/
│  │  ├─ reportes/
│  │  └─ configuracion/             # Empresa, sucursales, deptos, usuarios, reglas, feriados,
│  │                                #   deducciones/ISR, formato banco, dispositivos, consentimiento
│  ├─ portal/                       # Empleado (solo lectura): ponches, horas, producción, volantes
│  ├─ kiosco/
│  │  ├─ page.tsx                   # Pantalla de ponche
│  │  └─ vincular/page.tsx          # Vincular dispositivo con PIN
│  ├─ api/
│  │  ├─ kiosk/{pair,identify,punch,manual,sync,heartbeat}/route.ts
│  │  ├─ employees/[id]/enroll/route.ts
│  │  ├─ payroll/[id]/payslip/[employeeId]/route.ts   # PDF
│  │  ├─ payroll/[id]/export/{xlsx,bank}/route.ts
│  │  └─ reports/[kind]/route.ts                      # Excel / PDF
│  ├─ manifest.ts  sw.ts  layout.tsx  globals.css
├─ components/
│  ├─ ui/                           # shadcn/ui
│  ├─ brand/                        # Logo, PillTitle ("Ponchar" + píldora), BadgeLabel, StatusDot
│  ├─ face/                         # CameraView, FaceGuideOverlay, EnrollWizard, LivenessChallenge
│  ├─ kiosk/                        # PunchConfirmation, ManualPunchDialog, OfflineBanner
│  ├─ data-table/                   # Tabla reutilizable (filtros, orden, exportar)
│  └─ charts/
├─ lib/
│  ├─ supabase/{client,server,admin,middleware}.ts
│  ├─ engine/                       # Motor puro (ver §3)
│  ├─ face/{human-config,quality,liveness,embed}.ts
│  ├─ kiosk/{session,offline-queue}.ts
│  ├─ crypto/bank-account.ts
│  ├─ pdf/Payslip.tsx
│  ├─ export/{xlsx,bank-csv}.ts
│  ├─ auth/{roles,guards}.ts
│  ├─ validators/                   # Esquemas Zod
│  └─ format.ts                     # RD$, fechas, cédula (000-0000000-0)
├─ public/
│  ├─ models/                       # Modelos de Human (servidos localmente para offline)
│  ├─ icons/                        # Íconos PWA (marco de escaneo con check)
│  └─ sounds/punch-ok.mp3, punch-error.mp3
├─ supabase/
│  ├─ config.toml
│  ├─ migrations/
│  │  ├─ 0001_extensions_enums.sql
│  │  ├─ 0002_tenancy_users.sql
│  │  ├─ 0003_rls_helpers.sql
│  │  ├─ 0004_employees_biometrics.sql
│  │  ├─ 0005_audit.sql
│  │  ├─ 0006_devices_punches.sql
│  │  ├─ 0007_schedules_attendance.sql
│  │  ├─ 0008_production.sql
│  │  ├─ 0009_payroll.sql
│  │  ├─ 0010_storage.sql
│  │  └─ 0011_realtime.sql
│  └─ seed.sql                      # 2 empresas, 3 sucursales, 10 empleados ficticios, turnos, feriados, producción
├─ tests/engine/*.test.ts
├─ docs/PLAN.md
├─ tailwind.config.ts               # Colores de marca como tokens
├─ .env.example
└─ README.md
```

---

## 7. Identidad visual (tokens)

```ts
// tailwind.config.ts → theme.extend.colors
brand: {
  navy:      '#1B2440',  // fondo
  card:      '#243056',  // tarjetas / paneles
  yellow:    '#FFD43B',  // acento, botones, píldoras
  text:      '#FFFFFF',
  muted:     '#B8C0E0',  // texto secundario
  label:     '#A5B4FC',  // etiquetas en mayúsculas
},
status: { present: '#4ADE80', late: '#FFD43B', absent: '#F87171', excused: '#60A5FA' }
```

Mapeo a variables de shadcn/ui (`--background`, `--card`, `--primary`, `--primary-foreground`, `--muted-foreground`, `--ring`, etc.) en `globals.css`, en HSL. Tipografía: **Nunito** (800/900 para títulos, 400 para cuerpo) con `next/font`. Componentes de marca: `<PillTitle>Ponchar <Pill>en un segundo.</Pill></PillTitle>`, `<BadgeLabel badge="KIOSCO">PONCHE</BadgeLabel>`, logo "**Ponch**App" en **Manrope** + ícono de marco de escaneo facial con check (SVG propio, `lib/brand.ts`). Botones del kiosco mínimo 64 px de alto, `rounded-2xl`.

---

## 8. Fases (cada una funcional antes de seguir)

| Fase | Contenido | "Listo" cuando… |
|---|---|---|
| **1** | Proyecto base, marca/tema, Auth, roles, empresas/sucursales/deptos, empleados (cifrado bancario, foto), consentimiento, enrolamiento facial, auditoría | Un admin crea empresa → sucursal → empleado → lo enrola con 3–5 muestras; RLS probado con 3 roles |
| **2** | Kiosco: vinculación con PIN, identificación en servidor, reto de vida, tipos de ponche, evidencia, cédula+PIN, antiduplicado, confirmación con sonido | Ponchar en < 2 s con rostro real; una foto impresa en pantalla de teléfono es rechazada |
| **3** | Turnos, asignaciones, feriados, ausencias/excusas, reglas laborales, motor de horas + tests, corrección de ponches con auditoría | Tests del motor en verde; vista de asistencia diaria correcta |
| **4** | Catálogo, registro manual, importación CSV con validación, metas y bonos, tablero | Importar un CSV de 100 filas con errores reportados por fila |
| **5** | Períodos, nómina con flujo de estados y bloqueo, TSS/ISR, préstamos/avances, volante PDF + compartir, Excel, CSV bancario, registro de pago | Tests de nómina en verde; anular y regenerar funciona y revierte cuotas |
| **6** | Dashboard en tiempo real, reportes con export Excel/PDF, modo offline del kiosco, PWA instalable | Desconectar el Wi-Fi, ponchar 3 veces, reconectar y ver los 3 ponches sincronizados |

Las migraciones y el seed (10 empleados ficticios) crecen fase por fase; el README se mantiene al día en cada fase.

---

## 9. Decisiones pendientes (necesito tu respuesta)

- **D1 — Supabase para desarrollo:** ¿usamos Supabase **local** (CLI + Docker Desktop) o un **proyecto en la nube** que ya tengas? (Recomiendo local para desarrollar + proyecto en la nube para producción.)
- **D2 — Verificación facial en el servidor:** opción A (recomendada para empezar): el servidor compara el vector que envía el kiosco, con las mitigaciones de §4. Opción B: el servidor además **recalcula** el vector desde la imagen de evidencia (más seguro, pero más lento y pesado para Vercel; requeriría una función aparte con más memoria).
- **D3 — Horas extra:** ¿base **semanal** (más de 44 h, según el Código) o también por día (más de 8 h diarias)? Dejo semanal por defecto y configurable.
- **D4 — Supervisores y salarios:** ¿pueden ver tarifas y la nómina de su sucursal? Por defecto **no**.
- **D5 — Nombre/RNC de tus empresas** para el seed, o uso nombres ficticios.

---

## 10. Cambios respecto al plan original (Fase 1)

- **Decisiones pendientes:** se usaron las recomendadas. D1: Supabase local. D2: opción A (el servidor compara el vector enviado). D3: horas extra por semana. D4: los supervisores no ven tarifas ni nómina. D5: empresas ficticias.
- **Columnas sensibles en tablas aparte:** la RLS protege filas, no columnas. Por eso la tarifa, el tipo de pago y la cuenta bancaria pasaron de `employees` a **`employee_compensation`** (solo admin y el propio empleado), y el PIN del kiosco a **`employee_credentials`** (sin acceso directo).
- **Similitud facial:** se usa la métrica documentada por Human (distancia euclidiana normalizada, donde > 0.5 indica la misma persona), implementada en SQL como `face_similarity()` con un índice HNSW L2. El umbral vive en `companies.face_match_threshold` (por defecto 0.55) y no en `labor_rules`.
- **Next.js 16:** el antiguo `middleware.ts` ahora se llama `proxy.ts`. Además, `cacheComponents` está desactivado porque toda la app es autenticada y dinámica.
- **Supabase CLI 2.122.1** en lugar de la 3.x, por un problema de imágenes de Docker en el equipo de desarrollo (ver README).

## 11. Cambios respecto al plan original (Fase 2)

- **Vinculación del kiosco:** en lugar de "código de empresa + PIN", cada kiosco tiene su propio **código de 8 caracteres de un solo uso** más el PIN del dispositivo. Una vez vinculado, el código no sirve para clonar el kiosco: hay que reiniciar la vinculación desde el panel, lo que además sube `token_version` y revoca el equipo anterior.
- **Token del kiosco:** HMAC-SHA256 propio (`lib/kiosk/token.ts`) en lugar de un JWT con `jose`. Es más simple, no agrega dependencias y la revocación ya la da `token_version`. Requiere `KIOSK_TOKEN_SECRET`.
- **`kiosk_identify(company_id, embedding)`:** busca en toda la empresa, no solo en la sucursal, para que un empleado pueda ponchar en otra sucursal. El ponche se registra en la sucursal del kiosco. Devuelve la similitud del mejor candidato y la del segundo (de otro empleado). La decisión umbral/margen está en `lib/kiosk/match.ts` (con pruebas). Margen por defecto: `companies.face_min_margin` = 0.04.
- **Detección de vida:** `lib/face/liveness.ts` es una máquina de estados pura con pruebas. El parpadeo se mide con la relación de aspecto del ojo (EAR) sobre la malla de 468 puntos; el giro se mide respecto a la postura inicial. También exige un promedio mínimo en los modelos `antispoof` y `liveness`.
- **Tipo de ponche:** sugerido por `suggest_punch_type` (último ponche de las últimas 16 h, compatible con turnos nocturnos). En la Fase 3 se usará el turno asignado. Si el tipo rompe la secuencia, el ponche queda para revisión.
- **Correcciones:** además de `correct_punch` se agregaron `add_staff_punch`, `review_punch` y `void_punch`. Todas exigen motivo y quedan en `audit_log`.
- **Auditoría:** no se auditan los cambios operativos (latido, desfase del reloj, contador de intentos, ruta de la evidencia), que llenarían el registro. Los bloqueos por intentos fallidos sí se registran.
- **Sesión revocada:** si la cookie trae un JWT con firma válida pero Auth ya no reconoce la sesión, el servidor manda a `/login?expirada=1` y el proxy limpia las cookies. Esto evita un bucle de redirecciones.
- **Modo sin conexión:** el servidor ya acepta ponches `offline_sync` (hora capturada, idempotentes, siempre para revisión, máximo 7 días). La cola en IndexedDB del kiosco y el Service Worker quedan para la Fase 6, como estaba planificado.

## 12. Cambios respecto al plan original (Fase 3)

- **Dónde se calcula:** el motor corre en el servidor de Next.js (`lib/attendance/recompute.ts`, con la llave secreta) y no en SQL, para poder probarlo con Vitest. Lo llaman las acciones que cambian ponches, turnos, permisos, feriados o reglas, después de que RLS autorizó el cambio.
- **Recalcular al mirar:** la vista de asistencia, el resumen semanal, el tablero y el portal recalculan el rango que muestran antes de leerlo. Sin esto, un empleado que falta no tendría fila de ausencia (ningún ponche la provoca). Un cron nocturno queda como mejora para la Fase 6.
- **Más columnas en `attendance_days`:** `branch_id` (para RLS por sucursal), `scheduled_min`, `leave_id`, `holiday_id` e `issues` (notas del motor: falta la salida, almuerzo descontado, etc.).
- **Reglas nuevas:** `auto_lunch_after_hours` (si no poncha el almuerzo y trabajó 6 h o más, se descuenta el del turno) y `week_start` (lunes). `hourly_divisor` y las de TSS/ISR se agregarán en la Fase 5, que es donde se usan.
- **Extras:** se reparten en orden cronológico dentro de la semana: el día en que se pasa de 44 h acumula las extras. Las horas en feriado o día de descanso no cuentan para las 44 h; se pagan con su propio recargo. El recargo por feriado puede ser propio de cada feriado (`holidays.surcharge_pct`); se aplicará al calcular la nómina.
- **Turno nocturno:** una jornada pertenece al día en que empieza. Si alguien entra pasada la medianoche dentro de un turno nocturno del día anterior, cuenta para ese día anterior (y como tardanza).
- **Asignación de turnos:** con la función `assign_shift`, que cierra la asignación vigente el día antes y reemplaza las futuras. Así nunca se viola la restricción de no solapamiento. Los supervisores pueden asignar turnos y registrar permisos en su sucursal; solo el admin crea turnos, feriados y reglas.
- **Portal del empleado:** muestra "Mis horas" de los últimos 14 días y el total de la semana.
- **Pendiente:** el kiosco todavía sugiere el tipo de ponche por el último ponche, no por el turno asignado (§11). El comportamiento actual funciona bien con turnos normales y nocturnos, así que se deja así.

## 13. Cambios respecto al plan original (Fase 4)

- **Bono por día:** la meta es diaria y por producto. Cada día que el empleado la alcanza (sumando todos sus registros de ese producto ese día) gana el bono: fijo en RD$ o un porcentaje de lo producido ese día. Si hay varias metas, gana la del empleado, luego la del departamento y luego la general; entre metas del mismo nivel, la más reciente.
- **Bonos calculados al vuelo:** no se guardan; se calculan con `lib/engine/production.ts` al mostrar el tablero o el portal. La Fase 5 los congelará en las líneas de la nómina.
- **Más columnas:** `production_entries.locked` y `note`; `production_goals.active`; `production_imports.error_rows`. La sucursal del registro la pone un trigger (la del empleado) y la tarifa queda congelada al crearlo (`rate_snapshot`); `amount` es una columna generada.
- **Importación atómica:** el servidor valida el archivo dos veces (vista previa y al confirmar) y guarda las filas válidas más la bitácora en una sola transacción, con la función `import_production`, que corre con los permisos del usuario. Las filas que repiten empleado, producto y día (dentro del archivo o con lo ya registrado) se rechazan para evitar importar dos veces. Las importaciones no se auditan fila por fila: la bitácora es `production_imports`; sí se auditan las ediciones y borrados posteriores.
- **D4:** el supervisor registra e importa producción de su sucursal y ve cantidades y metas, pero no tarifas, montos ni bonos. El empleado sí ve sus propios montos en el portal.
- **Entorno local:** Supabase pasó a los puertos 443xx y Studio quedó desactivado (ver README, "Notas del entorno local").

## 14. Cambios respecto al plan original (Fase 5)

- **Migración `0010_payroll`** (el plan decía `0006_payroll`): la numeración se corrió con las fases anteriores.
- **Quincenal = 1–15 y 16–fin de mes.** Hay 24 períodos al año (semanal 52, mensual 12). Los topes de la TSS se convierten del mes al período y el ISR se anualiza con esos factores. Una nómina con fechas que no coinciden con la frecuencia muestra un aviso: los topes se aplican como si fuera un período completo.
- **Solo salario por hora:** no hay salario mensual fijo ni `hourly_divisor`; el pago sale de las horas, la producción, los conceptos y los ajustes.
- **Aportes del empleador** (SFS 7.09 %, AFP 7.10 %, SRL, INFOTEP) no se calculan todavía; solo los descuentos del empleado.
- **Tasas y topes de la TSS y escala del ISR:** son reglas editables (`tss_rates`, `tss_caps_monthly`, `isr_annual_scale`), marcadas sin verificar. Los topes del seed (RD$220,000 SFS y RD$440,000 AFP al mes) son aproximados: confírmalos con la resolución vigente de la TSS.
- **Archivo bancario genérico:** en lugar de la tabla `bank_export_formats` por banco, por ahora hay un CSV genérico. Los formatos propios de cada banco quedan para cuando sepamos qué bancos usan las empresas.
- **Auditoría:**
  - Se auditan las nóminas (sin los totales ni la foto de las reglas), los préstamos, los ajustes, los pagos y los conceptos.
  - Los volantes y sus líneas no se auditan fila por fila, porque se regeneran en cada cálculo; la nómina guarda quién y cuándo la calculó.
  - Cada descarga del archivo bancario queda en la auditoría.
- **Bloqueo por nómina:** `attendance_days` y `production_entries` guardan `payroll_run_id`. El trigger de producción ahora permite solo bloquear o desbloquear, y las ediciones de producción se auditan aparte del bloqueo.
- **Volante compartible:** enlace firmado con HMAC (`PAYSLIP_LINK_SECRET`) válido 72 horas, sin guardar nada en la base de datos.
- **Corrección en reglas laborales:** guardar sin cambios ya no recalcula la asistencia. Antes, `jsonb` reordenaba las claves y la comparación siempre veía un cambio. Cambiar solo las reglas de nómina tampoco recalcula la asistencia.
- **Dependencias:** se usa `write-excel-file` en lugar de `exceljs`, porque `exceljs` arrastra una vulnerabilidad alta (`unzipper`). `npm audit --omit=dev` queda en 0.

## 15. Cambios respecto al plan original (Fase 6)

- **Migraciones `0011_realtime` y `0012_face_similarity_null`.** La primera agrega `punches` y `attendance_days` a la publicación de Realtime. La segunda corrige un error de la Fase 2: `face_similarity(null)` devolvía 1, así que con un solo candidato el "segundo" contaba como idéntico y el ponche salía ambiguo.
- **Tiempo real:** en lugar de un dashboard nuevo con su propio estado, la página Hoy se refresca (`router.refresh()`, con espera de 1.5 s) cuando llega un cambio. El cliente pasa el token de la sesión a Realtime antes de suscribirse; sin eso RLS bloquea los eventos.
- **Reportes:** cuatro reportes fijos (asistencia, ponches, producción, costo de nómina) en vez de un generador libre. Hasta 5,000 filas. Excel con `write-excel-file` (horas en decimal) y PDF con `@react-pdf/renderer`.
- **Service Worker escrito a mano** (`public/sw.js`, sin Serwist): caché primero para modelos y estáticos, red primero para `/kiosco`. Se registra solo en producción.
- **Dos manifiestos:** `app/manifest.ts` para el panel y `/kiosco/manifest.webmanifest` para el kiosco (abre en `/kiosco`, pantalla completa).
- **Cola sin conexión en IndexedDB** sin dependencias (`lib/kiosk/offline-queue.ts`), máximo 2,000 ponches. Se envían en orden; si uno falla por red, los demás esperan.

## 16. Reconocimiento facial más rápido y preciso

- **Dos modos de análisis** (`lib/face/human.ts`): seguir el rostro (malla e iris, ~80 ms por cuadro) y capturar (vector y antifraude, ~260 ms). Antes corría todo en cada cuadro (~320 ms) y muchos parpadeos pasaban sin verse. Tiempos medidos en una Intel HD 4000.
- **Comparación por coseno** (migración `0013_face_cosine`): los vectores se guardan con largo 1. Un rostro borroso u oscuro daba un vector corto que se parecía a cualquiera. Con los 36 rostros de ejemplo de Human y umbral 0.55, las confusiones bajaron de 6 a 1 en 775 comparaciones. No hay que volver a registrar a nadie.
- **Prueba de vida:** ya no se elige el reto al azar; vale parpadear o girar. El vector se toma antes y después de la prueba y ambos deben ser de la misma persona.
- **Registro en 3 pasos** (frente, un lado, el otro) en vez de 5. Las muestras de lado deben parecerse a la de frente (coseno 0.6) para no mezclar dos personas.
- **Límite conocido:** el modelo `faceres` es liviano. Si con muchos empleados hay confusiones, el siguiente paso es un modelo de reconocimiento más fuerte, lo que obliga a registrar los rostros de nuevo.
