-- La demo que se pide en la portada pasa al CRM con su origen (utm, id del anuncio, clic de Meta), para saber qué campaña de
-- Machea la trajo y contarle a Meta en qué quedó. Es la misma función de 20261021130000_crm_interna.sql con ese dato de más.
-- REQUIERE: 20261021130000_crm_interna.sql. Idempotente. No toca las demos que ya están en la bandeja.

create or replace function crm.bandeja_demo(r public.solicitudes_demo)
returns void
language sql
security definer
set search_path = ''
as $$
  select crm.ingresar_interna('demo', r.id::text, jsonb_build_object(
    'telefono_digitos', right(r.telefono, 10), 'nombre', r.nombre, 'correo', r.correo, 'empresa', r.empresa,
    'sitio', r.sitio, 'tipo_empresa', r.tipo_empresa, 'problema', r.problema, 'fuente_leads', r.fuente_leads,
    'pauta_mensual', r.pauta_mensual, 'leads_mes', r.leads_mes, 'crm', r.crm, 'origen', r.origen))
$$;
revoke all on function crm.bandeja_demo(public.solicitudes_demo) from public, anon, authenticated, crm_app;
