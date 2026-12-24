-- Inscripciones al webinar (www.machea.co/webinar) y pedidos de piloto que salen de él.
-- Escribe SOLO el backend (api/webinar.py) con la clave service_role. Cerrada al navegador: RLS sin políticas.
-- Mientras no se corra, la página guarda por el otro camino (solicitar_demo), sin correo de confirmación.
-- Idempotente: se puede volver a correr. No toca ninguna otra tabla.
create table if not exists public.inscripciones_webinar (
  id               uuid primary key default gen_random_uuid(),
  creado_en        timestamptz not null default now(),
  edicion          text not null check (length(edicion) between 3 and 40),
  nombre           text not null check (length(nombre) between 2 and 120),
  empresa          text not null check (length(empresa) between 2 and 200),
  sector           text not null check (sector in ('inmobiliaria', 'constructora', 'otro')),
  correo           text not null check (correo = lower(correo) and length(correo) <= 254),
  telefono         text not null check (telefono ~ '^3[0-9]{9}$'),
  quiere           text not null default 'webinar' check (quiere in ('webinar', 'piloto')),
  -- La autorización para el webinar es obligatoria; la comercial es aparte y opcional (Ley 1581 de 2012).
  autorizo_en      timestamptz not null default now(),
  acepta_contacto  boolean not null default false,
  origen           jsonb not null default '{}'::jsonb,
  avisos           jsonb not null default '[]'::jsonb,   -- recordatorios ya enviados
  baja             boolean not null default false,       -- pidió no recibir más correos
  unique (edicion, correo)
);
alter table public.inscripciones_webinar enable row level security;
revoke all on public.inscripciones_webinar from anon, authenticated;
comment on table public.inscripciones_webinar is 'Inscritos al webinar de Machea y pedidos de piloto. Solo la usa el backend (api/webinar.py).';
