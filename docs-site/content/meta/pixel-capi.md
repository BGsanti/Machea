title: Pixel y API de Conversiones
description: Cómo le contamos a Meta qué leads se convirtieron para que optimice los anuncios.

# Pixel y API de Conversiones

<span class="badge ok">Existe hoy</span> en el CRM (necesita la migración `0011_meta_pixel`).

Meta optimiza los anuncios de una empresa según los eventos que recibe: `Lead` (dejó sus datos), `Schedule` (agendó una visita), `Purchase` (compró). Para que esa señal sea confiable y no se pierda por bloqueadores de anuncios, se envía **dos veces**: desde el navegador (**Pixel**) y desde el servidor (**API de Conversiones**, *CAPI*), y Meta las une.

!!! note "Por qué importa para Machea"
    Lo que hace Machea (perfilar y agendar) produce información valiosa que el anunciante no tiene: **quién es un lead caliente y quién agendó**. Enviarla de vuelta a Meta le enseña al algoritmo a buscar más gente como esa. Es uno de los argumentos de venta más fuertes del producto.

## Las dos mitades

| | **Pixel** (navegador) | **API de Conversiones** (servidor) |
|---|---|---|
| Dónde corre | En la página de la empresa | En nuestro backend o CRM |
| Qué dispara | Evento al enviar el formulario | Evento al crear el lead y al cambiar su etapa |
| Se bloquea con adblock | Sí | No |
| Datos | Cookies `_fbp` y `_fbc` | Teléfono y correo **con hash** |

## Pixel: en el formulario

En el formulario o la landing de la empresa, al enviarse con éxito:

```javascript
// eventID único por envío: es lo que permite deduplicar con el servidor
const eventID = crypto.randomUUID();
fbq('track', 'Lead', {}, { eventID });
// ...y se manda el mismo eventID junto con el lead al CRM
fetch('/crm/api/quiz/' + slug + '/leads', { method: 'POST', body: JSON.stringify({ ...datos, eventId: eventID }) });
```

## API de Conversiones: desde el servidor

```text
POST https://graph.facebook.com/v{VERSION}/{PIXEL_ID}/events?access_token={TOKEN}
```

```json
{
  "data": [{
    "event_name": "Lead",
    "event_time": 1798000000,
    "event_id": "6f1c…",
    "action_source": "website",
    "event_source_url": "https://www.machea.co/experiencia/?f=mi-inmobiliaria",
    "user_data": {
      "ph": ["<sha256 del teléfono normalizado>"],
      "em": ["<sha256 del correo en minúsculas>"],
      "fbc": "fb.1.1798000000.AbC…",
      "fbp": "fb.1.1798000000.1234567890",
      "client_ip_address": "…",
      "client_user_agent": "…"
    }
  }]
}
```

Reglas que dicta Meta:

- **Deduplicación:** Meta une un evento del Pixel y uno del servidor si traen el mismo `event_id` **y** el mismo `event_name`, dentro de las 48 horas.
- **Hash:** teléfono, correo y demás datos personales se envían con **SHA-256**, ya normalizados (correo en minúsculas y sin espacios; teléfono solo dígitos con código de país). Nunca se envían en claro.
- **Antigüedad:** `event_time` puede ser de hasta 7 días atrás. Si alguno supera ese plazo, la solicitud entera falla.
- **Prueba:** los eventos aparecen en el Administrador de eventos → **Probar eventos**.

```python
import hashlib

def sha256(valor: str) -> str:
    return hashlib.sha256(valor.encode()).hexdigest()

def usuario_meta(lead):
    telefono = "".join(c for c in lead.telefono if c.isdigit())        # 573001234567
    return {"ph": [sha256(telefono)], "em": [sha256(lead.correo.strip().lower())] if lead.correo else []}
```

## Qué eventos enviaremos

| Momento en el CRM | Evento a Meta | Por qué |
|---|---|---|
| Se crea el lead | `Lead` | El básico |
| Manuela lo califica caliente | `Lead` con valor alto (o evento personalizado `LeadCaliente`) | Para que Meta busque más así |
| Se agenda una visita | `Schedule` | Intención fuerte |
| Se cierra la venta | `Purchase` con el valor | Optimizar por ventas reales |

## Atribución: capturar de dónde viene el lead

Para unir un lead con su anuncio, el formulario debe guardar lo que trae la URL y las cookies cuando la persona llega:

- `utm_source`, `utm_medium`, `utm_campaign`, `utm_content` (la landing de Machea ya lee los `utm_*`).
- `fbclid`, el identificador del clic de Facebook; con él se arma la cookie `_fbc`.
- Las cookies `_fbp` y `_fbc`.

Todo se guarda como `atribucion` del lead (ver [el contrato del lead](../arquitectura.html)).

## Configuración por empresa

Cada empresa tiene su propio Pixel y su propio token de la API de Conversiones. Se guardan en su configuración, cifrados:

| Campo | Dónde se obtiene |
|---|---|
| ID del Pixel (dataset) | Administrador de eventos de la empresa |
| Token de acceso de CAPI | Administrador de eventos → Configuración → Generar token |

## Fuente oficial

- [Deduplicar eventos del Pixel y de CAPI](https://developers.facebook.com/documentation/ads-commerce/conversions-api/deduplicate-pixel-and-server-events)
- [Parámetros del evento de servidor](https://developers.facebook.com/documentation/ads-commerce/conversions-api/parameters/server-event)
- [Implementación de principio a fin](https://developers.facebook.com/documentation/ads-commerce/conversions-api/guides/end-to-end-implementation)


## Cómo quedó armado en el CRM

Cada empresa conecta **su** píxel en **Configuración → Meta: píxel y API de conversiones** (solo el dueño de la cuenta). Son tres datos y un script:

| Qué | Dónde se saca | Para qué |
|---|---|---|
| **ID del píxel** | Administrador de eventos → el píxel (o *Conectar orígenes de datos → Web* para crearlo) | A qué píxel se le cuenta |
| **Token de acceso** | Ese píxel → *Configuración → API de Conversiones → Generar token de acceso* | Permiso para enviar eventos desde el servidor |
| **Código de prueba** (opcional) | *Probar eventos* → código `TEST…` | Probar sin ensuciar los datos de los anuncios |
| **Script** | El panel lo muestra listo para copiar | Cargar el píxel en su sitio, guardar de qué anuncio viene cada visita y mandar el lead |

El token se guarda **cifrado** (AES-256-GCM, clave `META_CIFRADO_CLAVE` o, si no existe, `AUTH_SECRET`) y nunca vuelve completo al navegador: el panel solo muestra los últimos cuatro caracteres. **Probar conexión** manda un `Lead` de prueba con el código `TEST…`; sin ese código no envía nada.

### Qué hace el script

El mismo script del [formulario nativo](../senales/formulario-nativo.html) (`/api/captar/{slug}/script.js`) ahora también:

1. **Carga el píxel** de la empresa si su sitio aún no lo tiene (`fbq('init')` + `PageView`). Si el sitio ya tiene el píxel de Meta, no lo duplica: solo agrega el de la empresa si falta. `data-sin-pixel` en la etiqueta lo desactiva.
2. **Guarda de dónde viene la visita**: `utm_source`, `utm_medium`, `utm_campaign`, `utm_content`, `utm_term` y `fbclid`, durante 30 días en el navegador. Si llegó de un anuncio y Meta aún no puso su cookie `_fbc`, la arma con el formato oficial (`fb.1.{tiempo}.{fbclid}`).
3. **Al enviar el formulario con la autorización marcada** crea un `event_id`, dispara `fbq('trackSingle', pixel, 'Lead', {}, { eventID })` y manda ese mismo `event_id`, más `_fbp`, `_fbc` y los `utm_*`, junto con el lead. El servidor usa **el mismo `event_id`**, así que Meta cuenta **un solo** `Lead`.

Un webhook (Zapier, Make, Elementor Pro) puede mandar esos mismos nombres de campo (`event_id`, `fbp`, `fbc`, `utm_*`, `fbclid`) para conservar la atribución.

### Qué eventos se envían y cuándo

| Evento | Cuándo | `action_source` | `event_id` |
|---|---|---|---|
| `Lead` | Entra un lead nuevo por un formulario (no si la misma persona vuelve a escribir) | `website` si se conoce la página; si no, `system_generated` | El del navegador; si no hay, `lead-{id}` |
| `LeadCalificado` | El lead pasa a **Calificado** | `system_generated` | `leadcalificado-{id}` |
| `LeadCaliente` | Su valoración pasa a **Caliente** (la pone la llamada de Manuela) | `system_generated` | `leadcaliente-{id}` |
| `Schedule` | Se crea una cita ligada al lead (a mano o por la llamada de Manuela) | `system_generated` | `schedule-{id}` |
| `Purchase` | La oportunidad nacida de ese lead pasa a **Cerrada ganada**, con su importe en COP | `system_generated` | `purchase-{id}` |

- Cada evento sale **una sola vez por lead** (salvo `Purchase`). Si Meta lo rechazó, no cuenta como enviado y se puede reintentar.
- Todo dato personal va con **SHA-256** ya normalizado: teléfono con `57`, correo en minúsculas, nombre y apellido sin acentos, ciudad sin espacios, país `co`, y el id del lead como `external_id`. `fbp`, `fbc`, la IP y el agente del navegador van sin hash, como pide Meta.
- Si un evento tiene más de 7 días se acerca al límite en vez de hacer fallar toda la solicitud.
- **Nada de esto puede romper el CRM.** Sin conexión, sin internet, con Meta caído o con el token vencido, el lead se guarda igual y el motivo queda en la bitácora (`crm.meta_envios`, visible en el panel como «Últimos envíos»).
- Los errores de Meta se explican en español sin repetir el token: 190 (token vencido), 100/803 (píxel inexistente o sin permiso), 200/10 (sin permiso), 4/17/32 (límite de solicitudes).

### Crear el píxel automáticamente

`crearPixelEnCuenta()` (`crm/src/crm/meta/capi.ts`) crea el píxel con `POST /act_{cuenta}/adspixels` y está probado, pero **no se ofrece en el panel todavía**: necesita un token con permiso `ads_management` sobre la cuenta publicitaria de la empresa. Ese token solo se obtiene con **«Iniciar sesión con Facebook»** desde una app de Machea con *acceso avanzado* a `ads_management` (revisión de la app de Meta y verificación del negocio) o con un usuario del sistema del Business Manager de la empresa. Mientras tanto, la empresa copia el ID y el token en dos minutos desde el Administrador de eventos.

### Lo que falta

- Enviar la IP y el agente del navegador en los eventos que siguen al primero (hoy solo el agente, que se guarda con el lead).
- Lead Ads de Facebook (ver [Lead Ads](lead-ads.html)) y la atribución del formulario de match de `/experiencia`.
- «Iniciar sesión con Facebook» para crear el píxel y el token sin pasos manuales.
