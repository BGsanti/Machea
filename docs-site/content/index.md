title: Introducción
description: Qué es Machea y cómo se conecta con WhatsApp, Meta y cada página de tu empresa.

# Documentación de Machea

Machea es la plataforma que **atiende, perfila y agenda a cada lead de una inmobiliaria o constructora** con agentes de voz y de texto, y le entrega la ficha lista al asesor dentro de un CRM propio.

Esta documentación explica **cómo se conecta todo por dentro**: de dónde llegan las señales (un formulario, un anuncio de Meta, un mensaje de WhatsApp, una llamada), cómo las recibimos y qué pasa con ellas hasta que el lead queda en el CRM de la empresa.

!!! note "Para quién es"
    Para el equipo de Machea (producto, automatización, web y ventas) y para quien conecte un cliente nuevo. No necesitas saber programar para entender las páginas de WhatsApp, Meta y Agentes (cada una empieza explicando el concepto); las de **Referencia** y los ejemplos de código son técnicos.

## Empieza aquí

<div class="cards">
<a class="card" href="arquitectura.html"><b>Arquitectura</b><span>El mapa completo: fuentes de señales, cómo entran y a dónde van.</span></a>
<a class="card" href="whatsapp/que-es.html"><b>WhatsApp Business Platform</b><span>Qué es la API oficial, qué piezas tiene y por qué la usamos.</span></a>
<a class="card" href="whatsapp/conectar-empresa.html"><b>Conectar el WhatsApp de una empresa</b><span>Embedded Signup y Tech Provider: el camino para no hacerlo a mano.</span></a>
<a class="card" href="whatsapp/webhooks.html"><b>Recibir mensajes (webhooks)</b><span>Verificación, firma y cómo procesamos cada evento.</span></a>
<a class="card" href="meta/lead-ads.html"><b>Meta Lead Ads</b><span>Cómo llega al CRM el lead de un formulario de Facebook o Instagram.</span></a>
<a class="card" href="referencia/estado.html"><b>Estado actual</b><span>Qué ya funciona, qué está planeado y qué falta para el 13 de enero.</span></a>
</div>

## Cómo leer los estados

Cada página marca lo que describe con una etiqueta, para que nadie confunda un diseño con algo que ya funciona:

| Etiqueta | Significa |
|---|---|
| <span class="badge ok">Existe hoy</span> | Está en el código, desplegado o listo para desplegar. Se puede probar. |
| <span class="badge plan">Planeado</span> | Está diseñado y es el objetivo, pero **no está construido**. El código de ejemplo es una propuesta. |
| <span class="badge ext">Externo</span> | Depende de un tercero (Meta, Dapta, Twilio) o de un trámite (constituir la empresa). |

## Las tres ideas que sostienen todo

1. **Una puerta por tipo de señal.** Cada fuente (WhatsApp, Lead Ads, formulario, landing, Dapta) entra por un endpoint propio, con su propia verificación, y se convierte al mismo formato de *lead entrante*.
2. **Todo lead pasa por la bandeja.** La bandeja del CRM es idempotente: si la misma señal llega dos veces, no se duplica. Ahí se asigna asesor y corren las reglas de la empresa.
3. **Cada empresa es un negocio aparte.** Su propio número de WhatsApp, sus propios agentes, sus plantillas y sus datos. Nada se mezcla entre empresas.

!!! warning "Datos personales"
    Todo lo que entra son datos personales de compradores (nombre, celular, correo). Se guardan solo con autorización y se llama o escribe únicamente en el horario que permite la Ley 2300 de 2023. Ver [Seguridad y datos personales](referencia/seguridad.html).
