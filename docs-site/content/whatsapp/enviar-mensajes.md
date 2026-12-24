title: Enviar mensajes y plantillas
description: Cómo se envía un mensaje por la Cloud API: texto libre, plantillas y reglas del horario legal.

# Enviar mensajes y plantillas

<span class="badge plan">Planeado</span> (hoy el envío lo hace el agente de texto dentro de Dapta)

Todo envío es un `POST` al endpoint de mensajes del número de la empresa:

```text
POST https://graph.facebook.com/v{VERSION}/{PHONE_NUMBER_ID}/messages
Authorization: Bearer {TOKEN_DE_LA_EMPRESA}
Content-Type: application/json
```

El `PHONE_NUMBER_ID` y el token salen de la tabla de canales de la empresa (ver [Conectar el WhatsApp de una empresa](conectar-empresa.html)).

## Mensaje libre (dentro de la ventana de 24 horas)

```json
{
  "messaging_product": "whatsapp",
  "recipient_type": "individual",
  "to": "573009876543",
  "type": "text",
  "text": { "preview_url": false, "body": "Claro Ana, te cuento del proyecto…" }
}
```

Solo funciona si la persona escribió en las últimas 24 horas. Si no, Meta rechaza el envío con un error.

## Plantilla (para escribir primero)

```json
{
  "messaging_product": "whatsapp",
  "to": "573009876543",
  "type": "template",
  "template": {
    "name": "bienvenida_lead",
    "language": { "code": "es_CO" },
    "components": [
      { "type": "body", "parameters": [
        { "type": "text", "text": "Ana" },
        { "type": "text", "text": "Torres del Parque" }
      ] }
    ]
  }
}
```

Los parámetros del cuerpo reemplazan `{{1}}`, `{{2}}`… del texto aprobado. Si la plantilla tiene botones con variables, van como un componente `button` con su `sub_type` e `index`. Revisa la [referencia de Meta](https://developers.facebook.com/docs/whatsapp/cloud-api/reference/messages/) para el esquema completo de componentes.

La respuesta trae el `id` del mensaje (`wamid…`), que luego llega en los estados del webhook:

```json
{ "messaging_product": "whatsapp", "contacts": [{ "input": "573009876543", "wa_id": "573009876543" }],
  "messages": [{ "id": "wamid.HBgM…" }] }
```

## Las plantillas de Machea

Cada empresa tiene su propio set, creado en **su** WABA, con su nombre de marca.

<span class="badge ok">Existe hoy</span> El seguimiento después de una llamada de Manuela usa **tres casos**, cada uno con su plantilla (ver [Webhooks de Dapta](../agentes/webhooks-dapta.html)):

| Caso | Cuándo se usa |
|---|---|
| `no_contesto` | La persona no contestó la llamada |
| `colgo` | Contestó pero colgó sin llegar a calificar |
| `completa` | La llamada salió bien: se deja el resumen y la ficha por escrito |

<span class="badge plan">Planeado</span> Set propuesto para el modo B (los nombres son una propuesta, no están aprobados en Meta):

| Plantilla | Categoría probable | Cuándo se usa |
|---|---|---|
| `bienvenida_lead` | Marketing | Primer contacto cuando llega un lead nuevo |
| `recordatorio_cita` | Utilidad | Recordar una visita agendada |
| `cita_confirmada` | Utilidad | Confirmar la cita con la ficha del proyecto |

!!! note "Aprobación"
    Meta revisa cada plantilla (de minutos a días). Si la rechaza, llega por el webhook `message_template_status_update` con el motivo. Una plantilla rechazada no se puede enviar; hay que corregirla y volverla a crear. Por eso el paso **Plantillas** del estado de alta lo cierra Machea, no la empresa.

## Antes de enviar: las tres comprobaciones

Ningún envío sale sin pasar estas tres reglas, en este orden:

1. **¿Tiene autorización?** Solo se escribe a quien aceptó el tratamiento de sus datos y el contacto comercial.
2. **¿Está en el horario legal?** Ley 2300 de 2023: lunes a viernes 7:00–19:00, sábados 8:00–15:00, nunca domingos ni festivos. La regla ya está implementada en `backend/api/horario.py` y la usan Camila, Manuela y el seguimiento por WhatsApp. Camila usa un horario más estricto a propósito.
3. **¿Está dentro de la ventana o es plantilla?** Si pasaron más de 24 horas desde el último mensaje de la persona, solo plantilla.

```python
def puede_enviar(lead, ahora) -> tuple[bool, str]:
    if not lead.autorizo_contacto:
        return False, "sin autorización"
    if not horario.permitido(ahora):                     # api/horario.py
        return False, "fuera del horario de la Ley 2300"
    if ahora - lead.ultimo_mensaje_entrante > timedelta(hours=24):
        return True, "solo plantilla"
    return True, "mensaje libre"
```

## Reintentos y errores

| Situación | Qué hacer |
|---|---|
| Error 4xx de Meta (número inválido, plantilla rechazada) | No reintentar; marcar el envío como fallido y avisar |
| Error 5xx o de red | Reintentar con espera creciente (1 min, 5 min, 30 min), máximo 3 veces |
| Estado `failed` en el webhook | Leer `errors[0].code`; si es «fuera de ventana», cambiar a plantilla |
| Calidad del número en `RED` | Frenar los envíos de marketing a esa empresa y avisar al equipo |

Un número cuya calidad cae (por bloqueos o denuncias) puede perder capacidad de envío. Por eso la regla es escribir **poco, a quien dio permiso y en horario**.
