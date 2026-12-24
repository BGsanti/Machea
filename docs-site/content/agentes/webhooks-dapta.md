title: Webhooks de Dapta
description: Cómo nos avisan los agentes de voz y de texto cuando termina una llamada o una conversación.

# Webhooks de Dapta

<span class="badge ok">Existe hoy</span>

Mientras los agentes viven en Dapta (modo A), Dapta nos avisa por **webhook** cuando termina una llamada o una conversación de WhatsApp. Esa es la señal que cierra el ciclo: sabemos si la persona contestó, qué quiere, su temperatura y si agendó.

Hay **tres webhooks**, uno por tipo de agente:

| Endpoint | Quién lo llama | Variable del secreto | Si falta el secreto |
|---|---|---|---|
| `POST /webhooks/dapta/resultado` | Manuela (voz, compradores) al terminar la llamada | `MANUELA_WEBHOOK_SECRET` | Responde, pero **no guarda nada** |
| `POST /webhooks/dapta/texto?agente=…` | Manuela Texto y Camila Texto (WhatsApp) | `TEXTO_WEBHOOK_SECRET` | `404` (la ruta no existe) |
| `POST /webhooks/dapta/captacion` | Camila (voz, B2B) al terminar | `CAPTACION_WEBHOOK_SECRET` | `404` |

## Autenticación: el secreto en la URL

Dapta no firma sus webhooks, así que cada agente lleva el secreto en la URL que configuramos en su panel:

```text
https://machea-api.onrender.com/webhooks/dapta/texto?k=<SECRETO>&agente=camila
```

El backend compara `k` con la variable de entorno usando una comparación de **tiempo constante** (`hmac.compare_digest`). Reglas:

- El secreto debe tener **24 o más caracteres**; uno más corto se ignora.
- Sin `k` válido responde `401`.
- Nunca se registra la URL completa en logs.

!!! warning "Cambiar un secreto"
    Al cambiar el valor en Render, hay que cambiarlo también en la URL del webhook de **cada agente** en Dapta, o el agente dejará de entregar resultados.

## Qué trae el cuerpo

Dapta manda la llamada **anidada**. En `/webhooks/dapta/resultado` el cuerpo trae las claves `data` y `call`, y `to_number`, `call_status` y `call_analysis` viven dentro de `data`. El receptor busca la llamada en `data`, luego en `call` y por último en el nivel superior, porque Dapta ya cambió la forma una vez. `custom_analysis_data` puede llegar como objeto o como texto JSON.

El cuerpo crudo se registra enmascarado (`grabaciones.para_registro`) por si cambia otra vez.

## Qué hace el backend con el resultado

```text
Dapta ─► /webhooks/dapta/resultado
            │
            ├─ guarda la llamada (si el secreto es válido)
            ├─ si pidió no ser contactado ─► lista de exclusión
            ├─ seguimiento por WhatsApp (ver abajo) ─► plantilla en horario legal
            └─ resultado al CRM de la empresa ─► bandeja (llamada, cita, temperatura)
```

### Seguimiento por WhatsApp después de la llamada

<span class="badge ok">Existe hoy</span> (se enciende con `DAPTA_WHATSAPP_FLOW_URL`)

Al terminar una llamada de Manuela, el backend decide si hay que escribirle a la persona por WhatsApp. Hay **tres casos**:

| Caso | Cuándo |
|---|---|
| `no_contesto` | Buzón, ocupado, sin respuesta, no se pudo marcar, o colgó casi al instante |
| `colgo` | Contestó pero colgó o dejó de hablar sin llegar a calificar |
| `completa` | La llamada salió bien: se le deja el resumen y la ficha por escrito |

El mensaje sale como **plantilla aprobada** (la persona no ha escrito en 24 horas) a través de un *flow* de Dapta. Antes de enviar:

1. Si el número está en la **lista de exclusión**, no se escribe.
2. Si está **fuera del horario de la Ley 2300**, el envío se **programa** para el siguiente horario permitido (cola `programados`).
3. **Un solo envío por llamada** y **máximo 2 al día por teléfono**.

Sin la variable `DAPTA_WHATSAPP_FLOW_URL`, no pasa nada: el código se puede desplegar y encender cuando exista la línea.

## La lista de exclusión

Guarda solo los **últimos 10 dígitos** del número, sin nombre ni otros datos. La llenan Manuela y Camila cuando la persona pide no ser contactada, y la consultan Camila (antes de marcar), el seguimiento por WhatsApp y la cola de programados. Está respaldada por la tabla `contactos_excluidos` en Supabase.

!!! note "Excepción deliberada"
    Si la persona vuelve a pedir una llamada desde el formulario, eso es una solicitud nueva y expresa, y sale de la lista. No bloquea `/api/llamar`.

## Probar un webhook a mano

```bash
curl -X POST "https://machea-api.onrender.com/webhooks/dapta/texto?k=$TEXTO_WEBHOOK_SECRET&agente=camila" \
  -H "Content-Type: application/json" \
  -d '{"conversation_id": "prueba-1", "telefono": "+573001234567"}'
```

Un cuerpo sin `conversation_id` reconocible responde `{"status": "ignorado"}`. Con uno válido responde `{"status": "ok"}`.
