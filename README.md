# PonchApp

Asistencia con reconocimiento facial ("ponchar") y nómina por horas y productividad.
República Dominicana · DOP (RD$) · America/Santo_Domingo · interfaz en español.

> Plan técnico completo: [docs/PLAN.md](docs/PLAN.md)

## Estado por fases

| Fase | Contenido | Estado |
|---|---|---|
| 1 | Auth, roles, empresas/sucursales, empleados, enrolamiento facial, auditoría | ✅ |
| 2 | Kiosco de ponche con detección de vida, cédula + PIN, revisión de ponches | ✅ |
| 3 | Turnos, permisos, feriados, reglas laborales y cálculo de horas | ✅ |
| 4 | Productividad: catálogo, registro manual, importación CSV, metas y bonos | ✅ |
| 5 | Nómina, préstamos y avances, volantes PDF y exportaciones | ✅ |
| 6 | Dashboard en tiempo real, reportes, modo offline y PWA instalable | ✅ |

## Stack

Next.js 16 (App Router, Turbopack) · TypeScript · Tailwind CSS 4 · shadcn/ui ·
Supabase (Postgres + Auth + Storage + RLS + pgvector) · @vladmandic/human (rostro en el navegador) ·
@react-pdf/renderer (volantes) · write-excel-file (exportación a Excel) · Vitest.

## Requisitos

- Node.js 22+
- Docker Desktop (para Supabase local)

## Instalación local

```bash
npm install                 # también copia los modelos de IA a public/models
npx supabase start          # levanta Postgres, Auth, Storage... y aplica migraciones + seed
npx supabase status         # muestra las llaves locales
cp .env.example .env.local  # y completa las llaves (ver abajo)
npm run dev                 # http://localhost:3000
```

### Variables de entorno

| Variable | Dónde se usa | Descripción |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | cliente y servidor | URL de la API de Supabase |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | cliente y servidor | Llave pública (respeta RLS) |
| `SUPABASE_SECRET_KEY` | **solo servidor** | Llave secreta (ignora RLS). Se usa para crear usuarios y en las rutas del kiosco |
| `NEXT_PUBLIC_SITE_URL` | servidor | URL pública para enlaces de invitación y recuperación |
| `BANK_ENCRYPTION_KEY` | **solo servidor** | 32 bytes en base64 para cifrar cuentas bancarias (AES-256-GCM) |
| `BANK_ENCRYPTION_KEY_VERSION` | solo servidor | Versión de la llave actual (rotación) |
| `KIOSK_TOKEN_SECRET` | **solo servidor** | 32 bytes en base64 para firmar el token de los kioscos. Si cambia, hay que volver a vincular todos los kioscos |
| `PAYSLIP_LINK_SECRET` | **solo servidor** | 32 bytes en base64 para firmar los enlaces de volante que se comparten (válidos 72 horas). Si cambia, los enlaces ya enviados dejan de funcionar |

Genera cada llave (cifrado bancario, token del kiosco y enlaces de volante) con:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

⚠️ Guarda `BANK_ENCRYPTION_KEY` en un gestor de secretos. Si se pierde, las cuentas bancarias guardadas no se pueden descifrar.

### Usuarios de prueba (solo seed local)

Contraseña para todos: `PonchDemo.2027` · PIN de kiosco de los empleados de prueba: `1234`

| Correo | Rol |
|---|---|
| `admin@ponchapp.test` | Administrador de las 2 empresas demo |
| `supervisor@ponchapp.test` | Supervisor de "Santiago - Planta" |
| `empleado@ponchapp.test` | Empleado (portal) — Ana Rodríguez |

Los correos de invitación y recuperación en local llegan a Mailpit: http://localhost:44324

## Scripts

| Comando | Qué hace |
|---|---|
| `npm run dev` | Servidor de desarrollo |
| `npm run build` | Compilación de producción |
| `npm test` | Pruebas unitarias (Vitest) |
| `npm run lint` | ESLint |
| `npm run db:reset` | Reaplica migraciones + seed en la BD local |
| `npm run db:types` | Regenera `lib/supabase/database.types.ts` desde la BD local |

## Base de datos

- Migraciones versionadas en `supabase/migrations/` (`0001_…` a `0006_…` en la Fase 1; `0007_devices_punches` en la Fase 2; `0008_schedules_attendance` en la Fase 3; `0009_production` en la Fase 4; `0010_payroll` en la Fase 5; `0011_realtime` y `0012_face_similarity_null` en la Fase 6; `0013_face_cosine` compara los rostros por dirección del vector; `0014_punch_options` agrega las opciones de parpadeo y almuerzo).
- Seed con 2 empresas, 3 sucursales, 10 empleados ficticios, 4 turnos y una semana completa de ponches de ejemplo (la última semana de lunes a sábado ya pasada, con tardanza, horas extra, ausencia, licencia, turno nocturno y un día incompleto) en `supabase/seed.sql`. También trae 6 productos (uno inactivo), 4 metas (por departamento, general, personal y de la panadería) y dos semanas de producción de lunes a viernes.
- RLS activo en todas las tablas. Resumen de permisos en [docs/PLAN.md §1.10](docs/PLAN.md).
- `face_embeddings` y `employee_credentials` no tienen políticas para usuarios: solo se accede por funciones `SECURITY DEFINER` (enrolar, borrar, estado) o con la llave secreta del servidor. Los vectores nunca se envían al navegador.

## Kiosco de ponche

1. Un administrador crea el kiosco en **Configuración → Kioscos** (nombre, sucursal y PIN del dispositivo). Se muestra un código de 8 caracteres.
2. En la tablet o computadora (con cámara y HTTPS en producción) se abre `/kiosco` y se escribe el código y el PIN. El código sirve **una sola vez**.
3. El equipo queda vinculado con una cookie `httpOnly` firmada. Para salir del modo kiosco se pide el PIN del dispositivo.
4. Si el equipo se pierde o se borra el navegador: **Reiniciar vinculación** en el panel. El equipo anterior deja de funcionar al instante.

Cómo se poncha:

- La persona se para frente a la cámara y la mira un segundo. Los modelos antispoof y liveness de Human revisan los cuadros. Si la empresa enciende **Pedir parpadeo** (`companies.require_blink`, apagado por defecto), además tiene que parpadear o girar un poco la cabeza: es más seguro contra fotos y videos.
- El rostro se sigue con los modelos livianos y el vector sale de **3 cuadros combinados**. Si no reconoce a la persona, reintenta solo una vez con 3 cuadros más.
- Se analiza a quien está más cerca; la gente que espera detrás no estorba. Cuando la persona se va, el resultado se quita y pasa el siguiente.
- El navegador envía solo el vector y el resultado de la prueba de vida. El **servidor** busca con pgvector, aplica el umbral de la empresa y exige **margen contra el segundo candidato**. Si el resultado es ambiguo, no ponchea.
- La hora es la del servidor. El tipo (entrada, almuerzo, regreso, salida) se sugiere según el último ponche, y la persona lo puede corregir con un toque durante 60 s. Con **Ponchar el almuerzo** apagado (`companies.punch_lunch`), solo hay entrada y salida; el almuerzo no pagado del turno se descuenta igual, sin aviso. Las dos opciones están en **Configuración**.
- Un ponche del mismo empleado dentro de 2 minutos se rechaza como duplicado (`companies.duplicate_window_min`).
- Si no lo reconoce, puede ponchar con **cédula + PIN**. Ese ponche queda marcado para revisión.
- Cada ponche guarda una miniatura de evidencia (WebP de 160 px) en el bucket privado `punch-evidence`.

En el panel, **Ponches** muestra los ponches por día y los pendientes de revisión. Desde ahí se ve la evidencia, se marca un ponche como revisado, se corrige la hora o el tipo, se anula o se agrega un ponche manual. Todo exige motivo y queda en la auditoría.

### Sin conexión

- Si no hay internet (o el servidor no responde en 10 s), el kiosco reconoce el rostro igual, guarda el ponche en IndexedDB con la hora del servidor (reloj del equipo corregido con el último desfase medido) y muestra **"Ponche guardado"**, sin nombre.
- Abajo se ve **"N por enviar"**. Al volver la conexión (y cada 30 s) los envía en orden con `offline.capturedAt`; el servidor identifica a la persona en ese momento. `client_uuid` evita duplicados.
- Los ponches sincronizados quedan como `offline_sync` y **para revisión**. Los de más de 7 días se rechazan.
- La PWA del kiosco (`/kiosco/manifest.webmanifest`) se instala en la tableta y abre directo en el kiosco a pantalla completa. El Service Worker (`public/sw.js`, solo en producción) guarda los modelos, los archivos estáticos y la página del kiosco para abrir sin conexión; nunca guarda APIs ni el panel.
- El kiosco necesita conectarse una vez después de instalarse para dejar todo en caché.

## Dashboard y reportes

- **Hoy** se actualiza solo (Supabase Realtime sobre `punches` y `attendance_days`, filtrado por empresa y protegido por RLS). Muestra "EN VIVO" y los últimos ponches del día.
- **Reportes** (`/reportes`): asistencia, ponches, producción y costo de nómina (solo admin), con vista previa y exportación a **Excel** y **PDF**. Rango máximo de 93 días (nómina 366). El supervisor solo ve sus sucursales y nunca montos.

## Horarios y asistencia

- **Turnos** (`Horarios y asistencia → Turnos`): hora de entrada y salida, días de trabajo, tolerancias y almuerzo (pagado o no). Si la salida es antes que la entrada, el turno cruza la medianoche y cuenta para el día en que empieza. El admin crea los turnos; admin y supervisor los asignan a varios empleados a la vez desde una fecha.
- **Permisos y vacaciones:** esos días salen como *excusados* (azul) en vez de ausencias.
- **Feriados:** los nacionales de 2026–2027 vienen precargados con los traslados de la Ley 139-97, **marcados para verificar**. La empresa puede agregar los suyos (reemplazan al nacional de la misma fecha).
- **Reglas laborales** (`Configuración → Reglas laborales`): jornada de 44 h, tramos de extras (35 % hasta 68 h y 100 % después), horario nocturno 21:00–07:00 con 15 %, recargos de feriado y de descanso, etc. Todas vienen **sin verificar** hasta que el admin las confirme.

El motor de horas (`lib/engine/`) es TypeScript puro y tiene pruebas. Por cada empleado y día calcula horas trabajadas, normales, extras por tramo (reparto semanal), nocturnas, de feriado y de descanso, tardanza, salida temprana y almuerzo, y el estado del día: presente, tarde, ausente, excusado, feriado, descanso o incompleto. El resultado se guarda en `attendance_days` (solo lectura para los usuarios) y se recalcula:

- al registrar, corregir o anular un ponche, y al cambiar turnos, permisos, feriados o reglas;
- al abrir la vista de asistencia, el tablero o el portal, porque una ausencia no la dispara ningún ponche;
- con el botón **Recalcular**.

Los días con `locked = true` (incluidos en una nómina aprobada, Fase 5) nunca se recalculan.

## Producción (productividad)

- **Catálogo** (`Producción → Catálogo`, solo admin): productos o tareas que se pagan por unidad, con código, unidad y tarifa. Cada registro guarda la tarifa del día (`rate_snapshot`), así que cambiar el catálogo no altera lo ya producido. Un producto con producción no se elimina: se desactiva.
- **Registro:** admin y supervisor registran, editan o eliminan producción de los empleados de su sucursal, hasta 92 días atrás y nunca en fechas futuras. Los registros incluidos en una nómina aprobada (`locked`, Fase 5) ya no se pueden cambiar.
- **Importar CSV:** columnas `fecha, empleado, producto, cantidad, nota`. Acepta coma, punto y coma o tabulador; fechas `AAAA-MM-DD` o `DD/MM/AAAA`; el empleado por código o cédula; archivos UTF-8 o ANSI de Excel. Primero muestra una vista previa con los **errores por fila** (fecha futura o inválida, empleado o producto inexistente, producto inactivo, cantidad inválida, filas repetidas, producción ya registrada para ese empleado, producto y día). Las filas válidas se guardan en una sola transacción. Cada importación queda registrada con su reporte de errores, descargable en CSV. Máximo 5000 filas y 2 MB.
- **Metas y bonos** (solo admin): meta diaria de unidades por producto para toda la empresa, un departamento o un empleado (la más específica gana). Cada día que se cumple, se gana un bono fijo en RD$ o un porcentaje de lo producido ese día.
- **Tablero:** producción por producto y por empleado, metas cumplidas y avance de hoy contra la meta. El supervisor ve cantidades y metas, pero **no** montos ni tarifas.
- **Portal:** el empleado ve "Mi producción" de los últimos 14 días, con sus bonos.

El cálculo (`lib/engine/production.ts`) y el lector de CSV (`lib/production/csv.ts`) son TypeScript puro con pruebas. Los montos se manejan en centavos enteros.

## Nómina

Solo el administrador ve la nómina (el supervisor no ve tarifas ni montos).

- **Flujo:** `borrador → revisión → aprobada → pagada`. Desde cualquier estado se puede **anular** con un motivo; "Anular y regenerar" crea un borrador nuevo del mismo período con los mismos ajustes.
  - **Al aprobar:** se bloquean la asistencia y la producción del período (ya no se recalculan ni se editan) y se cobran las cuotas de préstamos y avances. No se puede aprobar si hay días con ponches incompletos.
  - **Al anular:** se desbloquea todo y se devuelven las cuotas cobradas.
- **Cálculo** (`lib/engine/payroll.ts`, con pruebas, en centavos enteros):
  - **Ingresos:** horas normales, horas extra por tramo, feriados, días de descanso, recargo nocturno, permisos pagados, producción y bonos por metas (el tipo de pago "por hora" no cobra producción), más los ingresos fijos y ajustes.
  - **Descuentos:** SFS y AFP con tope del salario cotizable (convertido del mes al período), ISR con la escala anual (se anualiza el salario gravable del período), cuotas de préstamos y otros descuentos. Nunca se descuenta más del neto disponible; si no alcanza, el volante lo avisa.
  - **Configuración:** tasas, topes y escala se editan en `Configuración → Reglas laborales` y quedan sin verificar hasta que las revises.
- **Período:** al crear una nómina salen las fechas del período en curso (semana, quincena o mes). Se calcula hasta hoy y no se puede aprobar hasta recalcularla el último día o después.
- **Nómina hasta hoy:** la página de Nómina muestra lo que lleva ganado cada empleado en el período en curso y el total, con las mismas cuentas que una nómina real pero sin crearla. Las horas de la lista de empleados se reinician cuando su nómina se paga.
- **Avisos antes de aprobar:** días incompletos, ausencias, tarifa en cero, producción en un empleado por hora y asistencia ya incluida en otra nómina.
- **Ajustes:** ingresos o descuentos puntuales para una nómina; cada uno indica si cotiza a la TSS y si paga ISR.
- **Préstamos y avances:** el préstamo se cobra en cuotas iguales y el avance completo en la próxima nómina aprobada. El saldo solo cambia al aprobar o anular.
- **Ingresos y descuentos fijos:** catálogo de conceptos (cooperativa, seguro, viático…) asignados a empleados con vigencia.
- **Pagos:** la app **no mueve dinero**: solo registra el pago (transferencia, efectivo o cheque, con referencia), de todos o de un empleado. Cuando todos los volantes están pagados, la nómina pasa a "pagada".
- **Volantes PDF:** uno o todos los volantes de la nómina. Se puede crear un enlace firmado de 72 horas (`/volante/…`) para enviar un volante a quien no tiene usuario. Solo funciona para nóminas aprobadas o pagadas.
- **Exportaciones:**
  - **Excel:** dos hojas, resumen por empleado y detalle por línea.
  - **Archivo para el banco:** CSV genérico con cédula, banco, tipo y número de cuenta y monto, solo para nóminas aprobadas o pagadas. Las cuentas se descifran solo en el servidor y cada descarga queda en la auditoría; los empleados sin cuenta se omiten (encabezado `X-Omitidos`).
- **Portal:** el empleado ve "Mis volantes" de las nóminas aprobadas o pagadas, descarga su PDF y ve el saldo de sus préstamos.

El seed incluye conceptos (incentivo, viático, cooperativa, seguro), la cooperativa de Luis, el viático de José, un avance de RD$3,000 a María y un préstamo de RD$9,000 en 3 cuotas a Luis. Para probar, crea una nómina de la semana pasada (de lunes a domingo; los ponches del seed son relativos a la fecha del `db reset`). Para aprobarla, completa antes el ponche de salida que le falta a Carmen el viernes.

## Despliegue (Vercel + Supabase Cloud)

1. Crea un proyecto en Supabase y enlázalo: `npx supabase link --project-ref <ref>`.
2. Sube las migraciones: `npx supabase db push` (no subas el seed a producción).
3. En Supabase → Authentication → URL Configuration, define `Site URL` y agrega `https://<tu-dominio>/auth/confirm` a las Redirect URLs.
4. En Vercel, importa el repositorio y define las variables de entorno de la tabla anterior. Con la carpeta vinculada (`npx vercel link`), `powershell -ExecutionPolicy Bypass -File .\scripts\vercel-secrets.ps1` agrega las secretas: pide la llave secreta de Supabase sin mostrarla y genera las llaves de cifrado, kiosco y volantes. Guarda la `BANK_ENCRYPTION_KEY` que muestra al final.
5. Despliega. Los modelos faciales se copian a `public/models` en el `postinstall` del build.

## Notas del entorno local

- **Puertos de Supabase: 443xx** (API `http://127.0.0.1:44321`, Postgres `44322`, Mailpit `44324`) y no los 543xx de siempre. Windows (Hyper-V/WinNAT) reserva rangos de puertos al azar en cada reinicio, y uno de ellos tapó el 54322 (se ven con `netsh interface ipv4 show excludedportrange protocol=tcp`). Si vuelve a pasar con los nuevos, cambia los puertos en `supabase/config.toml` y `NEXT_PUBLIC_SUPABASE_URL`.
- **Supabase Studio está desactivado** (`[studio] enabled = false`): su contenedor no pasaba el chequeo de salud y bloqueaba `supabase start`. Para mirar la base usa `docker exec -it supabase_db_PonchApp psql -U postgres`.

- La CLI de Supabase está fijada en **2.122.1** (`devDependencies`) porque las imágenes de Postgres 17.12 que usa la CLI 3.x no arrancan en este Docker Desktop.
- **Analytics (logflare/vector) está desactivado** en `supabase/config.toml` para desarrollo local.
- Si un contenedor de Supabase falla con `exec /bin/sh: exec format error`, Docker Desktop (con el almacén de imágenes de containerd) extrajo mal capas que contienen enlaces duros. El archivo de la imagen está bien, pero los binarios quedan con 0 bytes, y ni reiniciar Docker ni volver a descargar la imagen lo arregla. Repárala aplanando sus capas:

  ```bash
  bash scripts/docker/repair-image.sh public.ecr.aws/supabase/gotrue:v2.197.0
  ```

  En este equipo hubo que reparar `kong:2.8.1`, `gotrue:v2.197.0` y `mailpit:v1.31.3`.
