title: Variables de entorno
description: Las variables que configuran cada servicio y cuáles son secretas.

# Variables de entorno

Aquí solo se documentan los **nombres** y para qué sirven, nunca los valores. Los valores viven en el panel de cada servicio (Render, Vercel) y **no** se pegan en chats, correos, tareas ni documentos.

!!! warning "Regla de oro"
    Un secreto que se escribió en un chat o en un documento debe considerarse comprometido: se rota (se cambia) y se actualiza en cada servicio que lo usa.

## Backend (Render)

### Agentes y Dapta

| Variable | Para qué | Secreta |
|---|---|:---:|
| `DAPTA_API_KEY` | Clave de MCP del workspace de Machea en Dapta | Sí |
| `DAPTA_FLOW_WEBHOOK_URL` | Flow de Dapta que dispara las llamadas | Sí |
| `DAPTA_WHATSAPP_FLOW_URL` | Flow de Dapta que envía la plantilla de seguimiento. Sin él, apagado | Sí |
| `AGENTES_AUTO` | `true` enciende la creación automática de agentes | No |
| `AGENTES_CRM_SECRET` | Secreto compartido con el CRM (24+ caracteres) | Sí |
| `AGENTES_WEBHOOK_URL`, `AGENTES_WEBHOOK_TEXTO_URL` | URL https de los webhooks que llevarán los agentes nuevos | No |
| `MANUELA_WEBHOOK_SECRET`, `TEXTO_WEBHOOK_SECRET`, `CAPTACION_WEBHOOK_SECRET` | Secreto de cada webhook de Dapta (24+) | Sí |
| `CRM_URL` | Dirección del CRM para el aviso de alta (por defecto `https://www.machea.co/crm`) | No |

### Demo, correo y topes

| Variable | Para qué | Secreta |
|---|---|:---:|
| `FRONT_URL` | Origen del front, para armar el enlace de la demo | No |
| `DEMO_SECRET` | Firma de los enlaces de demo | Sí |
| `DEMO_SOLICITUDES_POR_IP_HORA` | Demos por conexión y hora (por defecto 12) | No |
| `SMTP_USER`, `SMTP_PASSWORD` | Cuenta de correo que envía y su contraseña de aplicación | Sí |
| `CORREO_EQUIPO` | A dónde avisa cada demo solicitada | No |
| `LIMITE_TELEFONOS_EXENTOS` | Números del equipo que no se topan, para probar | No |
| `DAPTA_CAPTACION_FLOW_URL` | Flow de Dapta que hace las llamadas de captación de Camila | Sí |
| `CAPTACION_API_KEY` | Clave (24+) para operar la captación desde scripts, cabecera `X-Captacion-Key` | Sí |
| `CAPTACION_LLAMAR_DEMOS` | `true` enciende la llamada de demo de Camila (apagada por defecto) | No |
| `LLAMADA_INMEDIATA_CON_AUTORIZACION` | `1` deja que Manuela llame **ya**, también fuera del horario, a quien marcó la casilla aparte «llámame ahora». Apagada por defecto; encender solo con el visto bueno de legal y la migración `20261223120000` aplicada | No |
| `CAPTACION_LLAMADAS_DIA` | Tope diario de llamadas de captación (por defecto 60) | No |

### Machi, el asistente de la página

| Variable | Para qué | Secreta |
|---|---|:---:|
| `GROQ_API_KEY` | Clave de Groq (plan gratis). Con ella Machi responde lo que no está en su lista de temas; sin ninguna clave, ofrece escribirle al equipo | Sí |
| `GEMINI_API_KEY` | Respaldo opcional cuando Groq falla o se agota. En su plan gratis, Google usa el texto para mejorar sus productos | Sí |
| `GROQ_MODELO` | Modelo de Groq (por defecto `openai/gpt-oss-120b`). Se cambia si Groq lo retira | No |
| `GEMINI_MODELO` | Modelo de Gemini (por defecto `gemini-3.5-flash-lite`) | No |
| `ASISTENTE_TOPE_DIA` | Preguntas por día que llegan a la IA, entre todos (por defecto 100, el tope gratis de Groq) | No |
| `ASISTENTE_POR_IP_HORA` | Preguntas a la IA por conexión y hora (por defecto 20) | No |

### Cuentas y administración

| Variable | Para qué | Secreta |
|---|---|:---:|
| `DATABASE_URL` | Postgres de las cuentas (Session pooler de Supabase) | Sí |
| `SUPABASE_URL`, `SUPABASE_SERVICE_KEY` | Persistencia de exclusiones y contactos programados | Sí |
| `SUPABASE_ANON_KEY` | Clave pública para que el panel pruebe la base | No |
| `ADMIN_PASSWORD` | Llave de entrada al panel (16+ caracteres). Sin ella, panel apagado | Sí |
| `ADMIN_TOTP_SECRET` | Segundo factor del panel (base32) | Sí |
| `ADMIN_SESION_MINUTOS` | Duración de la sesión (por defecto 60) | No |
| `ORIGENES_ACCESO` | Orígenes extra permitidos para el login | No |

### Meta <span class="badge plan">Planeado</span>

| Variable | Para qué | Secreta |
|---|---|:---:|
| `META_APP_ID` | Identificador de la Meta App de Machea | No |
| `META_APP_SECRET` | Firma de los webhooks y cambio de código por token | Sí |
| `META_VERIFY_TOKEN` | Texto de verificación del webhook (24+) | Sí |
| `META_GRAPH_VERSION` | Versión de la Graph API (ej. `v23.0`; usar la vigente) | No |
| `META_CIFRADO_CLAVE` | Clave para cifrar los tokens de cada empresa en la base | Sí |

## CRM (Vercel, proyecto `machea2`)

| Variable | Para qué | Secreta |
|---|---|:---:|
| `DATABASE_URL` | Postgres del CRM | Sí |
| `AGENTES_CRM_SECRET` | El **mismo** valor del backend; protege `/api/alta` | Sí |
| `MACHEA_API_URL` | Dirección del backend (por defecto `https://machea-api.onrender.com`) | No |
| `ALTA_AVISO_URL` | Webhook https para avisar al equipo cuando una empresa avanza | Sí |
| `CRON_SECRET` | Autoriza al cron que procesa la bandeja (24+) | Sí |
| `FORMULARIOS_SECRETO` | Secreto con el que se firman los formularios públicos y se calcula la clave del webhook de cada empresa. Si no existe usa `AUTH_SECRET`. **Cambiarlo cambia la clave de todas las empresas** | Sí |
| `META_CIFRADO_CLAVE` | Clave para cifrar el token de Meta de cada empresa (16+ caracteres). Si no existe, el CRM usa `AUTH_SECRET`. **Cambiarla invalida los tokens guardados: cada empresa debe pegarlo otra vez** | Sí |
| `META_GRAPH_VERSION` | Versión de la Graph API para la API de Conversiones (por defecto `v23.0`) | No |
| `CRM_SALUD_CLAVE` | Clave opcional del chequeo de salud con detalle | Sí |
| `MACHEA_FRONT_URL`, `CRM_ORIGENES` | Orígenes permitidos para los formularios del quiz | No |

## Cómo rotar un secreto

1. Generar un valor nuevo de 32 caracteres o más.
2. Ponerlo en **todos** los lugares que lo usan (por ejemplo `AGENTES_CRM_SECRET` en Render **y** en Vercel).
3. Redesplegar.
4. Si el secreto vive en una URL de Dapta (`?k=`), cambiarlo también en el webhook de cada agente.
5. Probar el endpoint (debe responder `200` con el valor nuevo y `401` con el viejo).
