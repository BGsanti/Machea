title: Pixel y API de Conversiones
description: Cómo le contamos a Meta qué leads se convirtieron para que optimice los anuncios.

# Pixel y API de Conversiones

<span class="badge ok">Existe hoy</span> en el CRM (necesita las migraciones `0011_meta_pixel` y `0018_eventos_meta`).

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

Cada empresa conecta **su** píxel en **Canales → Meta** (`/crm/canales/meta`, permiso de configurar). Son tres datos y un script:

| Qué | Dónde se saca | Para qué |
|---|---|---|
| **ID del píxel** | Administrador de eventos → el píxel (o *Conectar orígenes de datos → Web* para crearlo) | A qué píxel se le cuenta |
| **Token de acceso** | Ese píxel → *Configuración → API de Conversiones → Generar token de acceso* | Permiso para enviar eventos desde el servidor |
| **Código de prueba** (opcional) | *Probar eventos* → código `TEST…` | Probar sin ensuciar los datos de los anuncios |
| **Script** | El panel lo muestra listo para copiar | Cargar el píxel en su sitio, guardar de qué anuncio viene cada visita y mandar el lead |

El token se guarda **cifrado** (AES-256-GCM, clave `META_CIFRADO_CLAVE` o, si no existe, `AUTH_SECRET`) y nunca vuelve completo al navegador: el panel solo muestra los últimos cuatro caracteres. **Probar** manda un evento de prueba con el código `TEST…`; sin ese código no envía nada. Quien conecta confirma que el aviso de privacidad de su empresa dice que comparte datos con Meta: queda guardado con su nombre y la fecha, y sin eso no se conecta.

### Qué hace el script

El mismo script del [formulario nativo](../senales/formulario-nativo.html) (`/api/captar/{slug}/script.js`) ahora también:

1. **Pregunta y carga el píxel.** Muestra un aviso de cookies con «Rechazar» y «Aceptar»; solo si la persona acepta carga el píxel de la empresa (`fbq('init')` + `PageView`). La respuesta viaja con el lead (`acepta_pixel`): con un «no», el CRM tampoco le cuenta nada a Meta de esa persona. Si el sitio ya tiene el píxel de Meta, no lo duplica: solo agrega el de la empresa si falta. `data-sin-pixel` en la etiqueta lo desactiva.
2. **Guarda de dónde viene la visita**: `utm_source`, `utm_medium`, `utm_campaign`, `utm_content`, `utm_term` y `fbclid`, durante 30 días en el navegador. Si llegó de un anuncio y Meta aún no puso su cookie `_fbc`, la arma con el formato oficial (`fb.1.{tiempo}.{fbclid}`).
3. **Al enviar el formulario con la autorización marcada** crea un `event_id`, dispara `fbq('trackSingle', pixel, 'Lead', {}, { eventID })` y manda ese mismo `event_id`, más `_fbp`, `_fbc` y los `utm_*`, junto con el lead. El servidor usa **el mismo `event_id`**, así que Meta cuenta **un solo** `Lead`.

Un webhook (Zapier, Make, Elementor Pro) puede mandar esos mismos nombres de campo (`event_id`, `fbp`, `fbc`, `utm_*`, `fbclid`) para conservar la atribución.

### Qué eventos se envían y cuándo

De fábrica vienen cinco. La empresa puede apagarlos (menos `Lead`), ponerles valor y **crear los suyos**: elige el momento (el lead cambia de estado o de valoración, se agenda una cita, la oportunidad cambia de etapa), el nombre del evento y cuánto vale. Las reglas viven en `crm.meta_reglas` y su lógica en `crm/src/crm/meta/reglas.ts`.

| Evento | Cuándo | `action_source` | `event_id` |
|---|---|---|---|
| `Lead` | Entra un lead nuevo por un formulario, el formulario de Facebook o la demo de la portada | `website` si se conoce la página; si no, `system_generated` | El del navegador; si no hay, `lead-{id}` |
| `LeadCalificado` | El lead pasa a **Calificado** | `system_generated` | `leadcalificado-{id}` |
| `LeadCaliente` | Su valoración pasa a **Caliente** | `system_generated` | `leadcaliente-{id}` |
| `Schedule` | Se crea una cita ligada al lead | `system_generated` | `schedule-{id}` |
| `Purchase` | La oportunidad de ese lead pasa a **Cerrada ganada**, con su importe en la moneda de la empresa | `system_generated` | `purchase-{oportunidad}` |

En el navegador, el píxel manda además `PageView`, `ViewContent` al ver un proyecto y `Contact` al tocar WhatsApp o el teléfono (solo si el píxel lo puso Machea).

- Cada evento sale **una sola vez por lead**; `Purchase`, una vez por oportunidad aunque se reabra.
- Los leads de formularios de Facebook llevan su `lead_id`, que es lo que Meta usa para la optimización por conversiones de clientes potenciales.
- Los datos personales van con **SHA-256** ya normalizados. `fbp`, `fbc`, la IP y el agente del navegador van sin hash, como pide Meta.
- **Nada de esto puede romper el CRM.** Con Meta caído o el token vencido, el lead se guarda igual, el motivo queda en `crm.meta_envios` y se reintenta solo: con el cron (`CRON_SECRET`) o cuando alguien abre el CRM.

### A quién no se envía

Prospectos en frío, leads de portales que no llenaron un formulario de la empresa, los traídos de otro CRM y quien pidió que no lo contacten. Los que registra el equipo a mano solo van si la empresa marca «Incluir los leads que registra mi equipo».

### Cómo va la señal

La misma pantalla muestra cuántos eventos salieron en 30 días, qué porcentaje de leads lleva teléfono, correo y anuncio, por cuál evento conviene optimizar (Meta recomienda unos 50 casos por semana) y la nota de calidad que da Meta (Dataset Quality API, solo eventos web).

### Conectar con Facebook

Con `META_PIXEL_CONFIG_ID` puesto en Vercel aparece «Elegir con Facebook»: la persona entra, elige su cuenta publicitaria y un píxel, o crea uno. El permiso se borra al terminar. Necesita la app de Meta de Machea con acceso avanzado a `ads_management`; no se ha probado contra Meta real.

### La portada de Machea

`/crm/api/visita.js?sitio=machea` (`crm/src/crm/meta/sitio.ts`) va en la portada y en la página del webinar. Lleva el píxel de la empresa interna de Machea, hace la misma pregunta de cookies, suma a la solicitud de demo de qué anuncio vino la persona y manda `Lead` con el mismo `event_id` que el servidor. Mientras el píxel no esté conectado no pregunta ni mide nada. El servidor solo avisa de una demo si hubo un «sí».

### Lo que falta

- **Anuncios de clic a WhatsApp:** Meta necesita el `ctwa_clid` del mensaje y Dapta no lo entrega. Sin él no se puede atribuir el chat al anuncio.
- La inscripción al webinar manda `Lead` solo desde el navegador (si aceptó), no desde el servidor.
