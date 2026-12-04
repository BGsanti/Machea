# Puesta en marcha para el primer cliente (rama `integracion/primer-cliente`, 4-dic-2026)

Esta rama junta tres cosas sobre `main` (`ccb5000`):

1. **CRM simplificado de Santiago** (`crm/simplificado`): menú de 5 entradas (Inicio, Leads, Citas, Formularios, Configuración); la empresa sube
   sus proyectos (CSV, Excel o JSON), fotos y marca, y se arman solos su catálogo `/c/<slug>`, una página por proyecto `/p/<slug>` y el
   formulario de match. Migraciones **0005 a 0008** del CRM, y `backend/api/servicio.py` (match y llamada de Manuela, servidor a servidor).
2. **WhatsApp de Camila al colgar** (rama `captacion/whatsapp-tras-llamada`): confirmación o «demo pendiente», recordatorios de la cita y el
   webhook de los agentes de texto. Respeta la lista de exclusión (`api/exclusiones.py`) y queda **apagado** hasta tener línea y plantillas.
3. **Next.js 16.4.5** en el CRM. Con 16.4.3 (la de `main`) `next build` termina en un error de seguridad y el despliegue puede fallar:
   7 avisos, entre ellos fuga de caché entre usuarios y exposición de cookies HttpOnly.

**Lo que NO entra** (a propósito): las citas con estados de la Fase 1a (`crm/fase1-citas`). Santiago hizo su propia vista de citas
(`citas-de-leads`); mezclar dos modelos de cita justo antes del primer cliente es un riesgo. Hay que decidir con él cuál queda; el choque
real son 4 archivos (la numeración de migraciones y dos pantallas de calendario).

## Verificado (en una copia limpia de la rama)

| Qué | Resultado |
|---|---|
| Backend, pruebas | 379 en verde |
| CRM, tipos (`tsc`) y pruebas | sin errores · 170 en verde |
| CRM, `next build` (producción) | compila con Next 16.4.5 |
| Frontend, build y pruebas de acceso | compila · 30 en verde |
| Escáner de secretos | sin hallazgos críticos |
| Recorrido en pantalla, con una base local nueva | subir 2 proyectos desde CSV → se reconocen las 14 columnas → catálogo y página de proyecto públicos → un comprador envía el formulario (se rechaza sin la casilla de autorización) → el lead aparece en Leads con su proyecto de interés |

**No verificado** (requiere producción o un número real): la llamada de Manuela desde el botón «Quiero que me llamen ahora», «Traer mi marca»
desde la web (necesita `FIRECRAWL_API_KEY`), la subida de fotos a Supabase Storage y el WhatsApp de Camila.

## Orden de puesta en producción (el orden importa)

El código nuevo del CRM lee tablas y columnas que todavía no existen en la base. **Mezclar antes de migrar es seguro**: la sonda de esquema
(`crm/src/db/esquema-listo.ts`) ahora cubre hasta la 0008 y, mientras falte migrar, el CRM muestra «Estamos actualizando» con los pasos, en vez
de fallar con errores 500 (hay una prueba que simula la base de producción actual). Aun así, **el CRM no funciona hasta migrar**, así que conviene
hacerlo el mismo día. Orden recomendado:

1. **Respaldar y revisar.** Con el usuario administrador del Session pooler (5432, `?sslmode=no-verify` para el CRM), solo en tu Terminal:
   contar filas de `drizzle.__drizzle_migrations` (deben ser **4** si falta la 0004, o **5** si ya se aplicó).
2. **Migrar el CRM.** Desde `crm/`: `DATABASE_URL=<admin> pnpm db:migrar`. Aplica 0004 (si falta) y **0005 a 0008**. Después, en el SQL Editor:
   `select crm.cerrar_tablas();`. Comprobar: 9 filas en `drizzle.__drizzle_migrations`.
3. **Storage.** Crear en Supabase el bucket **privado `crm-archivos`** (las fotos y los logos viven ahí; en producción el CRM se niega a arrancar sin
   `SUPABASE_URL` y `SUPABASE_SERVICE_KEY`).
4. **Variables.** Ver la tabla de abajo. Las dos de `MACHEA_SERVICIO_SECRETO` deben ser **idénticas** y de 32+ caracteres.
5. **Mezclar el PR a `main`** (si no se hizo antes). Vercel despliega el frontend (con los rewrites nuevos de `/c/` y `/p/`) y el CRM (`machea2`).
6. **Render: Manual Deploy** (no despliega solo). Después, `GET /api/health` y `POST /api/servicio/recomendar` sin la cabecera debe dar 401 (503 si falta la variable en Render).
7. **Prueba de humo** con tu número (abajo).

## Variables de entorno nuevas

| Dónde | Variable | Para qué |
|---|---|---|
| Render | `MACHEA_SERVICIO_SECRETO` (32+) | El CRM llama al backend (match y llamada). Sin ella, `/api/servicio/*` responde 503. |
| Vercel `machea2` (CRM) | `MACHEA_SERVICIO_SECRETO` | El **mismo** valor. |
| Vercel `machea2` | `MACHEA_API_URL` = `https://machea-api.onrender.com` | A dónde llama el CRM. |
| Vercel `machea2` | `MACHEA_FRONT_URL` = `https://www.machea.co` | Enlaces públicos del catálogo y de los proyectos. |
| Vercel `machea2` | `SUPABASE_URL`, `SUPABASE_SERVICE_KEY` | Fotos y logos. **Marcar la clave como Sensitive.** |
| Vercel `machea2` | `FIRECRAWL_API_KEY` | «Traer mi marca» (colores, logo y tipografía desde la web). Opcional: sin ella, la marca se pone a mano. |
| Render | `RESEND_API_KEY` (de `main`, PR #70) | Correos por Resend antes que Gmail SMTP. |
| Render (cuando haya línea y plantillas) | `DAPTA_WHATSAPP_CAMILA_FLOW_URL`, `CAPTACION_WHATSAPP=true`, `TEXTO_WEBHOOK_SECRET` | WhatsApp de Camila. **Primero** el despliegue y luego la variable. |

## Prueba de humo con el primer cliente (o con tu propio número)

1. Aprobar la cuenta del cliente en `/admin` → «Cuentas de empresas» y entrar a `https://www.machea.co/crm`.
2. **Formularios → Subir mis proyectos** con la plantilla (`Descargar plantilla`) o su Excel. Revisar la vista previa y cargar.
3. **Marca:** traerla desde su web o elegir colores y logo. Abrir `https://www.machea.co/c/<slug>` y una página `https://www.machea.co/p/<proyecto>`.
4. Llenar el formulario de un proyecto **con el celular de alguien del equipo**, con la casilla de autorización: el lead debe aparecer en **Leads**.
5. Repetir marcando **«Quiero que me llamen ahora»**: debe sonar Manuela en menos de un minuto (dentro del horario: lunes a viernes 7 a 19, sábados 8 a 15).
6. Mirar el lead: resumen de la llamada, temperatura y siguiente paso.

## Pendientes conocidos (no bloquean el primer cliente, pero hay que decidirlos)

- **Un solo Manuela para todos los clientes.** `servicio/llamar` reutiliza el flujo y el agente actuales, con las variables de cada empresa. Sirve para el
  primer cliente; los agentes por empresa creados automáticamente siguen sin construirse.
- **Número de salida:** hoy las llamadas salen de un número de EE. UU. (+1 443…). A un celular colombiano le contestan menos. Conviene un número
  colombiano de Dapta antes de enviar tráfico real.
- **WhatsApp de Camila:** línea en pausa y 0 plantillas al 19-nov. Ver `docs/agente-captacion.md` §7.
- **Citas con estados (Fase 1a):** decidir con Santiago y portarlas sobre su vista de citas, renumerando mi migración `0005_citas` a `0009`.
- **Cuentas de infraestructura a nombre de Machea, 2FA, Render de pago y claves expuestas por rotar** (ver `docs/seguridad.md`).
