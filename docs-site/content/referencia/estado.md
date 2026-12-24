title: Estado actual y pendientes
description: Qué funciona hoy, qué está planeado y qué falta para el 13 de enero.

# Estado actual y pendientes

Actualizado el **23 de diciembre de 2026**. Los pilotos arrancan el **13 de enero de 2027** (30 a 40 pilotos de 25 días, tope de 30 leads cada uno).

## Resumen

| Área | Estado | Nota |
|---|---|---|
| Landing, demo con marca y quiz | <span class="badge ok">Existe hoy</span> | En producción |
| CRM (bandeja, leads, agenda, formularios) | <span class="badge ok">Existe hoy</span> | En producción |
| Estado de alta por empresa | <span class="badge ok">Existe hoy</span> | En el CRM; falta poner las claves en producción |
| Creación automática de agentes | <span class="badge ok">Existe hoy</span> | **Apagada**; falta probar con una cuenta real |
| Webhooks de Dapta | <span class="badge ok">Existe hoy</span> | Funcionando |
| Seguimiento por WhatsApp tras la llamada | <span class="badge ok">Existe hoy</span> | Se enciende con `DAPTA_WHATSAPP_FLOW_URL` |
| Lista de exclusión y horario legal | <span class="badge ok">Existe hoy</span> | Ley 2300 |
| WhatsApp propio por empresa (modo B) | <span class="badge plan">Planeado</span> | Espera la constitución de Machea |
| Meta Lead Ads → CRM | <span class="badge plan">Planeado</span> | Espera App Review |
| Pixel y API de Conversiones | <span class="badge ok">Hoy</span> | En el CRM (Configuración → Meta). Pide correr la migración `0011_meta_pixel`. Sin App Review: la empresa pega su ID de píxel y su token |
| Instagram y Messenger | <span class="badge plan">Planeado</span> | Segunda fase |

## Para el 13 de enero (camino mínimo)

Los pilotos corren en el **modo A**: Dapta tiene la línea y el alta de WhatsApp es manual (~15 min por cliente). Para eso falta:

- [ ] Poner `AGENTES_CRM_SECRET` (mismo valor) en Render y en Vercel, y redesplegar Render.
- [ ] Probar el alta de agentes con una cuenta nueva y borrar los agentes de prueba en Dapta.
- [ ] Encender `AGENTES_AUTO` si la prueba sale bien.
- [ ] Que el *flow* de llamadas reciba el `agent_id` de cada empresa.
- [ ] Pagar Dapta Pro (13 de enero).
- [ ] Tener a cada piloto con su número, su WhatsApp y sus plantillas listos antes de su fecha.

## Para el modo B (WhatsApp propio) — después de enero

| # | Paso | Responsable | Depende de |
|---|---|---|---|
| 1 | Constituir Machea (SAS) | Carlos | — |
| 2 | Contrato de encargo de datos y política de datos | Carlos | 1 |
| 3 | Portafolio de negocio en Meta y verificación | Juan + Carlos | 1 |
| 4 | Crear la Meta App y registrarse como Tech Provider | Juan | 3 |
| 5 | App Review y Access Verification | Juan | 4 |
| 6 | Construir el endpoint de webhooks y la tabla de canales | Equipo técnico | 4 |
| 7 | Embedded Signup en el CRM | Santiago Díaz | 5 |
| 8 | Runtime de agentes propio (`AgentRuntime`) | Juan | 6 |
| 9 | Migrar los pilotos del modo A al B sin que lo noten | Juan | 7, 8 |

## Para Lead Ads y el Pixel

1. Crear el Pixel o dataset de cada empresa y un token de CAPI (sin App Review).
2. Enviar `Lead` por servidor desde el CRM, con el `event_id` del formulario.
3. Pedir los permisos de Lead Ads en el App Review.
4. Construir `/webhooks/meta/leadgen` y la conexión de páginas.

## Riesgos

| Riesgo | Efecto | Mitigación |
|---|---|---|
| Machea no constituida | Bloquea Tech Provider, verificación y contratos | Es la primera tarea de Carlos |
| App Review de Meta tarda o rechaza | Retrasa Lead Ads y modo B | Empezar temprano; mientras tanto, CSV y conectores |
| Caja insuficiente para 30–40 pilotos | No alcanzan los créditos de Dapta | Escalonar las entradas o sumar caja |
| Cambios de tarifas o reglas de Meta | Cambia el costo por mensaje | Revisar la tarifa vigente antes de cotizar |
| Un secreto filtrado | Puerta abierta | Rotación documentada, ver [Variables](variables.html) |
| Número con mala calidad | Pierde capacidad de envío | Autorización, horario legal y pocos mensajes por persona |

## Cómo mantener esta documentación

Esta documentación vive en el repositorio, en la carpeta `docs-site/`. Para cambiarla se edita el archivo `.md` de la página y se vuelve a generar el sitio:

```bash
cd docs-site
pip install markdown pygments
python build.py
```

Regla del equipo: **cuando algo pase de «Planeado» a «Existe hoy», se cambia la etiqueta en el mismo PR que lo construye.** Así la documentación nunca promete lo que no existe.
