title: Conectar el WhatsApp de una empresa
description: Embedded Signup y el programa Tech Provider de Meta, para conectar cada cliente sin hacerlo a mano.

# Conectar el WhatsApp de una empresa

<span class="badge plan">Planeado</span> <span class="badge ext">Externo</span>

Hoy el alta de WhatsApp de cada empresa es manual: verificar el número, crear la línea y las plantillas en el panel de Dapta. Con 30 o 40 pilotos eso se puede hacer; con 300 clientes, no. Esta página describe el camino para que **la empresa conecte su propio WhatsApp con un botón**.

## Qué es Embedded Signup

*Embedded Signup* es un flujo de Meta que **se incrusta en nuestro CRM**. La empresa inicia sesión con Facebook, elige o crea su portafolio de negocio, su WABA y su número, y acepta los permisos. Al terminar, Meta nos devuelve tres cosas:

1. El **ID de la WABA** de la empresa.
2. El **ID del número** (`phone_number_id`).
3. Un **código** que se cambia por un token de acceso.

Con eso, en nuestro servidor hacemos tres llamadas y el WhatsApp de esa empresa queda funcionando:

1. **Cambiar el código por el token** del negocio.
2. **Registrar el número** en la Cloud API.
3. **Suscribir nuestra app** a los webhooks de esa WABA.

## Qué necesita Machea para ofrecerlo

Para usar Embedded Signup con clientes, Machea debe ser **Tech Provider** de Meta:

| Paso | Qué es | Quién |
|---|---|---|
| 1. Machea constituida | SAS con RUT y Cámara de Comercio | Carlos |
| 2. Business Portfolio de Machea | La cuenta de negocio en Meta | Juan |
| 3. Verificación del negocio | Meta revisa los documentos | Juan + Carlos |
| 4. Crear la Meta App | Tipo *Business*, con el producto WhatsApp | Juan |
| 5. Registrarse como Tech Provider | Aceptar los términos del programa | Juan |
| 6. App Review | Meta aprueba los permisos que usaremos | Juan |
| 7. Access Verification | Verificación adicional de acceso | Juan |
| 8. Configurar Embedded Signup | Crear la configuración y el botón en el CRM | Santiago Díaz |

!!! warning "Límite de onboarding"
    Según la documentación de Meta, al principio un Tech Provider puede incorporar **10 clientes nuevos por semana móvil**. Ese tope sube a **200** al completar la verificación del negocio, el App Review y la Access Verification. Para los 30 a 40 pilotos de enero conviene tenerlos terminados antes o escalonar las altas.

!!! note "Versión de Embedded Signup"
    La documentación de Meta indicaba el retiro de la versión 2 del flujo el 15 de octubre de 2026 y pedía migrar a la versión 4. Hay que construir directamente sobre la versión vigente. Se confirma en la [página de Embedded Signup](https://developers.facebook.com/documentation/business-messaging/whatsapp/embedded-signup/overview.md) antes de empezar.

## Twilio o directo con Meta

Hay dos formas de ser Tech Provider. Ya evaluamos ambas:

| | **Directo con Meta** | **A través de Twilio** |
|---|---|---|
| Quién habla con la Graph API | Machea | Twilio (su API de WhatsApp) |
| Control y precio por mensaje | Máximo; solo se paga a Meta | Meta + un recargo por mensaje de Twilio |
| Trabajo de construcción | Más: webhooks, tokens, plantillas, reintentos | Menos: Twilio ya trae buena parte |
| Para empezar | Más lento | Más rápido |

**Recomendación:** empezar por el camino que menos dependa de terceros si el equipo técnico lo puede sostener, y dejar Twilio como plan B si el tiempo no alcanza. En cualquier caso la decisión espera a que Machea esté constituida. El detalle comparado está en la tarea de ClickUp «WhatsApp propio por empresa».

## Qué guardamos de cada empresa conectada

<span class="badge plan">Planeado</span>

| Campo | Para qué | Notas |
|---|---|---|
| `empresa_id` | A qué empresa pertenece | Llave que une todo |
| `waba_id` | La cuenta de WhatsApp | Sale de Embedded Signup |
| `phone_number_id` | Enrutar los mensajes entrantes | **Único**: un número, una empresa |
| `numero_visible` | Mostrarlo en el CRM | Ej. +57 300 123 4567 |
| `token_cifrado` | Llamar la API a nombre de la empresa | **Cifrado**; nunca en logs ni en el navegador |
| `estado` | `conectando`, `activo`, `error`, `desconectado` | Se muestra en el estado de alta |
| `calidad` | La calificación de calidad del número | Llega por webhook; si baja, se frena el envío |

## Cómo se ve para la empresa

1. En **Configuración → Puesta en marcha**, el paso **WhatsApp** muestra el botón **Conectar WhatsApp**.
2. Se abre la ventana de Meta (Embedded Signup). La empresa elige su número y acepta.
3. El paso pasa a **«Lo estamos revisando»** mientras creamos las plantillas.
4. Cuando Meta aprueba las plantillas, Machea lo marca **Listo**.

Hoy, ese mismo paso existe en el CRM pero lo atiende una persona de Machea en una llamada de unos 15 minutos. Ver [Alta de agentes y estado de alta](../agentes/alta-agentes.html).

## Plan para los pilotos de enero

Los pilotos del 13 de enero **siguen en el modo A** (Dapta tiene la línea, alta manual), porque el modo B depende de trámites que no cierran a tiempo. En paralelo se avanza el modo B para migrar después, sin que el cliente note el cambio.
