-- Casilla aparte y opcional del formulario: «Autorizo a [empresa] y a Machea, su asistente virtual de voz, a llamarme
-- ahora mismo, también fuera del horario habitual, al número que dejé y a grabar la llamada».
--
-- Guarda la prueba de lo que la persona aceptó: la versión y el texto exacto que vio y cuándo lo marcó
-- (backend/api/llamadas.py, nueva_solicitud). Solo se llenan cuando la casilla se marcó y el servidor tiene
-- encendido LLAMADA_INMEDIATA_CON_AUTORIZACION=1; mientras tanto el backend no escribe estas columnas.
--
-- APLICAR ESTA MIGRACIÓN ANTES de encender esa variable. No toca filas existentes.

alter table public.solicitudes_llamada
  add column if not exists autoriza_llamada_inmediata   boolean,
  add column if not exists version_autorizacion_llamada text,
  add column if not exists texto_autorizacion_llamada   text,
  add column if not exists autorizacion_llamada_en      timestamptz;

comment on column public.solicitudes_llamada.autoriza_llamada_inmediata is
  'true: la persona marcó la casilla de llamada inmediata (también fuera del horario habitual). null: no la marcó o no existía.';
