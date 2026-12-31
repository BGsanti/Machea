# Conexiones: Facebook, otros CRMs y Claude

Pantalla **Conexiones** del CRM (`/crm/conexiones`). Tres cosas: leads de Facebook con un botón, contactos de otro CRM y Claude.

## Para encenderlo en producción

1. **Migración 0013** (`drizzle/0013_conexiones.sql`), con `pnpm db:migrar`, y después `select crm.cerrar_tablas();`. Antes de desplegar: sin ella el CRM muestra «Estamos actualizando».
2. **`META_CIFRADO_CLAVE`** en el proyecto `machea2` de Vercel. Sin ella no se puede conectar nada.
3. **Reescrituras `/.well-known/…` del sitio** (`frontend/vercel.json`): Claude busca ahí cómo pedir permiso. Van con el despliegue del sitio, no con el del CRM.
4. **Facebook**: la app de Meta (abajo). Mientras tanto el botón no aparece y la tarjeta ofrece subir el CSV.

## La app de Meta (una sola, de Machea)

Las empresas clientes no crean nada: tocan «Conectar Facebook», eligen sus páginas y vuelven.

1. En developers.facebook.com, crear una app de tipo Empresa, ligada al portafolio comercial de Machea **verificado**.
2. Agregar «Inicio de sesión con Facebook para empresas» y crear una configuración con token de usuario y estos permisos: `pages_show_list`, `pages_read_engagement`, `pages_manage_metadata`, `leads_retrieval`, `pages_manage_ads`, `ads_management`.
3. URI de redirección: `https://www.machea.co/crm/api/facebook/volver`.
4. Webhooks → Page → campo `leadgen`. Dirección: `https://www.machea.co/crm/api/facebook/webhook`. Token: el de `META_WEBHOOK_VERIFY_TOKEN`.
5. Pedir acceso avanzado (revisión de la app) para esos permisos. Antes de la aprobación solo funciona con personas que tengan un rol en la app.
6. En Vercel (`machea2`): `META_APP_ID`, `META_APP_SECRET`, `META_LOGIN_CONFIG_ID`, `META_WEBHOOK_VERIFY_TOKEN`.
7. Para elegir el píxel con un botón (Canales → Meta): otra configuración de inicio de sesión con `ads_management` y `business_management`, y su id en `META_PIXEL_CONFIG_ID`. Sin ella, la empresa pega el ID y el token a mano.

## Otros CRMs

| CRM | Cómo entra |
|---|---|
| Wasi, HubSpot, Kommo, Pipedrive, GoHighLevel, Zoho CRM, Bitrix24 | Se pega una clave de solo lectura; se ve una muestra; se confirma. Luego cada 6 horas. |
| Sinco, SmartHome, Domus, Salesforce y cualquier otro | Excel o CSV |

- Solo se lee. Nunca se escribe ni se borra en el otro CRM.
- Quien ya está (mismo teléfono o correo) no se repite: se completa lo que tenía vacío.
- Entran como «Contactado», con su fecha original. No crean tareas, no corren flujos, no van a Meta, no cuentan para el tiempo de respuesta.
- **No gastan los 30 leads de la prueba gratis** (decidido el 24 de diciembre de 2026). Con la prueba vencida sí dejan de entrar.
- Quien conecta declara que esas personas autorizaron el contacto. Queda guardado con su nombre y la fecha.

## Reactivar

`/crm/conexiones/reactivar` convierte leads que nadie toca hace 30, 90, 180 o 365 días en **tareas de llamada para el equipo**, sin domingos ni festivos. Nadie llama solo. Las llamadas automáticas a bases viejas esperan el visto bueno legal (Ley 1581, Ley 2300, RNE).

## Claude (MCP)

- Dirección: `https://www.machea.co/crm/api/mcp`. El botón abre Claude con el conector ya lleno.
- OAuth 2.1 con PKCE. Cada persona conecta el suyo y ve lo mismo que en el CRM: un asesor, solo sus leads.
- Diez herramientas: seis de lectura y cuatro que escriben (crear lead, actualizar lead, crear tarea, agendar cita). Ninguna borra, llama ni manda mensajes. Escribir se permite aparte.
- Queda registro de cada uso en `crm.mcp_acciones` (quién, qué herramienta, sobre qué lead; no el texto).
- «Quitar» en Conexiones corta el acceso de una vez. Desactivar a una persona del equipo también.
- Para aparecer en el directorio público de conectores de Claude hay que enviar una solicitud aparte. No hace falta para usarlo.
