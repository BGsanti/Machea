title: Formulario de match de cada empresa
description: El formulario con la marca de la empresa, cómo se incrusta y cómo entrega el lead al CRM.

# Formulario de match de cada empresa

<span class="badge ok">Existe hoy</span>

Cada empresa tiene su propio **formulario de match**: unas preguntas cortas (presupuesto, zona, habitaciones, forma de pago) que cruzan lo que la persona busca con los proyectos activos de esa empresa. Al terminar, la persona deja sus datos y el lead entra al CRM de la empresa.

Se identifica con un **`slug`** (por ejemplo `mi-inmobiliaria`), que es la llave en todas las URL.

## Cómo se muestra en la página de la empresa

La empresa incrusta el formulario con una línea o lo enlaza. El quiz de Machea carga el formulario de la empresa como un script:

```text
GET https://www.machea.co/crm/api/quiz/{slug}/formulario.js
```

El script trae las preguntas, los colores, la marca y los proyectos de esa empresa. Responde **sin caché**: si la empresa cambia un proyecto o una pregunta, la siguiente visita lo ve. Si el formulario no existe, responde `404` con un script vacío y el quiz abre el de Machea como respaldo.

## Las tres rutas públicas

Todas viven en `www.machea.co/crm/api/quiz/{slug}/…`

| Ruta | Método | Qué hace |
|---|---|---|
| `/formulario.js` | GET | Entrega el formulario de la empresa como script |
| `/recomendar` | POST | Calcula los mejores proyectos para las respuestas de la persona |
| `/leads` | POST | Guarda el lead en el CRM de la empresa |
| `/llamar` | POST | Pide que Manuela llame a la persona (si la empresa lo tiene activo) |

## Enviar un lead

```text
POST https://www.machea.co/crm/api/quiz/{slug}/leads
Content-Type: application/json
```

```json
{
  "nombre": "Ana",
  "apellido": "Pérez",
  "telefono": "300 123 4567",
  "correo": "ana@correo.co",
  "respuestas": [],
  "resultados": [{ "id": "proyecto-1", "score": 92 }],
  "autorizacion": { "version": "v1", "texto": "Autorizo el tratamiento de mis datos…", "aceptada_en": "2027-01-13T15:03:50-05:00" }
}
```

| Campo | Regla |
|---|---|
| `nombre`, `telefono` | Obligatorios |
| `telefono` | Debe ser un celular colombiano válido; se normaliza a `+57 3XX XXX XXXX` |
| `correo` | Opcional; si viene, debe ser válido |
| `autorizacion` | **Obligatoria**. Sin ella responde `400` («Necesitamos tu autorización…») |
| `resultados` | Solo se guardan los proyectos **activos** de esa empresa |

### Respuestas posibles

| Código | Significa |
|---|---|
| `200` | Lead guardado (o ya existía: no se duplica) |
| `400` | Datos inválidos, teléfono inválido o falta la autorización |
| `403` | El pedido no viene del propio sitio (origen no permitido) |
| `404` | Ese formulario no existe |
| `413` | El envío supera los 64 KB |
| `429` | Demasiados envíos desde esa conexión; intenta más tarde |
| `500` | Falla inesperada |

## Protecciones

- **Solo desde el propio sitio.** El navegador envía el origen y se compara con el de Machea y los orígenes permitidos de la empresa. Un formulario de otro sitio no puede crear leads ni pedir llamadas a nombre de nadie.
- **Tope por conexión.** Se cuenta por la huella (hash) de la IP, nunca por la IP guardada en claro.
- **Tamaño máximo** del cuerpo: 64 KB.
- **Sin caché** en ninguna respuesta (`Cache-Control: no-store`).

## Qué pasa después de guardar

1. El lead entra con la fuente **Match** y la lista de **mejores matches** como una respuesta más.
2. Si la persona ya existía (mismo teléfono o correo), se actualiza en vez de duplicar.
3. El CRM le asigna asesor según el reparto de la empresa y empieza a correr el reloj de respuesta.
4. Si la empresa tiene los agentes activos, Manuela o Camila hacen el primer contacto dentro del horario legal.

## Conectar un formulario externo

Si una empresa ya tiene su propio formulario (en su web, en Wix, en WordPress), puede enviarlo a esta misma ruta con el mismo formato. Mientras no exista una puerta de integración propia, esa es la forma de conectarlo sin escribir código a la medida.
