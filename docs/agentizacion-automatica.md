# Agentización automática: un agente de voz por empresa

**Estado: construido y apagado.** Crea dos agentes por empresa (voz y texto) y los anota en `acceso.agentes_cliente`. No se ha probado contra el Dapta real; sin `AGENTES_AUTO=true` no crea nada.

## Cómo funciona
`POST /api/admin/cuentas/{id}/aprobar` → `cuentas.al_decidir` → `app._avisar_decision` → `agentes.al_aprobar(cuenta)`:
1. Arma el perfil de la empresa (`perfil_desde_cuenta`).
2. Llena `backend/dapta/plantilla-manuela-empresa.md` (tokens `[[EMPRESA]]`, `[[TIPO]]`, `[[CIUDAD]]`, `[[HORARIO_ASESORES]]`; las `{{variables}}` de cada llamada se dejan para el flow).
3. Mira primero en `acceso.agentes_cliente`; si no está, busca en Dapta un agente con el mismo nombre (`Manuela — <empresa> (<id de cuenta>)`). Si existe, no crea otro.
4. Crea el agente de **voz** (`create_voice_agent`, billable) y el de **texto** (`preview_create_text_agent` + `commit_create_text_agent`), con sus variables y su webhook de Render. Cada uno falla por separado.
5. Anota cada resultado en `acceso.agentes_cliente` y en la actividad de /admin (`agente_empresa`). Nunca tumba la aprobación.
Plantillas: `backend/dapta/plantilla-manuela-empresa.md` (voz) y `plantilla-manuela-texto-empresa.md` (texto). Una sola plantilla por canal para todas las empresas; solo cambian empresa, tipo, ciudad y horario.

**Por qué al aprobar y no al registrarse:** registrarse es público y cada agente es un recurso facturable sin idempotencia en Dapta.

## Para encenderlo (en Render)
Migración `20261217120000_agentes_cliente.sql` en Supabase, y en Render: `AGENTES_AUTO=true`, `DAPTA_API_KEY` (clave de **MCP** del workspace **Machea**: la crea el dueño en Dapta → su correo → MCP Access → Advanced), `AGENTES_WEBHOOK_URL` (https, el `/webhooks/dapta/resultado`), `AGENTES_WEBHOOK_TEXTO_URL` (https, el `/webhooks/dapta/texto`), `MANUELA_WEBHOOK_SECRET` y `TEXTO_WEBHOOK_SECRET` (24+ caracteres, ya existen). Probar antes con una cuenta de prueba y borrar el agente creado.

**Desde el CRM (alta con el nombre real).** Las pruebas gratis se aprueban solas (`_activar_prueba`) y esa vía no pasa por `al_aprobar`, así que los agentes no salen de ahí. Salen cuando la empresa termina su bienvenida en el CRM: `completarBienvenida` llama a `POST /api/agentes/aprovisionar` (`backend/api/agentes_crm.py`) con el nombre y el sitio que la empresa escribió. Necesita **el mismo `AGENTES_CRM_SECRET` (24+ caracteres) en Render y en el CRM (Vercel `machea2`)**, y en el CRM opcionalmente `MACHEA_API_URL` (por defecto `https://machea-api.onrender.com`). Sin el secreto el endpoint responde 503 y el CRM no pide nada; con `AGENTES_AUTO` apagado responde `apagado`. Repetir el pedido no crea otro agente.

**Cuando termina (aviso al CRM).** Al acabar de crear la voz y el texto (o al fallar), el backend llama a `POST {CRM_URL}/api/alta` (por defecto `https://www.machea.co/crm/api/alta`, con el mismo secreto en la cabecera `x-machea-secreto`) y el paso «agentes» del estado de alta de esa empresa pasa a `listo` o a `error`. En `error` la nota dice qué canal falló (voz, texto o los dos) y nunca trae datos internos de Dapta. Si el aviso mismo falla, solo queda en el registro del servidor y el paso sigue en «lo estamos resolviendo»: se corrige a mano con el mismo `POST /crm/api/alta`.

## El estado de alta de cada empresa (CRM)
Tarjeta «Puesta en marcha de tu cuenta» en Inicio (hasta completarla) y en Configuración. Cuatro pasos guardados en `configuracion.onboarding.alta`, sin migración:

| Paso | Quién | Se automatiza hoy |
|---|---|---|
| `agentes` | Machea | Sí: se crean al terminar la bienvenida y el backend marca `listo` |
| `numero` | La empresa | No: la empresa escribe su número colombiano y Machea lo verifica con una llamada (en el panel de Dapta) |
| `whatsapp` | La empresa | No: se conecta en una llamada de unos 15 minutos con el equipo |
| `plantillas` | Machea | No: Meta aprueba cada mensaje (horas a días) |

La empresa solo puede dejar un paso en «revisión»; **solo Machea lo pasa a `listo`**, con `POST /crm/api/alta` `{empresaId, paso, estado, nota?}` y el secreto. Cuando la empresa envía su número o marca un paso, el CRM avisa al equipo en el webhook `ALTA_AVISO_URL` (opcional, https). Para el WhatsApp propio por empresa sin depender de Dapta ver las tareas de ClickUp «WhatsApp propio por empresa» (Meta Tech Provider vía Twilio); requiere que Machea esté constituida.

## Lo que falta
- El registro no pide nombre de empresa, ciudad, sitio ni proyectos: hoy el nombre sale del usuario. Hay que pedirlos en el alta.
- Que el aviso al CRM se reintente si falla (hoy se intenta una vez y se registra el error).
- Botón «reintentar» en /admin (hoy el estado `error` queda en la tabla y en la actividad; reaprobar la cuenta no reintenta porque la cuenta ya está aprobada: usar `agentes.aprovisionar_todo` desde un script).
- Que el flow `Machea - Disparador de llamadas` reciba el `agent_id` de la empresa y llame con ese agente en vez de la única Manuela.
- La línea de WhatsApp, las plantillas de Meta y el número de teléfono: dashboard de Dapta/Meta, no se pueden automatizar por MCP.
- Prueba automática tras crear (llamada web de prueba) y activar solo si pasa.
- Revisión legal: cómo se presenta Manuela («de la empresa» vs «con tecnología de Machea»).
- Fuente de verdad: con esto es la plantilla del repo, no Dapta. El prompt de Camila del repo (v2, 20-oct) está atrasado frente al de Dapta (18-nov).

## Estado de Dapta al diseñar esto (2026-12-17)
Workspace **Machea** (`c61858f2…`, el correcto; el otro, «Ecom Lumens», es de otro negocio). Tiene Manuela y Camila (voz), Manuela Texto y Camila Texto, dos flows de llamadas, un número de EE. UU. (+14432930308) y **ninguna línea de WhatsApp activa** (el canal de Camila Texto está `inactive`). Las únicas plantillas de WhatsApp aprobadas son de Lumens.
