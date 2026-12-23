title: WhatsApp Business Platform
description: Qué es la API oficial de WhatsApp, sus piezas y los dos modos en que Machea la usa.

# WhatsApp Business Platform

La **WhatsApp Business Platform** (la «API oficial» o *Cloud API*) es la forma en que una empresa envía y recibe mensajes de WhatsApp desde un sistema, sin usar la app del celular. Es de Meta; se usa a través de la **Graph API** (`graph.facebook.com`).

!!! note "No es la app de WhatsApp Business"
    La app de WhatsApp Business es para una persona con un celular. La Platform es para un software: mensajes automáticos, agentes, CRM, miles de conversaciones, varios asesores. Un mismo número **no** puede estar en las dos a la vez, salvo con el modo *coexistence* (ver abajo).

## Las piezas

| Pieza | Qué es | Ejemplo en Machea |
|---|---|---|
| **Meta App** | La aplicación de desarrollador que habla con la API. Tiene un *App ID* y un *App Secret*. | Una sola app de Machea para todos los clientes |
| **Business Portfolio** | La cuenta de negocio en Meta de quien es dueño de los activos. | El de cada inmobiliaria o constructora |
| **WABA** (*WhatsApp Business Account*) | El contenedor de números y plantillas de una empresa. | Una por empresa cliente |
| **Número de teléfono** | El número desde el que se escribe. Tiene un `phone_number_id`. | Un número colombiano activo de la empresa |
| **Plantilla** (*template*) | Mensaje pre-aprobado por Meta, necesario para escribir primero. | «Hola Ana, vimos tu interés en…» |
| **Token de acceso** | La credencial para llamar la API a nombre de una WABA. | Token del negocio, guardado cifrado |
| **Webhook** | La URL nuestra a la que Meta avisa de mensajes y estados. | `/webhooks/meta/whatsapp` |

## Dos modos de usarla

<span class="badge ok">Existe hoy</span> **Modo A — Dapta tiene la línea.** El número de la empresa se conecta dentro de Dapta, que es quien habla con Meta. Nuestros agentes de texto (Camila, Manuela) viven en Dapta y nos avisan por webhook cuando termina una conversación (`/webhooks/dapta/texto`). Cada alta de una empresa se hace **a mano** en el panel de Dapta y toma unos 15 minutos.

<span class="badge plan">Planeado</span> **Modo B — Machea tiene la línea.** Machea es *Tech Provider* de Meta. La empresa conecta su WhatsApp con un botón dentro del CRM (*Embedded Signup*); los mensajes llegan directo a nuestro webhook y respondemos con nuestro propio agente. Sin Dapta en medio y sin altas manuales.

|  | Modo A (hoy) | Modo B (objetivo) |
|---|---|---|
| Quién habla con Meta | Dapta | Machea |
| Alta de una empresa | Manual, ~15 min | Automática, el cliente la hace solo |
| Dependencia de un tercero | Alta | Baja |
| Costo por mensaje | Meta + margen de Dapta | Solo Meta |
| Requisitos | Cuenta de Dapta | Machea constituida, verificada en Meta, App Review |
| Dónde viven los agentes | Dapta | Nuestro propio runtime |

!!! warning "El modo B exige que Machea exista legalmente"
    Meta verifica el negocio con documentos (RUT, Cámara de Comercio). Mientras Machea no esté constituida, el modo B no puede empezar. Está en la lista de tareas de Carlos. Ver [Estado actual](../referencia/estado.html).

## La regla de oro: la ventana de 24 horas

- Cuando una persona **te escribe**, se abre una ventana de **24 horas** en la que puedes responderle con mensajes libres.
- Fuera de esa ventana, o para **escribir primero**, solo se pueden enviar **plantillas aprobadas**.
- Cada mensaje de la persona **reinicia** la ventana.

Por eso el flujo de Machea para un lead que llega por formulario es: plantilla de bienvenida (escribimos primero) → la persona responde → se abre la ventana → el agente conversa libremente. Detalles en [Enviar mensajes y plantillas](enviar-mensajes.html).

## Coexistence: número que ya usa la app

Meta permite que una empresa **siga usando la app de WhatsApp Business en su celular y a la vez** conecte la API con el mismo número (*coexistence*). Es útil para inmobiliarias cuyo asesor ya atiende por WhatsApp. Al conectar, hay que sincronizar el historial dentro de las 24 horas siguientes o el cliente debe repetir el proceso. Lo evaluaremos para el modo B.

## Dónde leer más (fuente oficial)

- [Pricing on the WhatsApp Business Platform](https://developers.facebook.com/documentation/business-messaging/whatsapp/pricing)
- [Embedded Signup](https://developers.facebook.com/documentation/business-messaging/whatsapp/embedded-signup/overview.md)
- [Create a webhook endpoint](https://developers.facebook.com/documentation/business-messaging/whatsapp/webhooks/create-webhook-endpoint)
- [WhatsApp changelog](https://developers.facebook.com/documentation/business-messaging/whatsapp/changelog)

!!! note "Versiones de la API"
    Meta publica una versión nueva de la Graph API varias veces al año y retira las viejas. Los ejemplos de esta documentación usan `v{VERSION}`: la versión concreta va en la variable `META_GRAPH_VERSION` y se revisa contra el changelog antes de cada despliegue.
