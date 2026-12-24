title: Recibir mensajes (webhooks)
description: Cómo Meta nos avisa de mensajes y estados, cómo se verifica y cómo lo procesamos.

# Recibir mensajes (webhooks)

<span class="badge plan">Planeado</span>

Un **webhook** es una URL nuestra a la que Meta hace un `POST` cada vez que pasa algo: llegó un mensaje, un mensaje se entregó o se leyó, falló un envío, cambió la calidad del número. Machea tendrá **un solo endpoint** para todas las empresas:

```text
https://machea-api.onrender.com/webhooks/meta/whatsapp
```

## 1. Verificación (una vez, al configurarlo)

Al guardar la URL en el panel de Meta, Meta hace un `GET` con tres parámetros. Hay que responder con el valor de `hub.challenge` **solo si** el token coincide.

| Parámetro | Qué trae |
|---|---|
| `hub.mode` | Siempre `subscribe` |
| `hub.verify_token` | El texto secreto que tú escribiste en el panel de Meta |
| `hub.challenge` | Un número que hay que devolver tal cual |

```python
import hmac, os
from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import PlainTextResponse

router = APIRouter()

@router.get("/webhooks/meta/whatsapp")
def verificar(request: Request):
    q = request.query_params
    esperado = os.environ.get("META_VERIFY_TOKEN", "")
    if len(esperado) < 24:
        raise HTTPException(404, "No disponible")           # sin configurar: la ruta no existe
    if q.get("hub.mode") == "subscribe" and hmac.compare_digest(q.get("hub.verify_token", ""), esperado):
        return PlainTextResponse(q.get("hub.challenge", ""))  # 200 con el challenge, en texto plano
    raise HTTPException(403, "Token inválido")
```

## 2. Firma (en cada mensaje)

Cada `POST` de Meta trae la cabecera `X-Hub-Signature-256: sha256=<hash>`. Es un **HMAC-SHA256 del cuerpo exacto**, calculado con el *App Secret* de nuestra Meta App. Si no coincide, no es Meta: se descarta.

!!! warning "Se firma el cuerpo crudo"
    Hay que calcular el hash sobre los **bytes tal como llegaron**, antes de convertir a JSON. Si se parsea y se vuelve a serializar, el hash cambia y la verificación falla. Es el error más común.

```python
import hashlib, hmac, os

def firma_valida(cuerpo_crudo: bytes, cabecera: str | None) -> bool:
    secreto = os.environ.get("META_APP_SECRET", "").encode()
    if not secreto or not cabecera or not cabecera.startswith("sha256="):
        return False
    esperado = hmac.new(secreto, cuerpo_crudo, hashlib.sha256).hexdigest()
    return hmac.compare_digest(esperado, cabecera.removeprefix("sha256="))
```

## 3. Recibir y responder rápido

La regla: **responder 200 de inmediato y procesar después**. Si tardamos o respondemos con error, Meta reintenta durante un tiempo y podemos recibir el mismo evento varias veces.

```python
@router.post("/webhooks/meta/whatsapp")
async def recibir(request: Request, tareas: BackgroundTasks):
    crudo = await request.body()
    if not firma_valida(crudo, request.headers.get("x-hub-signature-256")):
        raise HTTPException(401, "Firma inválida")
    cuerpo = json.loads(crudo)
    tareas.add_task(procesar_whatsapp, cuerpo)        # trabajo pesado fuera de la respuesta
    return {"status": "ok"}
```

## 4. Qué trae un evento

Forma resumida de un mensaje entrante (la referencia completa está en la documentación de Meta):

```json
{
  "object": "whatsapp_business_account",
  "entry": [{
    "id": "<WABA_ID>",
    "changes": [{
      "field": "messages",
      "value": {
        "messaging_product": "whatsapp",
        "metadata": { "display_phone_number": "573001234567", "phone_number_id": "<PHONE_NUMBER_ID>" },
        "contacts": [{ "profile": { "name": "Ana" }, "wa_id": "573009876543" }],
        "messages": [{
          "from": "573009876543",
          "id": "wamid.HBgM…",
          "timestamp": "1798000000",
          "type": "text",
          "text": { "body": "Hola, quiero info del proyecto" }
        }]
      }
    }]
  }]
}
```

El mismo campo `messages` también trae los **estados** de nuestros envíos, en una lista `statuses`:

```json
{ "statuses": [{ "id": "wamid.HBgM…", "status": "delivered", "timestamp": "1798000100", "recipient_id": "573009876543" }] }
```

| `status` | Significa |
|---|---|
| `sent` | Meta lo aceptó y lo envió |
| `delivered` | Llegó al teléfono |
| `read` | La persona lo abrió |
| `failed` | Falló; trae `errors` con el código y el motivo |

Otros campos que conviene suscribir: `message_template_status_update` (aprobación o rechazo de una plantilla) y `phone_number_quality_update` (calidad del número).

## 5. Procesar sin duplicar

Meta puede entregar el **mismo evento más de una vez**. El procesamiento debe ser **idempotente**:

1. Se guarda el `id` del mensaje (`wamid…`) con una restricción de unicidad.
2. Si ya existe, se ignora.
3. Se busca la empresa por `metadata.phone_number_id` (ver [Arquitectura](../arquitectura.html)).
4. Se busca o crea el lead por el teléfono `wa_id`.
5. Se entrega el mensaje al agente de texto; la respuesta se envía por la Cloud API.

```python
def procesar_whatsapp(cuerpo: dict):
    for entrada in cuerpo.get("entry", []):
        for cambio in entrada.get("changes", []):
            valor = cambio.get("value", {})
            empresa = empresa_por_numero(valor["metadata"]["phone_number_id"])
            if not empresa:
                logger.warning("número sin empresa: %s", valor["metadata"]["phone_number_id"])
                continue
            for m in valor.get("messages", []):
                if not registrar_si_nuevo(empresa.id, m["id"]):   # idempotencia
                    continue
                atender_mensaje(empresa, m, valor.get("contacts", []))
            for s in valor.get("statuses", []):
                actualizar_estado_envio(empresa.id, s)
```

## Buenas prácticas

- **Nunca** registrar el cuerpo completo en logs: trae teléfonos y mensajes de personas. Se enmascara (como hoy hace `enmascarar_telefono` en el webhook de texto).
- Un `phone_number_id` desconocido no debe romper nada: se registra y se responde 200.
- Probar con el botón de prueba del panel de Meta y con la herramienta **Webhooks → Test** antes de abrir a clientes reales.
- Guardar `META_APP_SECRET` y `META_VERIFY_TOKEN` solo en variables de entorno (Render). Ver [Variables de entorno](../referencia/variables.html).

## Fuente oficial

- [Create a webhook endpoint](https://developers.facebook.com/documentation/business-messaging/whatsapp/webhooks/create-webhook-endpoint)
- [Webhooks de Meta: primeros pasos](https://developers.facebook.com/docs/graph-api/webhooks/getting-started/)
- [Referencia de webhooks de estados](https://developers.facebook.com/documentation/business-messaging/whatsapp/webhooks/reference/messages/status)
