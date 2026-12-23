title: Instagram y Messenger
description: Mensajes directos de Instagram y Messenger como fuente de leads.

# Instagram y Messenger

<span class="badge plan">Planeado</span> (segunda fase, después de WhatsApp y Lead Ads)

Muchos compradores escriben por mensaje directo de Instagram o Facebook después de ver un anuncio o una publicación del proyecto. Esas conversaciones también son leads, y llegan por el mismo mecanismo de webhooks que usa WhatsApp.

## Qué se reutiliza

| Pieza | Igual que WhatsApp |
|---|---|
| Verificación del webhook (`hub.challenge`) | Sí |
| Firma `X-Hub-Signature-256` con el App Secret | Sí |
| Responder 200 rápido y procesar después | Sí |
| Idempotencia por el ID del mensaje | Sí |

## Qué cambia

- El campo `object` del evento es `instagram` o `page` (Messenger), no `whatsapp_business_account`.
- El identificador de la persona es un **ID con alcance de la página o la cuenta** (PSID, IGSID), **no un teléfono**. No hay forma de obtener el celular a partir de él.
- Por eso el primer objetivo del agente en estos canales es **pedir el celular** («¿Me compartes tu WhatsApp para enviarte la ficha?») y, con la autorización de la persona, pasar la conversación a WhatsApp o a una llamada.
- Hay también una ventana de respuesta; fuera de ella solo se puede responder con etiquetas o mensajes específicos. Se revisa la política vigente antes de construirlo.

## Cómo se conectaría

La empresa conecta su página de Facebook y su cuenta de Instagram profesional desde el mismo botón **Conectar Facebook e Instagram** del CRM que usa Lead Ads (ver [Meta Lead Ads](lead-ads.html)). Los permisos adicionales se agregan al App Review.

Un único endpoint recibirá ambos orígenes:

```text
POST /webhooks/meta/mensajes     (Instagram y Messenger)
```

## Decisión pendiente

Hasta tener WhatsApp y Lead Ads funcionando, **no se construye**. Si un cliente lo pide antes, la salida inmediata es atender esos mensajes desde la bandeja de Instagram o Facebook y registrar el lead a mano en el CRM.

## Fuente oficial

- [Webhooks de la Messenger Platform](https://developers.facebook.com/documentation/business-messaging/messenger-platform/webhooks)
