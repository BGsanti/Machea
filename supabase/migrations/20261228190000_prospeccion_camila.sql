-- Prospección del CRM conectada con Camila: el CRM de Machea pone y saca empresas de su cola de llamadas.
--
-- Requiere 20261021130000_crm_interna.sql, 20261109120000_exclusiones_y_programados.sql y las migraciones del CRM (0015).
--
-- Todo pasa en la misma transacción del CRM: si alguien responde por LinkedIn o por correo, o pide que no lo contacten, la
-- empresa sale de la cola en ese instante. Estas funciones solo sirven a la empresa que tenga la fuente `interna`.
-- Poner en la cola NO llama: llama el backend, con su horario, sus topes y CAPTACION_LISTA_FRIA=true.
-- Idempotente.

/* Pone (o mueve de fecha) una empresa en la cola. Solo teléfonos de la empresa, nunca el de una persona. Devuelve cómo quedó:
   en_cola, llamando, excluido (pidieron no ser contactados), ya_hablo, agotado (3 intentos), sin_telefono o sin_permiso. */
create or replace function crm.camila_encolar(p_empresa uuid, p_prospecto uuid, p_telefono text, p_fecha date)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_p crm.prospectos;
  v public.prospectos;
  v_turno timestamptz := (p_fecha + time '08:05') at time zone 'America/Bogota';
begin
  if not exists (select 1 from crm.empresa_fuentes f where f.empresa_id = p_empresa and f.tipo = 'interna' and f.slug = 'machea') then
    return 'sin_permiso';
  end if;
  select * into v_p from crm.prospectos where id = p_prospecto and empresa_id = p_empresa and not no_contactar;
  if v_p.id is null or p_telefono is null or p_telefono !~ '^[0-9]{10}$' or not (v_p.telefonos @> to_jsonb(array[p_telefono])) then
    return 'sin_telefono';
  end if;
  if exists (select 1 from public.contactos_excluidos where telefono_digitos = p_telefono) then
    return 'excluido';
  end if;
  insert into public.prospectos (telefono, empresa, tipo_empresa, ciudad, sitio, origen, estado, proximo_intento)
  select p_telefono, rpad(left(v_p.nombre, 200), greatest(2, length(left(v_p.nombre, 200))), '.'),
         case when v_p.tipo in ('inmobiliaria', 'constructora') then v_p.tipo else 'otro' end,
         left(v_p.ciudad, 120), left(v_p.sitio_web, 300), 'lista_frio', 'en_cola', v_turno
  where not exists (select 1 from public.prospectos where right(telefono, 10) = p_telefono)
  on conflict (telefono) do nothing;
  if found then
    return 'en_cola';
  end if;
  select * into v from public.prospectos where right(telefono, 10) = p_telefono order by actualizado_en desc limit 1 for update;
  if v.estado = 'llamando' then
    return 'llamando';
  elsif v.estado in ('no_contactar', 'numero_invalido') then
    return 'excluido';
  elsif v.origen <> 'lista_frio' or v.estado in ('calificado', 'demo_agendada', 'no_interesado') then
    return 'ya_hablo';
  elsif v.intentos >= 3 then
    return 'agotado';
  end if;
  update public.prospectos set estado = 'en_cola', proximo_intento = v_turno, actualizado_en = now() where id = v.id;
  return 'en_cola';
end;
$$;

/* Saca de la cola. Con p_excluir, además, ningún agente vuelve a contactar esos números; devuelve los que quedaron excluidos ahora. */
create or replace function crm.camila_sacar(p_empresa uuid, p_telefonos text[], p_excluir boolean)
returns text[]
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_nuevos text[] := '{}';
begin
  if not exists (select 1 from crm.empresa_fuentes f where f.empresa_id = p_empresa and f.tipo = 'interna' and f.slug = 'machea') then
    return v_nuevos;
  end if;
  if p_excluir then
    with x as (
      insert into public.contactos_excluidos (telefono_digitos, origen, motivo)
      select distinct t, 'manual', 'prospeccion' from unnest(p_telefonos) t where t ~ '^[0-9]{10}$'
      on conflict do nothing
      returning telefono_digitos
    )
    select coalesce(array_agg(telefono_digitos), '{}') into v_nuevos from x;
    update public.prospectos set estado = 'no_contactar', proximo_intento = null, actualizado_en = now()
    where right(telefono, 10) = any (p_telefonos) and estado <> 'no_contactar';
  else
    -- «contactado»: el equipo ya le habló por otro lado. Si justo la está llamando, el backend no la vuelve a encolar.
    update public.prospectos set estado = 'contactado', proximo_intento = null, actualizado_en = now()
    where right(telefono, 10) = any (p_telefonos) and origen = 'lista_frio' and estado in ('nuevo', 'en_cola', 'llamando');
  end if;
  return v_nuevos;
end;
$$;

/* Deshace una exclusión marcada por error desde Prospección. Nunca toca las que pidió la persona a un agente o por WhatsApp. */
create or replace function crm.camila_reincluir(p_empresa uuid, p_telefonos text[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from crm.empresa_fuentes f where f.empresa_id = p_empresa and f.tipo = 'interna' and f.slug = 'machea') then
    return;
  end if;
  with x as (
    delete from public.contactos_excluidos
    where telefono_digitos = any (p_telefonos) and origen = 'manual' and motivo = 'prospeccion'
    returning telefono_digitos
  )
  update public.prospectos p set estado = 'contactado', actualizado_en = now()
  from x where right(p.telefono, 10) = x.telefono_digitos and p.estado = 'no_contactar';
end;
$$;

revoke all on function crm.camila_encolar(uuid, uuid, text, date) from public, anon, authenticated;
revoke all on function crm.camila_sacar(uuid, text[], boolean) from public, anon, authenticated;
revoke all on function crm.camila_reincluir(uuid, text[]) from public, anon, authenticated;
grant execute on function crm.camila_encolar(uuid, uuid, text, date) to crm_app;
grant execute on function crm.camila_sacar(uuid, text[], boolean) to crm_app;
grant execute on function crm.camila_reincluir(uuid, text[]) to crm_app;

-- La bandeja lleva también cuándo vuelve a llamar, para que Prospección muestre la fecha.
create or replace function crm.bandeja_prospecto(r public.prospectos)
returns void
language sql
security definer
set search_path = ''
as $$
  select crm.ingresar_interna('prospecto', r.id::text, jsonb_build_object(
    'telefono_digitos', right(r.telefono, 10), 'empresa', r.empresa, 'tipo_empresa', r.tipo_empresa, 'ciudad', r.ciudad,
    'sitio', r.sitio, 'contacto_nombre', r.contacto_nombre, 'contacto_cargo', r.contacto_cargo, 'correo', r.correo,
    'estado', r.estado, 'score', r.score, 'puntos', r.puntos, 'calificacion', r.calificacion, 'notas', r.notas,
    'origen', r.origen, 'proximo_intento', r.proximo_intento))
$$;
revoke all on function crm.bandeja_prospecto(public.prospectos) from public, anon, authenticated, crm_app;
