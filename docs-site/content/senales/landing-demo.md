title: Landing y demo con marca
description: El flujo de la landing de Machea: pedir una demo con la marca de la empresa y la llamada de Manuela.

# Landing y demo con marca

<span class="badge ok">Existe hoy</span>

La landing de Machea (`www.machea.co`) capta empresas interesadas en el producto. Tiene dos flujos de entrada que llegan al backend en Render.

## 1. Pedir una demo («Pruébalo con tu marca»)

La empresa escribe el sitio web de su inmobiliaria. Machea lee su marca (nombre, logo y colores) y le envía por correo un enlace a una demo con **su** identidad.

### Leer la marca de un sitio

```text
POST https://machea-api.onrender.com/api/marca/leer
```

```json
{ "sitio": "mi-inmobiliaria.com", "website": "" }
```

Devuelve el nombre y los colores. **Solo lee**: no crea nada ni envía correos. Lo usa también el onboarding del CRM para precargar la empresa.

### Solicitar la demo

```text
POST https://machea-api.onrender.com/api/demo/solicitar
```

| Campo | Tipo | Notas |
|---|---|---|
| `nombre` | texto | Quien pide la demo |
| `correo` | texto | A dónde llega el enlace |
| `sitio` | texto | El sitio de la inmobiliaria |
| `tipo` | texto | `inmobiliaria` (por defecto) o `constructora` |
| `empresa` | texto, opcional | Nombre de la empresa |
| `color` | `#rrggbb`, opcional | Se usa si el sitio no deja leer los colores |
| `website` | texto | **Señuelo anti-bots**: un humano no lo ve ni lo llena |

Si el campo `website` trae algo, la solicitud se ignora en silencio: responde `{"ok": true, "demo_url": null, "correo_enviado": false}` sin hacer nada. Si es válida, responde con el `demo_url` y los datos de la marca detectada. El enlace de la demo va **firmado** (`DEMO_SECRET`) y **caduca**. Cada solicitud le envía el enlace a la persona y avisa al equipo (`CORREO_EQUIPO`). Valida que `tipo` sea `inmobiliaria` o `constructora`.

!!! warning "Protección contra abuso"
    La demo tiene tres topes: **12 por conexión y hora** (`DEMO_SOLICITUDES_POR_IP_HORA`), **3 por correo al día** y **60 en total por hora**. Ambas rutas usan una descarga blindada contra SSRF (`api/ssrf.py`): el sitio que escribe la persona nunca puede apuntar a servidores internos. Una persona no puede usar estas rutas como proxy.

## 2. Pedir una llamada de Manuela

El formulario de la landing y del quiz puede pedir que Manuela llame al interesado:

```text
POST https://machea-api.onrender.com/api/llamar
GET  https://machea-api.onrender.com/api/llamar/resultado
```

Reglas que aplica antes de llamar:

1. **Teléfono válido**: un móvil colombiano (+57 3XXXXXXXXX), o responde `400`.
2. **Horario legal**: solo dentro de la Ley 2300 de 2023 (`api/horario.py`).
3. **Marca con acuerdo**: un formulario con la marca de una empresa **sin acuerdo con Machea** es solo una demostración y **no llama** (responde `403`). Nombrar como responsable a una empresa sin acuerdo es un riesgo legal alto.
4. **Autorización**: se guarda la versión del texto aceptado y si autorizó compartir sus datos con la empresa.

Al terminar la llamada, Dapta avisa por webhook y el resultado vuelve al lead. Ver [Webhooks de Dapta](../agentes/webhooks-dapta.html).

## Atribución desde la landing

La landing lee los parámetros `utm_*` de la URL y los envía con la solicitud, para saber qué campaña trajo a cada empresa interesada. Está previsto agregar `fbclid` y el Pixel de Meta (ver [Pixel y API de Conversiones](../meta/pixel-capi.html)).
