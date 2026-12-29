-- De qué anuncio vino quien pide la demo.
--
-- La portada manda dentro de `origen` una llave `atribucion` (utm, ids de campaña, conjunto y anuncio, fbclid, cookies del
-- píxel, id del evento y si aceptó el píxel). Con eso el CRM sabe de qué anuncio salió cada lead y puede avisarle a Meta.
--   1. solicitar_demo: `origen` pasa de 1.000 a 4.000 caracteres (con la atribución no cabía y se descartaba entero).
--   2. crm.bandeja_demo: esa llave viaja al CRM.
-- Misma firma y mismos permisos: la portada anterior sigue funcionando igual. Es idempotente.

create or replace function public.solicitar_demo(
  p_nombre        text,
  p_telefono      text,
  p_correo        text,
  p_empresa       text    default null,
  p_sitio         text    default null,
  p_tipo_empresa  text    default null,
  p_problema      text    default null,
  p_fuente_leads  text    default null,
  p_pauta_mensual text    default null,
  p_leads_mes     integer default null,
  p_crm           text    default null,
  p_origen        jsonb   default '{}'::jsonb
)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_nombre   text := left(trim(coalesce(p_nombre, '')), 120);
  v_telefono text := regexp_replace(coalesce(p_telefono, ''), '\D', '', 'g');
  v_correo   text := lower(trim(coalesce(p_correo, '')));
  v_origen   jsonb := coalesce(p_origen, '{}'::jsonb);
begin
  if length(v_nombre) < 2 then
    raise exception 'nombre invalido';
  end if;
  if length(v_telefono) = 12 and left(v_telefono, 2) = '57' then
    v_telefono := substr(v_telefono, 3);
  end if;
  if v_telefono !~ '^3[0-9]{9}$' then
    raise exception 'telefono invalido';
  end if;
  if v_correo !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or length(v_correo) > 254 then
    raise exception 'correo invalido';
  end if;
  if jsonb_typeof(v_origen) <> 'object' or length(v_origen::text) > 4000 then
    v_origen := '{}'::jsonb;
  end if;

  if (select count(*) from public.solicitudes_demo
       where telefono = v_telefono and creado_en > now() - interval '1 day') >= 3 then
    raise exception 'demasiadas solicitudes de este celular';
  end if;
  if (select count(*) from public.solicitudes_demo
       where creado_en > now() - interval '1 hour') >= 300 then
    raise exception 'demasiadas solicitudes, intenta mas tarde';
  end if;

  insert into public.solicitudes_demo
    (nombre, telefono, correo, empresa, sitio, tipo_empresa, problema,
     fuente_leads, pauta_mensual, leads_mes, crm, origen)
  values
    (v_nombre, v_telefono, v_correo,
     nullif(left(trim(coalesce(p_empresa, '')), 200), ''),
     nullif(left(trim(coalesce(p_sitio, '')), 300), ''),
     nullif(left(trim(coalesce(p_tipo_empresa, '')), 200), ''),
     nullif(left(trim(coalesce(p_problema, '')), 200), ''),
     nullif(left(trim(coalesce(p_fuente_leads, '')), 200), ''),
     nullif(left(trim(coalesce(p_pauta_mensual, '')), 200), ''),
     case when p_leads_mes between 0 and 1000000 then p_leads_mes end,
     nullif(left(trim(coalesce(p_crm, '')), 200), ''),
     v_origen);

  return true;
end;
$$;

create or replace function crm.bandeja_demo(r public.solicitudes_demo)
returns void
language sql
security definer
set search_path = ''
as $$
  select crm.ingresar_interna('demo', r.id::text, jsonb_build_object(
    'telefono_digitos', right(r.telefono, 10), 'nombre', r.nombre, 'correo', r.correo, 'empresa', r.empresa,
    'sitio', r.sitio, 'tipo_empresa', r.tipo_empresa, 'problema', r.problema, 'fuente_leads', r.fuente_leads,
    'pauta_mensual', r.pauta_mensual, 'leads_mes', r.leads_mes, 'crm', r.crm, 'atribucion', r.origen->'atribucion'))
$$;
