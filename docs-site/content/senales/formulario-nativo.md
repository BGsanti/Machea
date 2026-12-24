title: Formulario nativo de la empresa
description: Cómo conectar el formulario que la empresa ya tiene en su sitio (WordPress, Elementor, Wix, HTML o un webhook) para que sus leads entren al CRM.

# Formulario nativo de la empresa

<span class="badge ok">Existe hoy</span>

Una constructora o inmobiliaria casi siempre **ya tiene un formulario de contacto** en su sitio. No hace falta cambiarlo: se conecta, y cada envío manda **una copia** a su CRM de Machea. El formulario sigue haciendo lo que ya hacía (su correo, su gracias, su otro CRM).

Hay dos caminos. Los dos aparecen, con el código listo para copiar, en el panel **Formularios → «Conecte el formulario que ya tiene en su sitio»**.

| Camino | Para quién | Cómo |
|---|---|---|
| **Script** | Sitios con WordPress, Elementor, Wix, Webflow o HTML | Se pega una línea una sola vez |
| **Webhook** | Quien ya usa Zapier, Make o Elementor Pro | Cada envío hace un `POST` a una dirección con clave |

Los dos usan el mismo `slug` de la empresa (es el de su catálogo) y entran por la misma ruta pública:

```text
POST https://www.machea.co/crm/api/captar/{slug}
GET  https://www.machea.co/crm/api/captar/{slug}/script.js
```

Una empresa que aún no subió proyectos no tiene `slug`: el botón **Activar la conexión** del panel lo crea con un clic (no publica nada).

## 1. El script

```html
<script src="https://www.machea.co/crm/api/captar/{slug}/script.js" defer></script>
```

El script mira los formularios de la página y, cuando alguien envía uno, manda la copia a Machea **sin bloquear ni cambiar** el envío original. Reconoce los campos por su nombre, su `placeholder` o su etiqueta (nombre, apellido, celular, correo, mensaje), así que no hay que configurar nada.

**La autorización va primero.** Si el formulario no trae una casilla de autorización de datos, el script agrega una **obligatoria y sin marcar**:

> Autorizo a *{empresa}* y a Machea, su asistente virtual, a usar mis datos (nombre, celular y correo) para contactarme sobre este proyecto. Puedo pedir que los borren cuando quiera.

Sin esa casilla marcada no se manda nada. Si el formulario ya trae la suya (reconoce textos como «autorizo», «acepto», «privacidad», «habeas data»), usa esa y guarda su texto.

Opciones, como atributos de la etiqueta `<script>`:

| Atributo | Qué hace |
|---|---|
| `data-formulario="#contacto"` | Solo ese formulario (por defecto, todos los de la página) |
| `data-fuente="Contacto del sitio"` | Cómo se llama el origen en el CRM (por defecto, el título de la página) |
| `data-proyecto="Suba Park"` | A qué proyecto pertenece el formulario; queda como el interés del lead |
| `data-llamar="si"` | Pide que la persona sea llamada al enviar (ver más abajo) |

Un input con `data-machea-no` se ignora. Los formularios con un campo de contraseña se saltan siempre.

## 2. El webhook

```text
POST https://www.machea.co/crm/api/captar/{slug}?clave={clave}
```

La **clave** es de la empresa (la ve solo un administrador en el panel). También sirve la cabecera `X-Machea-Clave`. Se calcula con un secreto del servidor y el `slug`: no se guarda en ninguna tabla. Trátela como una contraseña.

Acepta JSON o formulario clásico (`application/x-www-form-urlencoded`):

```json
{
  "nombre": "Juan Felipe Gómez Pérez",
  "telefono": "310 555 0177",
  "correo": "juan@correo.com",
  "mensaje": "Quiero ver el piloto",
  "interes": "Suba Park",
  "autoriza": "si"
}
```

| Campo | Obligatorio | Notas |
|---|---|---|
| `nombre` | Sí | Si trae nombre y apellido juntos, se separan solos |
| `apellido` | No | |
| `telefono` | Sí | Celular colombiano (o fijo con indicativo) |
| `autoriza` | **Sí** | `si`, `on`, `true` o `1`. Sin esto, `400` |
| `correo`, `mensaje` | No | |
| `interes` | No | Nombre del proyecto |
| `llamar` | No | `si` para pedir la llamada (ver más abajo) |
| `fuente`, `pagina` | No | De dónde vino |
| `utm_source`, `utm_medium`, `utm_campaign`, `utm_content`, `utm_term`, `fbclid`, `fbp`, `fbc`, `event_id` | No | Atribución del anuncio y del píxel de Meta (ver [Pixel y API de Conversiones](../meta/pixel-capi.html)). El script los manda solo |

Los nombres se entienden con **alias**, sin acentos ni mayúsculas: `Teléfono`, `Celular`, `phone`, `whatsapp`, `Email`, `Message`, `Acepto`, `Proyecto`… Así un Zapier o un Elementor Pro funcionan sin renombrar nada. Lo que no se reconoce se ignora: no entra al lead.

Cada envío es **una petición con su propia autorización**. No se acepta un lote.

## Qué pasa con el lead

Entra al CRM de la empresa igual que cualquier otro: se reparte a un asesor, se crea la tarea «Contactar a…», llega la notificación y, si la misma persona ya existía (por su celular), se actualiza en vez de duplicarse. Queda en la ficha con el origen «Formulario de su sitio» (o el de `data-fuente`).

La autorización se guarda con **versión** (`externo-v1`), **texto** y **fecha**, igual que en el formulario de match.

## La llamada al enviar

`data-llamar="si"` (o `llamar` en el webhook) pide que Manuela llame a la persona. Solo se llama si:

1. **El `interes` es el nombre exacto de un proyecto activo** de la empresa. Si no coincide, se guarda el lead y no se llama.
2. La llamada pasa por la misma regla de horario de las demás ([Ley 2300](../referencia/seguridad.html)): fuera de horario se programa para cuando abra, salvo que la casilla aparte «llámame ahora» esté encendida (hoy apagada, a la espera del abogado).

## Límites y defensas

| Defensa | Detalle |
|---|---|
| Autorización | Obligatoria. Sin ella, `400` y no se guarda nada |
| Teléfono y correo | Se validan; un número que no parece celular da `400` |
| Por IP (navegador) | 6 envíos por hora y por empresa → `429` |
| Por día | 150 por empresa desde navegadores y 600 con clave → `429` |
| Robots | Un campo escondido (`website`, `trampa`…) lleno responde `200` y **no guarda** |
| Prueba gratis | Si la empresa llegó a su tope de leads o venció, `403` y el lead no entra |
| Tamaño | Máximo 16 KB por envío (`413`) |
| Origen | Se acepta desde cualquier sitio (`Access-Control-Allow-Origin: *`): el formulario vive en el sitio de la empresa. No lleva cookies |

El webhook con clave **no** se limita por IP (Zapier y Elementor salen siempre de la misma), pero sí por el tope diario.

## Probarlo

```bash
curl -X POST "https://www.machea.co/crm/api/captar/{slug}?clave={clave}" \
  -H "Content-Type: application/json" \
  -d '{"nombre":"Ana Prueba","telefono":"3105550177","autoriza":"si"}'
```

Responde `{"ok": true}` y el lead aparece en **Leads**. Bórrelo después: es un lead real.

| Código | Significa |
|---|---|
| `200` | Entró (o un robot: no se distingue a propósito) |
| `400` | Falta nombre o celular, falta la autorización, o el celular/correo no son válidos |
| `403` | La empresa no está recibiendo leads (prueba terminada) |
| `404` | El `slug` no existe |
| `413` | Envío demasiado grande |
| `429` | Demasiados envíos |

## Dónde está en el código

- Ruta: `crm/src/app/api/captar/[slug]/route.ts` y `…/script.js/route.ts`.
- Validación, alias, clave y script: `crm/src/crm/quiz/captacion.ts` (con sus pruebas).
- Guardado: `leadExterno` en `crm/src/crm/quiz/match.ts`.
- Panel: `crm/src/crm/catalogo/ui/conectar-formulario.tsx`.
