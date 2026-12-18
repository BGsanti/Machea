-- Agentes de Dapta de cada empresa cliente (api/agentes.py). Una fila por cuenta y canal (voz | texto).
--
-- Para qué: saber qué agente es de quién (para llamar con el agente de la empresa), no crear dos veces el mismo y poder
-- reintentar los que fallaron. Guarda solo ids y estado: ninguna clave ni prompt.
--
-- Mismo criterio de seguridad que el resto del esquema `acceso`: sin acceso para anon/authenticated y RLS activado;
-- solo entra el backend con DATABASE_URL.

create table if not exists acceso.agentes_cliente (
  cuenta_id   uuid        not null references acceso.cuentas(id) on delete cascade,
  canal       text        not null check (canal in ('voz', 'texto')),
  estado      text        not null check (estado in ('creado', 'error', 'incompleto')),
  agente_id   text,                                   -- id del agente en Dapta (null mientras no se haya creado)
  plantilla   text,                                   -- versión de la plantilla con la que se creó
  detalle     text,                                   -- por qué falló o qué revisar
  creado_en   timestamptz not null default now(),
  actualizado timestamptz not null default now(),
  primary key (cuenta_id, canal)
);

alter table acceso.agentes_cliente enable row level security;
revoke all on acceso.agentes_cliente from public, anon, authenticated;

comment on table acceso.agentes_cliente is
  'Agentes de voz y texto de Dapta por empresa cliente. Los crea api/agentes.py al aprobar la cuenta.';
