import { and, eq, sql } from "drizzle-orm";
import { bd } from "@/db/cliente";
import { configuracion, usuarios } from "@/db/esquema";
import { reactivar } from "../conexiones/reactivar";
import { ZONA_HORARIA } from "../fechas";
import { urlApi } from "../servidor/agentes";
import { avisar } from "../servidor/reparto";
import { diaDeCorrer, leerAjustes, type Automatizaciones } from "./ajustes";
import { esDeMachea, reactivarConCamila } from "./camila-llama";
import { avanceDocumentos, leerDocumentos } from "./documentos";

export interface Pendientes {
  sinContactar: number;
  citas: number;
  paraHoy: number;
  atrasadas: number;
  documentos: number;
}
export interface ResultadoDiario {
  empresas: number;
  tareas: number;
  resumenes: number;
}

const VACIO: Pendientes = { sinContactar: 0, citas: 0, paraHoy: 0, atrasadas: 0, documentos: 0 };
const CLAVES = Object.keys(VACIO) as (keyof Pendientes)[];
const hay = (p: Pendientes) => CLAVES.some((k) => p[k] > 0);
const sumar = (a: Pendientes, b: Pendientes) => Object.fromEntries(CLAVES.map((k) => [k, a[k] + b[k]])) as unknown as Pendientes;

export function enPalabras(p: Pendientes): string {
  const de = (n: number, uno: string, varios: string) => (n ? `${n} ${n === 1 ? uno : varios}` : null);
  return [
    de(p.sinContactar, "lead sin contactar", "leads sin contactar"),
    de(p.citas, "cita hoy", "citas hoy"),
    de(p.paraHoy, "tarea para hoy", "tareas para hoy"),
    de(p.atrasadas, "tarea atrasada", "tareas atrasadas"),
    de(p.documentos, "crédito con documentos pendientes", "créditos con documentos pendientes"),
  ]
    .filter(Boolean)
    .join(" · ");
}

/** Lo que cada persona tiene pendiente hoy. La llave "" es lo que no tiene dueño. */
async function pendientesPorPersona(empresaId: string, dia: string): Promise<Map<string, Pendientes>> {
  const db = await bd();
  const mapa = new Map<string, Pendientes>();
  const anotar = (usuarioId: string | null, cambio: Partial<Pendientes>) => {
    const antes = mapa.get(usuarioId ?? "") ?? VACIO;
    mapa.set(usuarioId ?? "", sumar(antes, { ...VACIO, ...cambio }));
  };

  const leads = await db.execute<{ p: string | null; n: string }>(sql`
    select propietario_id as p, count(*) as n from crm.candidatos
    where empresa_id = ${empresaId} and not convertido and not no_contactar and estado = 'nuevo'
      and primer_contacto_en is null and migrado_de is null
    group by propietario_id`);
  for (const f of leads.rows) anotar(f.p, { sinContactar: Number(f.n) });

  const porHacer = await db.execute<{ p: string | null; hoy: string; atrasadas: string }>(sql`
    select propietario_id as p, count(*) filter (where fecha_vencimiento = ${dia}::date) as hoy,
      count(*) filter (where fecha_vencimiento < ${dia}::date) as atrasadas
    from crm.tareas where empresa_id = ${empresaId} and estado <> 'completada' and fecha_vencimiento <= ${dia}::date
    group by propietario_id`);
  for (const f of porHacer.rows) anotar(f.p, { paraHoy: Number(f.hoy), atrasadas: Number(f.atrasadas) });

  const citas = await db.execute<{ p: string | null; n: string }>(sql`
    select propietario_id as p, count(*) as n from crm.eventos
    where empresa_id = ${empresaId} and (inicio at time zone ${ZONA_HORARIA})::date = ${dia}::date
    group by propietario_id`);
  for (const f of citas.rows) anotar(f.p, { citas: Number(f.n) });

  const papeles = await db.execute<{ p: string | null; documentos: unknown }>(sql`
    select l.propietario_id as p, l.documentos from crm.candidatos l
    where l.empresa_id = ${empresaId} and l.documentos is not null and l.estado <> 'no_calificado'
      and not exists (select 1 from crm.oportunidades o where o.id = l.oportunidad_convertida_id and o.etapa in ('cerrada_ganada', 'cerrada_perdida'))`);
  for (const f of papeles.rows) if (avanceDocumentos(leerDocumentos(f.documentos)).faltan.length) anotar(f.p, { documentos: 1 });

  return mapa;
}

/** El correo sale por el backend de Machea, con texto fijo: solo viajan números y el nombre de la empresa. */
async function correoResumen(para: string, empresa: string, equipo: boolean, p: Pendientes, llamar: typeof fetch): Promise<void> {
  const secreto = (process.env.AGENTES_CRM_SECRET ?? "").trim();
  if (secreto.length < 24) return;
  try {
    await llamar(`${urlApi()}/api/resumen/correo`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-machea-secreto": secreto },
      body: JSON.stringify({ correo: para, empresa, equipo, ...p }),
      signal: AbortSignal.timeout(10_000),
      cache: "no-store",
    });
  } catch (e) {
    console.error("[crm] resumen por correo:", e instanceof Error ? e.message : e);
  }
}

/** A quien manda (dueño y gerentes) lo del equipo; a cada asesor, lo suyo. Si no hay nada, no se molesta a nadie. */
export async function enviarResumen(empresaId: string, dia: string, ajustes: Automatizaciones, empresa: string, llamar: typeof fetch = fetch): Promise<number> {
  const db = await bd();
  const [porPersona, equipo] = await Promise.all([
    pendientesPorPersona(empresaId, dia),
    db.select({ id: usuarios.id, rol: usuarios.rol, email: usuarios.email }).from(usuarios).where(and(eq(usuarios.empresaId, empresaId), eq(usuarios.activo, true))),
  ]);
  const total = [...porPersona.values()].reduce(sumar, VACIO);
  let enviados = 0;
  for (const u of equipo) {
    if (u.rol === "lectura") continue;
    const manda = u.rol === "admin" || u.rol === "gerente";
    const p = manda ? total : (porPersona.get(u.id) ?? VACIO);
    if (!hay(p)) continue;
    await avisar(u.id, manda ? "Resumen del equipo" : "Tu día de hoy", enPalabras(p), "/inicio");
    if (ajustes.resumen.correo) await correoResumen(u.email, empresa, manda, p, llamar);
    enviados++;
  }
  return enviados;
}

/** Pasa leads fríos a llamadas, a nombre de quien declaró la autorización. Se frena si ya hay muchas sin hacer. */
export async function reactivarSolo(empresaId: string, ajustes: Automatizaciones, ahora: Date): Promise<number> {
  const { reactivar: r } = ajustes;
  if (!r.activo || !r.autorizadoPor || !r.autorizadoEn) return 0;
  const db = await bd();
  const [quien] = await db
    .select({ id: usuarios.id, nombre: usuarios.name })
    .from(usuarios)
    .where(and(eq(usuarios.empresaId, empresaId), eq(usuarios.id, r.autorizadoPor), eq(usuarios.activo, true)));
  if (!quien) return 0;
  const porHacer = await db.execute<{ n: string }>(sql`
    select count(*) as n from crm.tareas where empresa_id = ${empresaId} and estado <> 'completada' and origen_externo like 'reactivar:%'`);
  if (Number(porHacer.rows[0]?.n ?? 0) >= r.porDia * 3) return 0;
  const hecho = await reactivar(empresaId, quien, { dias: r.dias, de: "todos", cuantos: r.porDia, porDia: r.porDia, autoriza: true, autorizadoEl: r.autorizadoEn }, ahora);
  return hecho.tareas;
}

/** Lo diario de una empresa, ahora. `dia` es el de Colombia. */
export async function correrEmpresa(empresaId: string, dia: string, ahora: Date, llamar: typeof fetch = fetch): Promise<{ tareas: number; resumenes: number; camila: number; aviso?: string }> {
  const db = await bd();
  const [config] = await db
    .select({ automatizaciones: configuracion.automatizaciones, nombre: configuracion.nombreEmpresa })
    .from(configuracion)
    .where(eq(configuracion.empresaId, empresaId));
  if (!config) return { tareas: 0, resumenes: 0, camila: 0 };
  const ajustes = leerAjustes(config.automatizaciones);
  // Con «que Camila los llame» no quedan tareas para el equipo: si no, a la misma persona la llamarían dos veces.
  const conCamila = ajustes.reactivar.camila === true && (await esDeMachea(empresaId));
  const camila = conCamila ? await reactivarConCamila(empresaId, ajustes, dia, ahora) : { enCola: 0 };
  const tareas = conCamila ? 0 : await reactivarSolo(empresaId, ajustes, ahora);
  const resumenes = ajustes.resumen.activo ? await enviarResumen(empresaId, dia, ajustes, config.nombre, llamar) : 0;
  return { tareas, resumenes, camila: camila.enCola, ...("aviso" in camila && camila.aviso ? { aviso: camila.aviso } : {}) };
}

/**
 * Lo llama el cron de cada pocos minutos; aquí cada empresa corre UNA vez por día hábil (desde las 7 a. m.). El día se
 * anota antes de empezar, así dos llamadas a la vez no repiten nada. Si no alcanza el tiempo, el resto sale en la siguiente.
 */
export async function correrDiarias(ahora = new Date(), limiteMs = 20_000): Promise<ResultadoDiario> {
  const total: ResultadoDiario = { empresas: 0, tareas: 0, resumenes: 0 };
  const dia = diaDeCorrer(ahora);
  if (!dia) return total;
  const db = await bd();
  const inicio = Date.now();
  const faltan = await db.execute<{ empresa_id: string }>(sql`
    select empresa_id from crm.configuracion where coalesce(automatizaciones->>'ultimoDia', '') < ${dia}`);
  for (const { empresa_id } of faltan.rows) {
    if (Date.now() - inicio > limiteMs) break;
    const mia = await db.execute(sql`
      update crm.configuracion set automatizaciones = coalesce(automatizaciones, '{}'::jsonb) || jsonb_build_object('ultimoDia', ${dia}::text)
      where empresa_id = ${empresa_id} and coalesce(automatizaciones->>'ultimoDia', '') < ${dia}
      returning empresa_id`);
    if (!mia.rows.length) continue;
    try {
      const r = await correrEmpresa(empresa_id, dia, ahora);
      total.empresas++;
      total.tareas += r.tareas;
      total.resumenes += r.resumenes;
    } catch (e) {
      console.error("[crm] lo diario:", e instanceof Error ? e.message : e);
    }
  }
  return total;
}
