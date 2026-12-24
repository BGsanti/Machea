title: Arquitectura y flujo de señales
description: El mapa de cómo entra cada señal a Machea y a dónde va.

# Arquitectura y flujo de señales

Una **señal** es cualquier cosa que le dice a Machea que hay una persona interesada: un formulario enviado, un anuncio respondido, un mensaje de WhatsApp, una llamada contestada. Esta página es el mapa; las demás páginas explican cada puerta.

## El mapa

```text
 FUENTE                    PUERTA (endpoint)                        ESTADO
 ──────                    ─────────────────                        ──────
 Formulario de match  ──►  POST /crm/api/quiz/{slug}/leads          hoy
 Landing / demo       ──►  POST /api/demo/solicitar                 hoy
 Agentes de Dapta     ──►  POST /webhooks/dapta/{resultado|texto}   hoy
 Meta Lead Ads        ──►  POST /webhooks/meta/leadgen              plan
 WhatsApp (clientes)  ──►  POST /webhooks/meta/whatsapp             plan
 Instagram/Messenger  ──►  POST /webhooks/meta/mensajes             plan
                                      │
                                      ▼
                      BANDEJA DEL CRM  (crm.bandeja_leads)
                      idempotente: una señal repetida no duplica
                                      │
                                      ▼
              LEAD DE LA EMPRESA ─► asesor, tareas, citas, reglas

 SALIDAS
 ───────
 CRM ──► API de Conversiones de Meta (evento Lead)        plan
 CRM ──► WhatsApp Cloud API (plantillas y respuestas)     plan (hoy lo hace Dapta)
 CRM ──► Aviso al equipo (webhook ALTA_AVISO_URL)         hoy
```

## Las piezas y dónde viven

| Pieza | Qué hace | Dónde corre | Estado |
|---|---|---|---|
| **Landing y quiz** | Capta interesados y les muestra su match con proyectos | Vercel (`www.machea.co`) | <span class="badge ok">Existe hoy</span> |
| **CRM** | Bandeja, leads, agenda, equipo, formularios, estado de alta | Vercel (`www.machea.co/crm`) | <span class="badge ok">Existe hoy</span> |
| **Backend (API)** | Demo con marca, llamadas, webhooks de Dapta, alta de agentes | Render (`machea-api`) | <span class="badge ok">Existe hoy</span> |
| **Base de datos** | Cuentas, leads, bandeja, agentes por empresa | Supabase (Postgres) | <span class="badge ok">Existe hoy</span> |
| **Agentes de voz y texto** | Manuela (compradores) y Camila (B2B) | Dapta | <span class="badge ext">Externo</span> |
| **Puerta de Meta** | Recibir WhatsApp, Lead Ads y mensajes de Instagram | Backend (a construir) | <span class="badge plan">Planeado</span> |

## El contrato del lead entrante

Para que cada fuente nueva sea fácil de agregar, todas se convierten al mismo formato antes de llegar a la bandeja. Hoy cada fuente lo hace a su manera; este es el formato al que vamos.

<span class="badge plan">Planeado</span>

```json
{
  "empresaId": "b1c2…",
  "fuente": "meta_lead_ads",
  "origenExterno": "leadgen:1234567890",
  "recibidoEn": "2027-01-13T15:04:05Z",
  "contacto": { "nombre": "Ana", "apellidos": "Pérez", "telefono": "+573001234567", "correo": "ana@correo.co" },
  "interes": "Apartamento de 2 alcobas en Chapinero",
  "respuestas": [ { "clave": "presupuesto", "etiqueta": "Presupuesto", "valor": "300–400 millones" } ],
  "atribucion": { "utm_source": "facebook", "utm_campaign": "proyecto-x", "fbclid": "…", "anuncio": "…" },
  "autorizacion": { "version": "v1", "texto": "…", "aceptada_en": "2027-01-13T15:03:50Z" }
}
```

Dos campos son obligatorios por razones distintas:

- **`origenExterno`** es la llave de idempotencia. Es único por empresa: si Meta reenvía el mismo evento (lo hace), la bandeja lo reconoce y no crea un segundo lead.
- **`autorizacion`** prueba que la persona aceptó el tratamiento de sus datos. Sin ella, el lead no se guarda (así funciona hoy el formulario de match).

## De la señal al lead: los 5 pasos

1. **Llega** a una puerta pública. Se verifica quién la manda (firma de Meta, secreto de Dapta, origen del sitio).
2. **Se valida y se normaliza**: teléfono a formato colombiano (+57 3XX…), correo, texto sin caracteres peligrosos.
3. **Se deduplica** por `origenExterno` y por teléfono o correo (el CRM omite al repetido y avisa «N omitidos por repetidos»).
4. **Entra a la bandeja** de la empresa dueña de la señal. Un proceso la convierte en lead, asigna asesor y corre las reglas de esa empresa.
5. **Se avisa**: notificación al asesor y, si corresponde, evento a Meta y mensaje por WhatsApp (dentro del horario legal).

## Cómo sabemos a qué empresa pertenece una señal

Cada puerta resuelve la empresa de una forma distinta:

| Fuente | Cómo se sabe la empresa |
|---|---|
| Formulario de match | Por el `slug` en la URL (`/api/quiz/{slug}/leads`) |
| WhatsApp | Por el `phone_number_id` que trae el webhook de Meta, ligado a una empresa al conectarla |
| Meta Lead Ads | Por el `page_id` y el `form_id`, ligados a una empresa al conectar su página |
| Agentes de Dapta | Por el agente (cada empresa tiene los suyos) y el `agente` del webhook |

Esa tabla de enlaces (`phone_number_id` → empresa, `page_id` → empresa) es la pieza que hace posible que **un solo endpoint reciba a todos los clientes** sin mezclarlos. Ver [Conectar el WhatsApp de una empresa](whatsapp/conectar-empresa.html).

## Otras fuentes por definir

<span class="badge ext">Por investigar</span>

- **Portales inmobiliarios** (Metrocuadrado, Ciencuadras, Fincaraíz): suelen entregar el lead por correo o archivo. Hay que ver con cada portal si ofrece API o webhook.
- **Formularios de Google Ads y TikTok Lead Gen**: ofrecen entrega por webhook. Se validará en su documentación antes de construir.
- **Llamadas entrantes**: dependen de la telefonía que se elija (ver la cotización de telefonía en ClickUp).
