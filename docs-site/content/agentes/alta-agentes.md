title: Alta de agentes y estado de alta
description: Cómo se crean automáticamente los agentes de cada empresa y cómo se ve el avance dentro del CRM.

# Alta de agentes y estado de alta

<span class="badge ok">Existe hoy</span> (los agentes automáticos están **apagados** hasta probarlos con una cuenta real)

Cuando una empresa termina su bienvenida en el CRM, Machea le crea **dos agentes propios**: uno de voz y uno de texto (WhatsApp), a partir de una plantilla única para todas las empresas. Esta página explica cómo funciona y cómo se muestra el avance.

## El recorrido completo

```text
Empresa termina la bienvenida (CRM)
   │  completarBienvenida
   ▼
POST /api/agentes/aprovisionar   (backend, secreto compartido)        202 en_curso
   │
   ├─► crea agente de VOZ   (Dapta, facturable)
   ├─► crea agente de TEXTO (Dapta)
   └─► anota ambos en acceso.agentes_cliente
   │
   ▼
POST /crm/api/alta   {empresaId, paso: "agentes", estado: "listo" | "error"}
   │
   ▼
La tarjeta «Puesta en marcha» de la empresa muestra el avance
```

## 1. El pedido desde el CRM

```text
POST https://machea-api.onrender.com/api/agentes/aprovisionar
X-Machea-Secreto: <AGENTES_CRM_SECRET>
```

```json
{ "cuentaId": "uuid-de-la-empresa", "nombre": "Mi Inmobiliaria", "sitio": "mi-inmobiliaria.com" }
```

| Código | Significa |
|---|---|
| `202` + `en_curso` | Aceptado; los agentes se crean en segundo plano |
| `202` + `apagado` | `AGENTES_AUTO` está apagado: no se creó nada |
| `401` | Secreto incorrecto |
| `404` | La empresa no existe o todavía no está aprobada |
| `422` | `cuentaId` no es un UUID |
| `503` | Sin `AGENTES_CRM_SECRET` o sin conexión a la base |

**Es idempotente.** Antes de crear, se mira en `acceso.agentes_cliente` y luego se busca en Dapta un agente con el mismo nombre (`Manuela — <empresa> (<id>)`). Repetir el pedido no crea un segundo agente.

!!! warning "Cada agente de voz es un recurso facturable"
    Crear un agente en Dapta cuesta. Por eso la creación está tras tres compuertas: un secreto compartido, que la empresa esté **aprobada**, y el interruptor `AGENTES_AUTO=true`. Se prueba siempre con una cuenta de prueba y se **borra** el agente creado.

## 2. La plantilla única

Hay una plantilla por canal, para todas las empresas:

- `backend/dapta/plantilla-manuela-empresa.md` (voz)
- `backend/dapta/plantilla-manuela-texto-empresa.md` (texto)

Solo cambian tres datos por empresa: **nombre**, **tipo** (inmobiliaria o constructora) y **ciudad**, más el horario de los asesores. Los textos `[[EMPRESA]]`, `[[TIPO]]`, `[[CIUDAD]]` y `[[HORARIO_ASESORES]]` se reemplazan al crear el agente; las `{{variables}}` de cada llamada se dejan para el flow.

La plantilla del repositorio es la **fuente de verdad**, no Dapta. Eso es lo que permite, más adelante, llevar los mismos agentes a un runtime propio sin reescribirlos.

## 3. El aviso de vuelta al CRM

Al terminar, el backend llama al CRM:

```text
POST https://www.machea.co/crm/api/alta
x-machea-secreto: <AGENTES_CRM_SECRET>
```

```json
{ "empresaId": "uuid", "paso": "agentes", "estado": "listo" }
```

Si falló un canal, el estado es `error` y la `nota` dice cuál («No se pudo crear el agente de voz… Machea lo revisa»), **sin datos internos de Dapta**. Si el propio aviso falla, queda en el registro del servidor y el paso sigue en «lo estamos resolviendo»; se corrige a mano con la misma llamada.

## 4. El estado de alta en el CRM

La tarjeta **Puesta en marcha de tu cuenta** aparece en Inicio hasta completarla y también en Configuración. Tiene cuatro pasos, guardados en `configuracion.onboarding.alta`:

| Paso | Lo hace | Se automatiza hoy |
|---|---|---|
| `agentes` | Machea | **Sí**: se crean al terminar la bienvenida |
| `numero` | La empresa | No: escribe su número colombiano y Machea lo verifica con una llamada |
| `whatsapp` | La empresa | No: se conecta en una llamada de unos 15 minutos |
| `plantillas` | Machea | No: Meta aprueba cada mensaje (horas o días) |

Estados posibles de cada paso: `pendiente`, `cliente` (le toca a la empresa), `revision` (Machea lo está revisando), `listo`, `error`.

!!! note "Quién puede qué"
    La empresa solo puede dejar un paso en **revisión**. **Solo Machea lo pasa a `listo`**, con `POST /crm/api/alta`. Así nadie se marca a sí mismo como listo.

### Cambiar un paso (equipo de Machea)

```text
POST https://www.machea.co/crm/api/alta
x-machea-secreto: <AGENTES_CRM_SECRET>
```

```json
{ "empresaId": "uuid", "paso": "numero", "estado": "listo", "nota": "Número verificado el 13-ene" }
```

| Código | Significa |
|---|---|
| `200` | Aplicado |
| `401` | Secreto incorrecto |
| `404` | Esa empresa no existe |
| `422` | Paso o estado inválido |
| `503` | No hay secreto configurado en el CRM |

## 5. Aviso al equipo

Cuando una empresa envía su número o marca un paso, el CRM puede avisar al equipo de Machea por un webhook (por ejemplo, un canal de chat). Se activa con `ALTA_AVISO_URL` (debe ser **https**). Envía `POST {"text": "…"}` con un tope de 500 caracteres y 3 segundos de espera, y **nunca** rompe la acción de la empresa si falla.

## Para encenderlo en producción

1. Poner el **mismo** `AGENTES_CRM_SECRET` (24 o más caracteres) en **Render** y en **Vercel** (proyecto `machea2`).
2. Opcional: `ALTA_AVISO_URL` en Vercel y `CRM_URL` en Render.
3. Redesplegar Render.
4. Probar con **una cuenta de prueba** y borrar los agentes creados en Dapta.
5. Solo si salió bien: `AGENTES_AUTO=true`.

## Lo que sigue pendiente

- Que el *flow* de llamadas reciba el `agent_id` de la empresa y llame con **su** agente (hoy llama siempre con la misma Manuela).
- Reintentar el aviso al CRM si falla (hoy se intenta una vez).
- Botón de **reintentar** en el panel de administración.
- Una llamada web de prueba automática y activar el agente solo si pasa.
- Llevar los agentes a un runtime propio (capa `AgentRuntime`) para no depender de Dapta.
