# WhatsApp de las demostraciones: textos y puesta en marcha

Camila escribe por WhatsApp a quien **pidió una demostración** de Machea: confirma la cita, la recuerda y
pide una hora si no quedó agendada. El código está en `backend/api/seguimiento.py` y viene **apagado**.
Cómo decide qué enviar: `docs/agente-captacion.md` §7.

## 1. Los cuatro mensajes

Para los cuatro, en Dapta → **Text Agents → Templates → New**:

- Idioma: **español**. Categoría: **Utility**. Tipo: **Standard**.
- Nota al pie (*Footer note*): `Si no quieres más mensajes, responde BAJA.`
- Los campos entre llaves se insertan escribiendo `/`, con ese mismo nombre.
- Ejemplos para revisión (*Sample*): `nombre` = Maria · `empresa` = Constructora Ejemplo ·
  `fecha` = martes 24 de noviembre · `hora` = 4:00 p. m. Nunca datos de una persona real.

### `machea_demo_confirmada`

```
Hola {{nombre}}, soy Camila, la asistente virtual de Machea. Tu demostración para {{empresa}} quedó agendada.
Día: {{fecha}}
Hora: {{hora}}
Si necesitas cambiarla, respóndeme por aquí.
```

### `machea_demo_pendiente`

```
Hola {{nombre}}, soy Camila, la asistente virtual de Machea. Pediste una demostración para {{empresa}} y todavía no tiene hora. Dura 20 minutos. ¿Qué día y a qué hora te queda bien?
```

### `machea_reactivacion` (categoría *Marketing*)

Para leads fríos a los que Camila no alcanzó a llamar. Variables: `nombre`, `empresa`.

```
Hola {{nombre}} 👋 Soy Camila, la asistente virtual de Machea. Te llamé para retomar lo de {{empresa}} y no logré hablar contigo 📞 ¿Quieres ver en 20 minutos cómo contactar a tus leads en segundos? Respóndeme con el día y la hora que te sirvan. Si prefieres que no te escribamos, responde BAJA.
```

### `machea_demo_recordatorio_fecha`

```
Hola {{nombre}}, soy Camila, la asistente virtual de Machea. Te recuerdo tu demostración.
Día: {{fecha}}
Hora: {{hora}}
Si necesitas cambiarla, respóndeme por aquí.
```

### `machea_demo_recordatorio`

```
Hola {{nombre}}, soy Camila, la asistente virtual de Machea. Hoy es tu demostración.
Hora: {{hora}}
Si necesitas cambiarla, respóndeme por aquí.
```

Meta revisa cada mensaje (de minutos a 24 horas) y puede pasar `machea_demo_pendiente` a categoría
*Marketing*, que cuesta más.

## 2. Conectar el número

Antes: computador, ventanas emergentes permitidas para `app.dapta.ai`, el celular con la app **WhatsApp
Business** y el número, y acceso de administrador al portafolio de Meta.

1. Dapta → **Text Agents → Channels → WhatsApp Business → View numbers → Connect number**.
2. Elegir **Connect WhatsApp Business App**: así el número sigue funcionando en el celular.
3. En la ventana de Meta: portafolio **«Machea 2»** (no «Machea», que está restringido), sitio
   `https://www.machea.co`, y escanear el código QR desde el celular.
4. Agregar el **método de pago** de Meta. Sin él no se envía nada.
5. Asignar el agente **Camila Texto** al número y probarlo desde otro celular.

Hay que enviar un mensaje desde la app al menos cada 14 días o la conexión puede caerse.
Fuente: [guía de Dapta](https://docs.dapta.ai/ai-text-agents/channels/connect-your-agent-with-whatsapp)
y [sus plantillas](https://docs.dapta.ai/ai-text-agents/channels/message-templates).

## 3. El flujo que envía

En Dapta, un flow «Machea - WhatsApp de Camila»: disparador HTTP → condición según `plantilla` → un nodo
**Send Whatsapp Template v2** por mensaje, enviando a `telefono`.

El servidor manda además `nombre`, `empresa`, `fecha` y `hora` para el mensaje, y `nombre_contacto`,
`demo_agendada`, `fecha_hora_demo` y `resumen` como contexto para Camila Texto.

En el agente **Camila Texto**, declarar la variable `telefono` en su análisis y poner este webhook:
`https://<api>/webhooks/dapta/texto?k=<TEXTO_WEBHOOK_SECRET>&agente=camila`

## 4. Encenderlo (Render)

| Variable | Valor |
|---|---|
| `DAPTA_WHATSAPP_CAMILA_FLOW_URL` | La URL del flow. Es secreta. |
| `TEXTO_WEBHOOK_SECRET` | Texto al azar de 24 caracteres o más. |
| `CAPTACION_WHATSAPP` | `true` (de último; `false` lo apaga) |

`CAPTACION_WHATSAPP_FRIO` se queda apagado.

**Para que salga algún mensaje**, Camila (la de voz) tiene que estar llamando a quien pide la demo
(`CAPTACION_LLAMAR_DEMOS=true`, con sus tablas en Supabase), y un reloj externo tiene que llamar a
`POST /api/captacion/cola` cada 10 minutos para los recordatorios y lo que quedó fuera de horario.
Ver `docs/agente-captacion.md` §6.

## 5. Prueba

Pedir una demo desde la página con el celular de alguien del equipo, en horario hábil: debe llamar Camila y,
al colgar, llegar el WhatsApp.
