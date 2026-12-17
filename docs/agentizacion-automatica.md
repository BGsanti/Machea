# Agentización automática: un agente de voz por empresa

**Estado: fase 1 construida y apagada.** No se ha probado contra el Dapta real; sin `AGENTES_AUTO=true` no crea nada.

## Cómo funciona
`POST /api/admin/cuentas/{id}/aprobar` → `cuentas.al_decidir` → `app._avisar_decision` → `agentes.al_aprobar(cuenta)`:
1. Arma el perfil de la empresa (`perfil_desde_cuenta`).
2. Llena `backend/dapta/plantilla-manuela-empresa.md` (tokens `[[EMPRESA]]`, `[[TIPO]]`, `[[CIUDAD]]`, `[[HORARIO_ASESORES]]`; las `{{variables}}` de cada llamada se dejan para el flow).
3. Busca en Dapta un agente con el mismo nombre (`Manuela — <empresa> (<id de cuenta>)`). Si existe, no crea otro.
4. Crea el agente de voz (`create_voice_agent`, billable) con las variables post-llamada y el webhook de Render.
5. Anota el resultado en la actividad de /admin (`agente_empresa`). Nunca tumba la aprobación.

**Por qué al aprobar y no al registrarse:** registrarse es público y cada agente es un recurso facturable sin idempotencia en Dapta.

## Para encenderlo (en Render)
`AGENTES_AUTO=true`, `DAPTA_API_KEY` (clave de MCP del workspace correcto), `AGENTES_WEBHOOK_URL` (https, el `/webhooks/dapta/resultado`), `MANUELA_WEBHOOK_SECRET` (ya existe). Probar antes con una cuenta de prueba y borrar el agente creado.

## Lo que falta (fase 2)
- El registro no pide nombre de empresa, ciudad, sitio ni proyectos: hoy el nombre sale del usuario. Hay que pedirlos en el alta.
- Tabla `agentes_cliente` en Supabase (cuenta → agente, plantilla, estado) y botón «reintentar» en /admin. Hoy el rastro es la actividad del panel y el nombre del agente.
- Que el flow `Machea - Disparador de llamadas` use el agente de la empresa en vez del único Manuela.
- Agente de texto/WhatsApp (dos pasos preview→commit). La línea de WhatsApp, las plantillas de Meta y el número se compran a mano.
- Prueba automática tras crear (llamada web de prueba) y activar solo si pasa.
- Revisión legal: cómo se presenta Manuela («de la empresa» vs «con tecnología de Machea»).
- Cambiar la fuente de verdad: hoy los docs dicen que es Dapta; con esto, la plantilla del repo.

## Estado de Dapta al diseñar esto (2026-12-17)
Solo existe «Manuela — Machea»; Camila no aparece en el workspace conectado y el post-call webhook de Manuela está vacío (el guardado desde la interfaz de Dapta lo borra).
