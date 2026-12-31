-- Une los dos cambios de crm.bandeja_demo: 20261229120000_atribucion_demo.sql manda `atribucion` (la visita completa y si aceptó el
-- píxel) y 20261231120000_demo_con_origen.sql manda `origen` (los utm de siempre, aunque el script no haya cargado). El CRM usa los dos.
-- Producción ya la tiene así desde el 31 de diciembre de 2026. Idempotente.

create or replace function crm.bandeja_demo(r public.solicitudes_demo)
returns void
language sql
security definer
set search_path = ''
as $$
  select crm.ingresar_interna('demo', r.id::text, jsonb_build_object(
    'telefono_digitos', right(r.telefono, 10), 'nombre', r.nombre, 'correo', r.correo, 'empresa', r.empresa,
    'sitio', r.sitio, 'tipo_empresa', r.tipo_empresa, 'problema', r.problema, 'fuente_leads', r.fuente_leads,
    'pauta_mensual', r.pauta_mensual, 'leads_mes', r.leads_mes, 'crm', r.crm, 'origen', r.origen,
    'atribucion', r.origen->'atribucion'))
$$;
revoke all on function crm.bandeja_demo(public.solicitudes_demo) from public, anon, authenticated, crm_app;
