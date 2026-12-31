import { and, asc, eq, inArray, sql, type SQL } from "drizzle-orm";
import { bd } from "@/db/cliente";
import { candidatos, tareas, usuarios } from "@/db/esquema";
import { DIAS_SIN_CONTACTO } from "../automatizaciones/ajustes";
import { fechaLocal, sumarDias, ZONA_HORARIA } from "../fechas";
import { avisar, enElReparto } from "../servidor/reparto";
import { diasParaLlamar } from "./habiles";

/**
 * Reactivar leads fríos: los que nadie toca hace rato, se hayan traído de otro CRM o no. Se convierten en tareas de llamada para
 * los asesores, repartidas en días en que la ley deja llamar. Aquí NADIE llama solo: una llamada automática a una base vieja
 * exige el visto bueno legal (autorización probada, RNE y Ley 2300).
 */
export const INACTIVOS = DIAS_SIN_CONTACTO;
export const MAX_REACTIVAR = 500;
export const TEXTO_REACTIVAR = "Estas personas autorizaron a mi empresa a contactarlas y ninguna ha pedido que no la llamen.";

export interface FiltroReactivar {
  dias: number;
  /** «todos», «migrados» (los que vinieron de otro CRM) o «propios». */
  de: "todos" | "migrados" | "propios";
}

export function filtroDe(crudo: { dias?: unknown; de?: unknown }): FiltroReactivar {
  const dias = Number(crudo.dias);
  return { dias: INACTIVOS.find((d) => d === dias) ?? 90, de: crudo.de === "migrados" || crudo.de === "propios" ? crudo.de : "todos" };
}

/** Lo último que pasó con el lead: cuándo llegó, volvió, lo contactaron, tuvo una tarea o una cita. */
const ultima = sql`greatest(
  l.creado_en, l.primer_contacto_en,
  (select max(greatest(t.creado_en, t.completada_en)) from crm.tareas t where t.empresa_id = l.empresa_id and t.quien_id = l.id),
  (select max(e.fin) from crm.eventos e where e.empresa_id = l.empresa_id and e.quien_id = l.id),
  (select max(q.creado_en) from crm.toques_lead q where q.candidato_id = l.id))`;

/** Quién se puede reactivar. No entra quien ya es cliente, se descartó, pidió no ser contactado o ya tiene algo pendiente. */
const reactivables = (empresaId: string, de: FiltroReactivar["de"], mio: string | null): SQL => sql`
  from crm.candidatos l
  where l.empresa_id = ${empresaId}
    and not l.convertido and not l.no_contactar and l.estado <> 'no_calificado'
    and length(regexp_replace(coalesce(l.telefono, ''), '[^0-9]', '', 'g')) >= 10
    ${de === "migrados" ? sql`and l.migrado_de is not null` : de === "propios" ? sql`and l.migrado_de is null` : sql``}
    ${mio ? sql`and l.propietario_id = ${mio}` : sql``}
    and not exists (select 1 from crm.tareas t where t.empresa_id = l.empresa_id and t.quien_id = l.id and t.estado <> 'completada')
    and not exists (select 1 from crm.eventos e where e.empresa_id = l.empresa_id and e.quien_id = l.id and e.fin >= now())`;

const inactivo = (dias: number) => sql`and ${ultima} < now() - make_interval(days => (${dias})::int)`;

export interface LeadFrio {
  id: string;
  nombre: string;
  telefono: string;
  interes: string | null;
  origen: string | null;
  propietarioId: string | null;
  ultimaVez: string;
}

/** Los más recientes primero: entre menos tiempo ha pasado, más se acuerda la persona. `mio`: solo los de ese asesor. */
export async function leadsFrios(empresaId: string, f: FiltroReactivar, limite: number, mio: string | null = null): Promise<{ total: number; filas: LeadFrio[] }> {
  const db = await bd();
  const donde = sql`${reactivables(empresaId, f.de, mio)} ${inactivo(f.dias)}`;
  const [cuenta, filas] = await Promise.all([
    db.execute<{ n: string }>(sql`select count(*) as n ${donde}`),
    db.execute<{ id: string; nombre: string | null; apellidos: string; telefono: string; interes: string | null; migrado_de: string | null; propietario_id: string | null; ultima: Date | string }>(sql`
      select l.id, l.nombre, l.apellidos, l.telefono, l.interes, l.migrado_de, l.propietario_id, ${ultima} as ultima
      ${donde} order by (l.valoracion = 'caliente') desc nulls last, ultima desc, l.id limit ${limite}`),
  ]);
  return {
    total: Number(cuenta.rows[0]?.n ?? 0),
    filas: filas.rows.map((r) => ({
      id: r.id,
      nombre: [r.nombre, r.apellidos].filter((x) => x && x !== "(sin apellido)").join(" ") || "Sin nombre",
      telefono: r.telefono,
      interes: r.interes,
      origen: r.migrado_de,
      propietarioId: r.propietario_id,
      ultimaVez: new Date(r.ultima).toISOString(),
    })),
  };
}

/** Cuántos hay en cada tramo, para elegir sin adivinar. */
export async function conteoFrios(empresaId: string, de: FiltroReactivar["de"]): Promise<Record<number, number>> {
  const db = await bd();
  const r = await db.execute<Record<string, string>>(sql`
    select ${sql.join(INACTIVOS.map((d) => sql`count(*) filter (where x.ultima < now() - make_interval(days => (${d})::int)) as ${sql.raw(`d${d}`)}`), sql`, `)}
    from (select ${ultima} as ultima ${reactivables(empresaId, de, null)}) x`);
  return Object.fromEntries(INACTIVOS.map((d) => [d, Number(r.rows[0]?.[`d${d}`] ?? 0)]));
}

export interface PlanReactivar extends FiltroReactivar {
  cuantos: number;
  porDia: number;
  autoriza: boolean;
  /** Cuándo se declaró la autorización, si no fue ahora (la reactivación automática la declara al encenderla). */
  autorizadoEl?: string;
}

/** Desde cuándo: hoy si todavía alcanza el día para llamar; si no, mañana. */
export function primerDia(ahora = new Date()): string {
  const hora = Number(new Intl.DateTimeFormat("en-GB", { timeZone: ZONA_HORARIA, hour: "2-digit", hour12: false }).format(ahora));
  return hora < 14 ? fechaLocal(ahora) : sumarDias(fechaLocal(ahora), 1);
}

export async function reactivar(empresaId: string, quien: { id: string; nombre: string }, p: PlanReactivar, ahora = new Date()): Promise<{ tareas: number; asesores: number; hasta: string | null }> {
  if (!p.autoriza) throw new Error("Falta confirmar que esas personas autorizaron a tu empresa a contactarlas.");
  const cuantos = Math.min(Math.max(Math.trunc(p.cuantos) || 0, 1), MAX_REACTIVAR);
  const porDia = Math.min(Math.max(Math.trunc(p.porDia) || 0, 1), 80);
  const db = await bd();
  const { filas } = await leadsFrios(empresaId, p, cuantos);
  if (!filas.length) return { tareas: 0, asesores: 0, hasta: null };

  let equipo = (await enElReparto(empresaId)).map((a) => a.id);
  if (!equipo.length) equipo = [quien.id];
  // Los que pueden seguir con un lead que ya es suyo: quien está en el reparto o cualquier asesor activo.
  const siguen = new Set((await db.select({ id: usuarios.id, rol: usuarios.rol }).from(usuarios).where(and(eq(usuarios.empresaId, empresaId), eq(usuarios.activo, true))).orderBy(asc(usuarios.id))).filter((u) => u.rol === "asesor" || equipo.includes(u.id)).map((u) => u.id));
  const carga = new Map(equipo.map((id) => [id, 0]));
  const menosCargado = () => equipo.reduce((a, b) => (carga.get(b)! < carga.get(a)! ? b : a));
  const dias = diasParaLlamar(primerDia(ahora), Math.ceil(filas.length / porDia) + 1);
  const declarado = `Autorización declarada por ${quien.nombre} el ${p.autorizadoEl ?? fechaLocal(ahora)}.`;

  const filasTareas: (typeof tareas.$inferInsert)[] = [];
  const cambios = new Map<string, string[]>();
  for (const l of filas) {
    // Nadie pierde un lead suyo por reactivarlo; los que no son de ningún asesor van para el que menos tenga.
    const suyo = l.propietarioId && siguen.has(l.propietarioId) ? l.propietarioId : menosCargado();
    const van = carga.get(suyo) ?? 0;
    carga.set(suyo, van + 1);
    if (suyo !== l.propietarioId) cambios.set(suyo, [...(cambios.get(suyo) ?? []), l.id]);
    filasTareas.push({
      empresaId,
      propietarioId: suyo,
      creadoPorId: quien.id,
      asunto: `Reactivar a ${l.nombre}`,
      tipo: "llamada",
      prioridad: "normal",
      fechaVencimiento: dias[Math.floor(van / porDia)]!,
      comentarios: [
        l.interes ? `Le interesaba ${l.interes}.` : null,
        `Última vez: ${fechaLocal(new Date(l.ultimaVez))}.`,
        "Pregúntale si sigue buscando y qué cambió. Si pide que no lo llamen más, marca «No contactar» en su ficha.",
        "Horario: lunes a viernes de 7 a. m. a 7 p. m. y sábados de 8 a. m. a 3 p. m.",
        declarado,
      ].filter(Boolean).join("\n"),
      quienObjeto: "candidatos",
      quienId: l.id,
      origenExterno: `reactivar:${l.id}:${fechaLocal(ahora)}`,
    });
  }
  const creadas = await db.transaction(async (tx) => {
    const r = await tx.insert(tareas).values(filasTareas).onConflictDoNothing().returning({ quienId: tareas.quienId, propietarioId: tareas.propietarioId, fecha: tareas.fechaVencimiento });
    for (const [asesor, ids] of cambios) await tx.update(candidatos).set({ propietarioId: asesor, actualizadoEn: new Date() }).where(and(eq(candidatos.empresaId, empresaId), inArray(candidatos.id, ids)));
    return r;
  });
  const porAsesor = new Map<string, number>();
  for (const t of creadas) if (t.propietarioId) porAsesor.set(t.propietarioId, (porAsesor.get(t.propietarioId) ?? 0) + 1);
  for (const [id, n] of porAsesor) if (id !== quien.id) await avisar(id, `Tienes ${n} ${n === 1 ? "lead" : "leads"} por reactivar`, "Las llamadas ya están en tus tareas, repartidas por días.", "/inicio");
  return { tareas: creadas.length, asesores: porAsesor.size, hasta: creadas.map((t) => t.fecha!).sort().at(-1) ?? null };
}
