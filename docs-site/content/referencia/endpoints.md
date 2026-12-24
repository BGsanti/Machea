title: Referencia de endpoints
description: Todos los endpoints de Machea, existentes y planeados, con su autenticación.

# Referencia de endpoints

Hay dos servicios con dominios distintos:

| Servicio | Base URL | Dónde corre |
|---|---|---|
| **Backend (API)** | `https://machea-api.onrender.com` | Render |
| **CRM y quiz** | `https://www.machea.co/crm` | Vercel |

## Backend (API)

### Públicos

| Método | Ruta | Para qué | Auth | Estado |
|---|---|---|---|---|
| GET | `/api/health` | ¿Está vivo? | Ninguna | <span class="badge ok">Hoy</span> |
| POST | `/api/demo/solicitar` | Pedir una demo con la marca de la empresa | Señuelo + topes | <span class="badge ok">Hoy</span> |
| POST | `/api/marca/leer` | Leer nombre y colores de un sitio | Señuelo + topes | <span class="badge ok">Hoy</span> |
| POST | `/api/llamar` | Pedir una llamada de Manuela | Topes + horario legal | <span class="badge ok">Hoy</span> |
| GET | `/api/llamar/resultado` | Resultado de una llamada pedida | — | <span class="badge ok">Hoy</span> |
| POST | `/api/recomendar` | Recomendar proyectos según el perfil | — | <span class="badge ok">Hoy</span> |

### Webhooks entrantes

| Método | Ruta | Quién llama | Auth | Estado |
|---|---|---|---|---|
| POST | `/webhooks/dapta/resultado` | Manuela (voz) | `?k=` = `MANUELA_WEBHOOK_SECRET` | <span class="badge ok">Hoy</span> |
| POST | `/webhooks/dapta/texto?agente=` | Agentes de texto | `?k=` = `TEXTO_WEBHOOK_SECRET` | <span class="badge ok">Hoy</span> |
| POST | `/webhooks/dapta/captacion` | Camila (voz B2B) | `?k=` = `CAPTACION_WEBHOOK_SECRET` | <span class="badge ok">Hoy</span> |
| GET/POST | `/webhooks/meta/whatsapp` | Meta (WhatsApp) | `hub.verify_token` + firma | <span class="badge plan">Planeado</span> |
| POST | `/webhooks/meta/leadgen` | Meta (Lead Ads) | Firma | <span class="badge plan">Planeado</span> |
| POST | `/webhooks/meta/mensajes` | Meta (Instagram, Messenger) | Firma | <span class="badge plan">Planeado</span> |

### Internos (servicio a servicio)

| Método | Ruta | Para qué | Auth | Estado |
|---|---|---|---|---|
| POST | `/api/agentes/aprovisionar` | Crear los agentes de una empresa | `X-Machea-Secreto` | <span class="badge ok">Hoy</span> |
| POST | `/api/captacion/importar`, `/llamar`, `/cola` | Operar la captación B2B de Camila | Sesión del panel o `X-Captacion-Key` | <span class="badge ok">Hoy</span> |
| GET | `/api/captacion/prospectos`, `/citas`, `/resumen` | Consultar la captación | Sesión del panel o `X-Captacion-Key` | <span class="badge ok">Hoy</span> |
| POST | `/api/captacion/demo` | Demo de Camila para un prospecto | Señuelo + topes; apagada por defecto | <span class="badge ok">Hoy</span> |
| POST | `/api/programados/cola` | Procesar los contactos aplazados fuera de horario | Sesión del panel o `X-Captacion-Key` | <span class="badge ok">Hoy</span> |
| POST | `/api/servicio/recomendar`, `/llamar` | Versión del servicio para integraciones | Clave de servicio | <span class="badge ok">Hoy</span> |

### Cuentas y administración

| Método | Ruta | Para qué |
|---|---|---|
| POST | `/api/cuentas` | Registrar una empresa |
| POST | `/api/cuentas/confirmar` | Confirmar el correo |
| POST/GET/DELETE | `/api/sesion` | Iniciar, consultar y cerrar sesión |
| POST | `/api/clave/recuperar` y `/api/clave` | Recuperar la clave |
| POST | `/api/admin/login`, `/api/admin/logout` | Entrar al panel de administración |
| GET | `/api/admin/estado` | Estado general del sistema |
| GET | `/api/admin/cuentas`; POST `/{id}/aprobar` y `/rechazar` | Aprobar o rechazar empresas |

!!! note "Fuente de verdad"
    La lista exacta sale del código: cada módulo de `backend/api/` declara su prefijo (`APIRouter(prefix=…)`). Si una ruta cambia, se actualiza aquí en el mismo PR.

## CRM y quiz

| Método | Ruta | Para qué | Auth | Estado |
|---|---|---|---|---|
| GET | `/crm/api/quiz/{slug}/formulario.js` | Formulario de la empresa como script | Pública | <span class="badge ok">Hoy</span> |
| POST | `/crm/api/quiz/{slug}/recomendar` | Matches para unas respuestas | Mismo origen + topes | <span class="badge ok">Hoy</span> |
| POST | `/crm/api/quiz/{slug}/leads` | Guardar el lead de la empresa | Mismo origen + topes + autorización | <span class="badge ok">Hoy</span> |
| POST | `/crm/api/quiz/{slug}/llamar` | Pedir que Manuela llame a esa persona | Mismo origen + topes | <span class="badge ok">Hoy</span> |
| GET | `/crm/api/captar/{slug}/script.js` | Script que se pega en el sitio de la empresa (captación + píxel de Meta si lo conectó) | Pública | <span class="badge ok">Hoy</span> |
| POST | `/crm/api/captar/{slug}` | Lead del formulario nativo de la empresa (script o webhook) | Autorización + topes; webhook con clave | <span class="badge ok">Hoy</span> |
| POST | `/crm/api/alta` | Cambiar un paso del estado de alta | `x-machea-secreto` | <span class="badge ok">Hoy</span> |
| POST | `/crm/api/cron/bandeja` | Procesar la bandeja de leads de todas las empresas | `Authorization: Bearer CRON_SECRET` | <span class="badge ok">Hoy</span> |
| GET | `/crm/api/salud` | Chequeo de salud para el monitor | Opcional `x-salud-clave` | <span class="badge ok">Hoy</span> |
| GET | `/crm/api/grabacion/{llamada}` | Escuchar la grabación de una llamada | Sesión | <span class="badge ok">Hoy</span> |
| GET | `/crm/api/catalogo/plantilla` | Descargar la plantilla del catálogo de proyectos | Sesión | <span class="badge ok">Hoy</span> |
| GET | `/crm/api/marca/{slug}/logo` | Logo de la empresa | Pública | <span class="badge ok">Hoy</span> |

### Integraciones planeadas del CRM

| Método | Ruta | Para qué | Estado |
|---|---|---|---|
| POST | `/crm/api/meta/conectar` | Terminar el flujo de Embedded Signup | <span class="badge plan">Planeado</span> |
| POST | `/crm/api/integraciones/meta` | Guardar la página y el pixel de la empresa | <span class="badge plan">Planeado</span> |

## Códigos de respuesta comunes

| Código | Significa |
|---|---|
| `200`, `202` | Aplicado o aceptado |
| `400` | Datos inválidos |
| `401` | Falta la clave o es incorrecta |
| `403` | Origen no permitido, o formulario de demostración |
| `404` | No existe — o la ruta está apagada por falta de su secreto |
| `413` | Cuerpo demasiado grande |
| `422` | Datos con forma inválida |
| `429` | Demasiados pedidos: reintentar más tarde |
| `503` | Falta una variable de configuración o una conexión |

!!! note "El `404` que significa «apagado»"
    Varios webhooks responden `404` cuando su secreto no está configurado, para no revelar que existen. Si un webhook «no existe» en producción, revisa primero su variable en Render.
