title: Costos y reglas de WhatsApp
description: Cómo cobra Meta por mensaje, qué categorías hay y qué reglas de uso afectan el costo.

# Costos y reglas de WhatsApp

<span class="badge ext">Externo</span>

!!! warning "Las tarifas cambian"
    Meta actualiza sus tarifas y reglas varias veces al año. Esta página explica **cómo se cobra**, no fija cifras. Antes de cotizar a un cliente, descarga la tarifa vigente de Colombia en la [página de precios de Meta](https://developers.facebook.com/documentation/business-messaging/whatsapp/pricing) (hay un CSV o PDF por país).

## Cómo cobra Meta

Desde el **1 de julio de 2025** Meta cobra **por mensaje entregado**, y solo los mensajes que envía la empresa a la persona. Lo que escribe la persona no cuesta. El precio depende de dos cosas: la **categoría** del mensaje y el **país** del destinatario (Colombia tiene su propia tarifa).

| Categoría | Para qué | Ejemplo Machea |
|---|---|---|
| **Marketing** | Promociones, ofertas, retomar un lead | `bienvenida_lead`, `seguimiento_lead` |
| **Utilidad** | Mensajes ligados a algo que la persona pidió | `recordatorio_cita`, `cita_confirmada` |
| **Autenticación** | Códigos de un solo uso | No usamos |
| **Servicio** | Respuestas dentro de la ventana de 24 horas | Conversación con el agente |

La categoría la decide Meta al aprobar la plantilla, no nosotros. Una plantilla que parece de utilidad pero suena a promoción puede quedar como marketing (más cara).

## Lo que conviene saber

- **El cambio de reglas de octubre de 2026.** El changelog de Meta anuncia cambios en el cobro de mensajes de servicio y de utilidad enviados dentro de la ventana. Hay que revisar la tarifa vigente antes de proyectar costos por conversación.
- **Colombia subió utilidad y autenticación** el 1 de octubre de 2025, según el changelog de Meta.
- **Descuentos por volumen** aplican a utilidad y autenticación, por mercado y categoría.
- **Cada empresa paga a Meta directamente.** En el modelo Tech Provider, el cliente registra su propio método de pago en su WABA. Machea **no revende** mensajes ni cobra por ellos; cobra su plan.

## Qué significa para el costeo de Machea

Los planes de Machea (100, 250 y 600 leads al mes) se costearon con **voz de Dapta** como mayor costo variable. En el modo B, el WhatsApp lo paga la empresa a Meta, así que **no entra al costo de Machea**. En el modo A (hoy), el costo de los mensajes de texto va dentro del plan de Dapta. El libro de costeo tiene el detalle.

## Reglas de uso que protegen el número

Un número con mala calidad pierde capacidad de envío, y recuperarla toma tiempo. Reglas de Machea:

1. **Solo a quien dio permiso.** Toda plantilla de marketing exige autorización guardada.
2. **Solo en horario legal.** Ley 2300 de 2023 (ver [Enviar mensajes](enviar-mensajes.html)).
3. **Siempre una salida.** Quien pide no ser contactado entra a la **lista de exclusión** y no se le vuelve a llamar ni escribir (módulo `exclusiones`). Las plantillas de marketing deben ofrecer cómo dejar de recibir mensajes.
4. **Un tono, no ráfagas.** Hoy el seguimiento por WhatsApp envía **un solo mensaje por llamada** y **máximo 2 al día por teléfono**; así se cuida la calidad del número.
5. **Cada empresa, su número.** Un número bloqueado por una empresa no afecta a otra.

## Límites de envío

Meta limita a cuántas personas **distintas** puede escribirle un número por día (por *tier* de calidad). Un número nuevo parte con un tope bajo que sube con el buen uso. Con 30 leads por piloto se espera que no sea un problema, pero hay que **confirmar el tope vigente** en el administrador de WhatsApp de cada número antes de escalar a clientes con más volumen.
