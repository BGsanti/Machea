title: Meta Lead Ads
description: Cómo el lead de un formulario de Facebook o Instagram llega al CRM de la empresa.

# Meta Lead Ads

<span class="badge plan">Planeado</span> <span class="badge ext">Externo</span>

Un **Lead Ad** es un anuncio de Facebook o Instagram con un formulario que la persona llena **sin salir de la app**. Meta guarda el lead y nos avisa por **webhook**. Es la fuente más importante para una inmobiliaria que invierte en pauta: el lead llega en segundos y hay que atenderlo rápido.

## Cómo funciona

```text
 Persona llena el formulario ──► Meta guarda el lead
                                   │
                                   ▼
                  POST /webhooks/meta/leadgen   (solo trae IDs, no los datos)
                                   │
                                   ▼
        GET https://graph.facebook.com/v{VERSION}/{leadgen_id}   (con el token de la página)
                                   │
                                   ▼
            field_data (nombre, teléfono, correo, respuestas) ─► bandeja del CRM
```

Una diferencia clave frente a WhatsApp: **el webhook no trae los datos de la persona**, solo identificadores. Hay que pedir el lead con una segunda llamada.

## 1. El webhook

Se suscribe el campo `leadgen` de la **página** de Facebook de la empresa. La verificación (`hub.challenge`) y la firma (`X-Hub-Signature-256`) funcionan igual que en [WhatsApp](../whatsapp/webhooks.html).

```json
{
  "object": "page",
  "entry": [{
    "id": "<PAGE_ID>",
    "time": 1798000000,
    "changes": [{
      "field": "leadgen",
      "value": {
        "leadgen_id": "444444444444",
        "page_id": "<PAGE_ID>",
        "form_id": "<FORM_ID>",
        "ad_id": "<AD_ID>",
        "adgroup_id": "<ADSET_ID>",
        "created_time": 1798000000
      }
    }]
  }]
}
```

## 2. Pedir el lead

```text
GET https://graph.facebook.com/v{VERSION}/{leadgen_id}?access_token={TOKEN_DE_LA_PAGINA}
```

```json
{
  "id": "444444444444",
  "created_time": "2027-01-13T15:04:05+0000",
  "field_data": [
    { "name": "full_name", "values": ["Ana Pérez"] },
    { "name": "phone_number", "values": ["+573001234567"] },
    { "name": "email", "values": ["ana@correo.co"] },
    { "name": "presupuesto", "values": ["300–400 millones"] }
  ]
}
```

Los nombres de campo estándar son `full_name`, `first_name`, `last_name`, `email` y `phone_number`. Las preguntas personalizadas llegan con el nombre que tenga el formulario.

## 3. Convertir a lead entrante

```python
def lead_desde_meta(empresa, lead):
    campos = {c["name"]: (c["values"] or [""])[0] for c in lead["field_data"]}
    return {
        "empresaId": empresa.id,
        "fuente": "meta_lead_ads",
        "origenExterno": f"leadgen:{lead['id']}",            # idempotencia
        "contacto": {
            "nombre": campos.get("full_name") or campos.get("first_name", ""),
            "telefono": normalizar_telefono(campos.get("phone_number", "")),
            "correo": campos.get("email"),
        },
        "respuestas": [{"clave": k, "etiqueta": k, "valor": v} for k, v in campos.items()
                       if k not in ("full_name", "first_name", "last_name", "email", "phone_number")],
        "atribucion": {"anuncio": lead.get("ad_id"), "formulario": lead.get("form_id")},
    }
```

!!! note "Consentimiento"
    El formulario de Meta incluye un enlace a la política de privacidad y Meta guarda el consentimiento de la persona. Aun así, el formulario debe enlazar la **política de la empresa** y mencionar el contacto por WhatsApp y llamada. Ese texto se guarda como `autorizacion` del lead.

## Permisos y revisión

Para leer leads, la app de Machea necesita estos permisos y **App Review** de Meta:

| Permiso | Para qué |
|---|---|
| `leads_retrieval` | Leer los datos del lead |
| `pages_show_list` | Listar las páginas que la empresa administra |
| `pages_read_engagement` | Leer datos de la página |
| `pages_manage_ads` | Acceso a los formularios y anuncios |
| `pages_manage_metadata` | Suscribir la app a los webhooks de la página |
| `ads_management` | Acceso al detalle del anuncio |

El token de página lo debe generar **una persona con rol que pueda anunciar en esa página**.

## Conectar la página de una empresa

<span class="badge plan">Planeado</span>

1. En **Configuración → Integraciones**, la empresa pulsa **Conectar Facebook e Instagram**.
2. Inicia sesión con Facebook y elige la página (y su formulario) que quiere conectar.
3. Machea guarda el token de la página **cifrado** y suscribe su app al campo `leadgen` de esa página:

```text
POST https://graph.facebook.com/v{VERSION}/{PAGE_ID}/subscribed_apps
     ?subscribed_fields=leadgen&access_token={TOKEN_DE_LA_PAGINA}
```

4. Se guarda el enlace `page_id → empresa`, que es lo que permite enrutar cada lead a la empresa correcta.

## Alternativa mientras no hay App Review

Hasta que Meta apruebe los permisos, hay dos salidas:

- **Descarga manual** del archivo CSV desde el Administrador de anuncios e importarlo en el CRM (el import ya omite duplicados).
- **Integración de Meta con un CRM** a través de un conector (Zapier, Make): el cliente lo configura en su cuenta y reenvía a nuestra [puerta de formularios](../senales/formulario-match.html).

## Fuente oficial

- [Lead Ads](https://developers.facebook.com/documentation/ads-commerce/marketing-api/guides/lead-ads)
- [Retrieving Leads](https://developers.facebook.com/documentation/ads-commerce/marketing-api/guides/lead-ads/retrieving)
- [Webhooks para Lead Ads y CRM](https://developers.facebook.com/documentation/ads-commerce/marketing-api/guides/lead-ads/quickstart/webhooks-integration.md)
