title: Pixel y API de Conversiones
description: Cómo le contamos a Meta qué leads se convirtieron para que optimice los anuncios.

# Pixel y API de Conversiones

<span class="badge plan">Planeado</span>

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
