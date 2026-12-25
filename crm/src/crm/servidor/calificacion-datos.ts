import { randomUUID } from "node:crypto";
import { and, eq, like, ne, sql } from "drizzle-orm";
import { bd } from "@/db/cliente";
import { empresaActual, exigirPermiso, soloDe } from "@/db/empresa";
import { tareas } from "@/db/esquema";
import { estadoTras, etiquetaMotivo, POR_DECIDIR, type Cola, type Decision } from "../calificacion";
import { leerComentarios } from "../comentarios-llamada";
import { fechaLocal, hoyMas } from "../fechas";
import { agruparPor, actualizar, crear, obtener } from "./repositorio";

/**
 * Lo que guarda y lee «Calificar». La decisión queda en el estado del lead y, además, como una tarea completada con el
 * motivo: así se ve quién decidió, cuándo y por qué, sin columnas nuevas. Todo pasa por el repositorio (empresa, rol, flujos y
 * el aviso a Meta) o filtra a mano la empresa y, para un asesor, lo suyo.
 */

const MARCA = /^calif:[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const ABIERTOS_TAREA = ["no_iniciada", "en_curso", "esperando", "aplazada"];

export interface DatosDecision {
  motivo?: string | null;
  nota?: string | null;
  /** En cuántos días se retoma (solo «Más adelante»). */
  dias?: number;
  /** Los motivos se escriben distinto cuando los leads son empresas. */
  deEmpresas?: boolean;
}

/** Lo necesario para deshacer: cómo estaba el lead y qué tareas se crearon o se cerraron. */
export interface Deshacer {
  leadId: string;
  estadoAnterior: string;
  estadoNuevo: string;
  marca: string;
  cerradas: { id: string; estado: string }[];
}

export async function aplicarDecision(leadId: string, decision: Decision, d: DatosDecision, usuarioId: string): Promise<Deshacer> {
  await exigirPermiso("escribir");
  const lead = await obtener("candidatos", leadId);
  if (!lead) throw new Error("Este lead ya no existe o no es tuyo.");
  if (lead.convertido) throw new Error("Este lead ya pasó a contactos: su avance se lleva allá.");
  const anterior = String(lead.estado ?? "nuevo");
  const nuevo = estadoTras(decision, anterior);
  if (nuevo !== anterior) await actualizar("candidatos", leadId, { estado: nuevo }, usuarioId);

  // Lo que estaba pendiente con esta persona («Contactar a…», «Volver a llamar») queda cumplido: ya se decidió.
  const db = await bd();
  const empresaId = await empresaActual();
  const abiertas = await db
    .select({ id: tareas.id, estado: tareas.estado })
    .from(tareas)
    .where(and(eq(tareas.empresaId, empresaId), eq(tareas.quienObjeto, "candidatos"), eq(tareas.quienId, leadId), eq(tareas.tipo, "llamada"), ne(tareas.estado, "completada")));
  const cerradas: Deshacer["cerradas"] = [];
  const solo = await soloDe();
  for (const t of abiertas) {
    // A un asesor no le tumba la decisión una tarea que sea de otra persona: esa se queda como está.
    const cerrada = await actualizar("tareas", t.id, { estado: "completada" }, usuarioId).then(
      () => true,
      (e) => {
        if (!solo) throw e;
        return false;
      },
    );
    if (cerrada) cerradas.push({ id: t.id, estado: t.estado });
  }

  const marca = `calif:${randomUUID()}`;
  const nota = d.nota?.trim().slice(0, 2000) || null;
  const motivo = etiquetaMotivo(d.motivo, d.deEmpresas);
  const base = { quienObjeto: "candidatos", quienId: leadId, propietarioId: lead.propietarioId ?? usuarioId };
  const hecha = { ...base, tipo: "tarea", estado: "completada", fechaVencimiento: fechaLocal(), comentarios: nota, origenExterno: marca };
  const pendiente = { ...base, tipo: "llamada", estado: "no_iniciada", origenExterno: `${marca}:luego` };
  if (decision === "si") await crear("tareas", { ...hecha, asunto: "Calificó" }, usuarioId);
  else if (decision === "no") await crear("tareas", { ...hecha, asunto: motivo ? `No calificó: ${motivo.toLowerCase()}` : "No calificó" }, usuarioId);
  else if (decision === "seguimiento") await crear("tareas", { ...pendiente, asunto: "Hacer seguimiento", fechaVencimiento: hoyMas(d.dias ?? 3), comentarios: nota }, usuarioId);
  else {
    await crear("tareas", { ...hecha, tipo: "llamada", asunto: "Llamada: no contestó" }, usuarioId);
    await crear("tareas", { ...pendiente, asunto: "Volver a llamar", fechaVencimiento: hoyMas(1) }, usuarioId);
  }
  return { leadId, estadoAnterior: anterior, estadoNuevo: nuevo, marca, cerradas };
}

/** Deja el lead y sus tareas como estaban antes de la decisión. Si alguien más ya lo movió, no lo pisa. */
export async function revertirDecision(r: Deshacer, usuarioId: string): Promise<void> {
  await exigirPermiso("escribir");
  if (!MARCA.test(r.marca) || ![...POR_DECIDIR, "calificado", "no_calificado"].includes(r.estadoAnterior)) throw new Error("No se puede deshacer.");
  const lead = await obtener("candidatos", r.leadId);
  if (!lead) throw new Error("Este lead ya no existe o no es tuyo.");
  if (lead.estado !== r.estadoNuevo) throw new Error("Alguien ya cambió este lead: míralo antes de deshacer.");
  if (r.estadoAnterior !== r.estadoNuevo) {
    const volver: Record<string, unknown> = { estado: r.estadoAnterior };
    // Si la decisión fue el primer contacto, deshacerla también le quita esa hora: si no, contaría como atendido.
    const contacto = lead.primerContactoEn instanceof Date ? Date.now() - lead.primerContactoEn.getTime() : Infinity;
    if (r.estadoAnterior === "nuevo" && contacto < 15 * 60_000) volver.primerContactoEn = null;
    await actualizar("candidatos", r.leadId, volver, usuarioId);
  }
  const db = await bd();
  const empresaId = await empresaActual();
  await db.delete(tareas).where(and(eq(tareas.empresaId, empresaId), eq(tareas.quienId, r.leadId), like(tareas.origenExterno, `${r.marca}%`)));
  for (const t of r.cerradas.slice(0, 50)) {
    if (ABIERTOS_TAREA.includes(t.estado)) await actualizar("tareas", t.id, { estado: t.estado }, usuarioId).catch(() => undefined);
  }
}

// ---------------------------------------------------------------------------
// La fila de leads por calificar
// ---------------------------------------------------------------------------

export interface LeadPorCalificar {
  id: string;
  nombre: string;
  telefono: string | null;
  email: string | null;
  compania: string | null;
  interes: string | null;
  valoracion: string | null;
  estado: string;
  creadoEn: string;
  canal: string | null;
  asesor: string | null;
  notas: string | null;
  respuestas: { etiqueta: string; valor: string }[];
  llamada: { agente: string; resumen: string[]; recomendacion: string | null; objecion: string | null; fecha: string } | null;
  cita: { inicio: string; lugar: string | null } | null;
  /** Llamadas que no contestó. */
  intentos: number;
}

/**
 * Quién falta por decidir. No entran quienes pidieron que no los contacten, los que ya tienen seguimiento para otro día (vuelven
 * solos ese día) ni la lista vieja traída de otro CRM, que se mueve desde Conexiones.
 */
async function pendientes() {
  const empresaId = await empresaActual();
  const suyo = await soloDe();
  return sql`l.empresa_id = ${empresaId} ${suyo ? sql`and l.propietario_id = ${suyo}` : sql``}
    and not l.convertido and not l.no_contactar and l.estado in ('nuevo', 'contactado', 'en_seguimiento')
    and (l.migrado_de is null or l.estado = 'en_seguimiento' or l.valoracion = 'caliente')
    and not exists (select 1 from crm.tareas t where t.empresa_id = ${empresaId} and t.quien_id = l.id and t.estado <> 'completada' and t.fecha_vencimiento > ${fechaLocal()}::date)`;
}

const DE_COLA: Record<Cola, ReturnType<typeof sql>> = {
  todos: sql`true`,
  calientes: sql`l.valoracion = 'caliente'`,
  nuevos: sql`l.estado = 'nuevo'`,
  seguimiento: sql`l.estado = 'en_seguimiento'`,
};

export async function contarPorCalificar(): Promise<Record<Cola, number>> {
  const db = await bd();
  const r = await db.execute<Record<Cola, string>>(sql`
    select count(*) as todos, count(*) filter (where ${DE_COLA.calientes}) as calientes,
      count(*) filter (where ${DE_COLA.nuevos}) as nuevos, count(*) filter (where ${DE_COLA.seguimiento}) as seguimiento
    from crm.candidatos l where ${await pendientes()}`);
  const f = r.rows[0]!;
  return { todos: Number(f.todos), calientes: Number(f.calientes), nuevos: Number(f.nuevos), seguimiento: Number(f.seguimiento) };
}

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const iso = (d: unknown) => new Date(d as string).toISOString();
const nombreDe = (nombre: string | null, apellidos: string | null) => [nombre, apellidos].filter((x) => x && x !== "(sin apellido)").join(" ") || "Sin nombre";

/**
 * Los siguientes por calificar, con todo lo que hace falta para decidir sin abrir la ficha. Primero los calientes, después
 * los que llegaron hace menos. `primero` pone un lead concreto adelante (el botón «Calificar» de una ficha).
 */
export async function siguientesPorCalificar(cola: Cola, excluir: string[] = [], limite = 8, primero?: string): Promise<LeadPorCalificar[]> {
  const db = await bd();
  const empresaId = await empresaActual();
  const fuera = excluir.filter((x) => UUID.test(x)).slice(0, 2000);
  const uno = primero && UUID.test(primero) ? primero : null;
  type Cruda = {
    id: string; nombre: string | null; apellidos: string; telefono: string | null; email: string | null; compania: string | null; interes: string | null;
    valoracion: string | null; estado: string; creado_en: Date; canal: string | null; asesor: string | null; descripcion: string | null; respuestas: unknown;
    cita: Date | null; lugar: string | null; intentos: string; ll_origen: string | null; ll_texto: string | null; ll_fecha: Date | null;
  };
  const r = await db.execute<Cruda>(sql`
    with fila as (
      select l.* from crm.candidatos l
      where ${await pendientes()} and (${DE_COLA[cola]} ${uno ? sql`or l.id = ${uno}::uuid` : sql``})
        ${fuera.length ? sql`and l.id not in (${sql.join(fuera.map((x) => sql`${x}::uuid`), sql`, `)})` : sql``}
      order by ${uno ? sql`(l.id = ${uno}::uuid) desc,` : sql``} (l.valoracion = 'caliente') desc nulls last, l.creado_en desc, l.id
      limit ${Math.min(Math.max(limite, 1), 20)}
    )
    select l.id, l.nombre, l.apellidos, l.telefono, l.email, l.compania, l.interes, l.valoracion, l.estado, l.creado_en, l.descripcion, l.respuestas,
      k.nombre as canal, u.name as asesor, e.inicio as cita, e.ubicacion as lugar,
      ll.origen_externo as ll_origen, ll.comentarios as ll_texto, coalesce(ll.completada_en, ll.creado_en) as ll_fecha,
      (select count(*) from crm.tareas t where t.empresa_id = ${empresaId} and t.quien_id = l.id and t.asunto = 'Llamada: no contestó') as intentos
    from fila l
    left join crm.canales k on k.id = l.canal_id and k.empresa_id = ${empresaId}
    left join crm.usuarios u on u.id = l.propietario_id
    left join lateral (
      select inicio, ubicacion from crm.eventos where empresa_id = ${empresaId} and quien_id = l.id and fin >= now() order by inicio limit 1
    ) e on true
    left join lateral (
      select origen_externo, comentarios, completada_en, creado_en from crm.tareas
      where empresa_id = ${empresaId} and quien_id = l.id and (origen_externo like 'llamada:%' or origen_externo like 'camila:%')
      order by creado_en desc limit 1
    ) ll on true
    order by ${uno ? sql`(l.id = ${uno}::uuid) desc,` : sql``} (l.valoracion = 'caliente') desc nulls last, l.creado_en desc, l.id`);
  return r.rows.map((f) => {
    const nombre = nombreDe(f.nombre, f.apellidos);
    const c = f.ll_origen ? leerComentarios(f.ll_texto) : null;
    return {
      id: f.id,
      nombre,
      telefono: f.telefono,
      email: f.email,
      // En vivienda la empresa se rellena sola con el nombre de la persona: mostrarla sería repetirlo.
      compania: f.compania && f.compania !== nombre && f.compania !== "Persona natural" ? f.compania : null,
      interes: f.interes,
      valoracion: f.valoracion,
      estado: f.estado,
      creadoEn: iso(f.creado_en),
      canal: f.canal,
      asesor: f.asesor,
      notas: f.descripcion,
      respuestas: Array.isArray(f.respuestas)
        ? (f.respuestas as { etiqueta?: unknown; valor?: unknown }[]).flatMap((x) => (x?.valor ? [{ etiqueta: String(x.etiqueta ?? ""), valor: String(x.valor) }] : []))
        : [],
      llamada: c ? { agente: f.ll_origen!.startsWith("camila:") ? "Camila" : "Manuela", resumen: c.resumen, recomendacion: c.recomendacion, objecion: c.objecion, fecha: iso(f.ll_fecha) } : null,
      cita: f.cita ? { inicio: iso(f.cita), lugar: f.lugar } : null,
      intentos: Number(f.intentos),
    };
  });
}

// ---------------------------------------------------------------------------
// Lo que se muestra de un lead ya decidido
// ---------------------------------------------------------------------------

export interface ResumenCalificacion {
  /** Quién decidió, cuándo y por qué; null si el estado se cambió de otra forma. */
  decision: { si: boolean; fecha: string; quien: string | null; motivo: string | null; nota: string | null } | null;
  cita: { id: string; inicio: string; lugar: string | null } | null;
  intentos: number;
}

export async function resumenCalificacion(leadId: string): Promise<ResumenCalificacion> {
  const db = await bd();
  const empresaId = await empresaActual();
  const [d, c, n] = await Promise.all([
    db.execute<{ asunto: string; comentarios: string | null; creado_en: Date; quien: string | null }>(sql`
      select t.asunto, t.comentarios, t.creado_en, u.name as quien from crm.tareas t left join crm.usuarios u on u.id = t.creado_por_id
      where t.empresa_id = ${empresaId} and t.quien_id = ${leadId}::uuid and t.estado = 'completada'
        and (t.asunto = 'Calificó' or t.asunto like 'No calificó%' or t.asunto in ('Llamada: contestó, no le interesa', 'Llamada: número equivocado'))
      order by t.creado_en desc limit 1`),
    db.execute<{ id: string; inicio: Date; ubicacion: string | null }>(sql`
      select id, inicio, ubicacion from crm.eventos where empresa_id = ${empresaId} and quien_id = ${leadId}::uuid and fin >= now() order by inicio limit 1`),
    db.execute<{ n: string }>(sql`
      select count(*) as n from crm.tareas where empresa_id = ${empresaId} and quien_id = ${leadId}::uuid and asunto = 'Llamada: no contestó'`),
  ]);
  const f = d.rows[0];
  const e = c.rows[0];
  const motivo = f?.asunto.includes(":") ? f.asunto.slice(f.asunto.indexOf(":") + 1).trim() : null;
  return {
    decision: f ? { si: f.asunto === "Calificó", fecha: iso(f.creado_en), quien: f.quien, motivo, nota: f.comentarios } : null,
    cita: e ? { id: e.id, inicio: iso(e.inicio), lugar: e.ubicacion } : null,
    intentos: Number(n.rows[0]?.n ?? 0),
  };
}

/** La próxima cita de cada lead de la lista (los que tienen): { id del lead: fecha }. */
export async function proximasCitas(ids: string[]): Promise<Record<string, string>> {
  if (ids.length === 0) return {};
  const db = await bd();
  const empresaId = await empresaActual();
  const r = await db.execute<{ quien_id: string; inicio: Date }>(sql`
    select quien_id, min(inicio) as inicio from crm.eventos
    where empresa_id = ${empresaId} and fin >= now() and quien_id in (${sql.join(ids.map((x) => sql`${x}::uuid`), sql`, `)}) group by 1`);
  return Object.fromEntries(r.rows.map((f) => [f.quien_id, iso(f.inicio)]));
}

export interface CalificadoSinCita {
  id: string;
  nombre: string;
  telefono: string | null;
  interes: string | null;
  asesor: string | null;
  desde: string;
}

/** Los calificados a los que nadie les ha puesto cita: lo que más rápido se convierte en visita. */
export async function calificadosSinCita(limite = 5): Promise<{ total: number; leads: CalificadoSinCita[] }> {
  const db = await bd();
  const empresaId = await empresaActual();
  const suyo = await soloDe();
  const r = await db.execute<{ id: string; nombre: string | null; apellidos: string; telefono: string | null; interes: string | null; asesor: string | null; desde: Date; total: string }>(sql`
    select l.id, l.nombre, l.apellidos, l.telefono, l.interes, u.name as asesor, l.actualizado_en as desde, count(*) over () as total
    from crm.candidatos l left join crm.usuarios u on u.id = l.propietario_id
    where l.empresa_id = ${empresaId} ${suyo ? sql`and l.propietario_id = ${suyo}` : sql``} and l.estado = 'calificado' and not l.convertido and not l.no_contactar
      and not exists (select 1 from crm.eventos e where e.empresa_id = ${empresaId} and e.quien_id = l.id)
    order by l.actualizado_en desc, l.id limit ${limite}`);
  return {
    total: Number(r.rows[0]?.total ?? 0),
    leads: r.rows.map((f) => ({ id: f.id, nombre: nombreDe(f.nombre, f.apellidos), telefono: f.telefono, interes: f.interes, asesor: f.asesor, desde: iso(f.desde) })),
  };
}

/** Cuántos hay en cada vista de la lista: el número va en la pestaña, sin tener que abrirla. */
export async function contarVistas(objeto: string, vistas: string[], usuarioId: string): Promise<Record<string, number>> {
  const pares = await Promise.all(vistas.map(async (v) => [v, (await agruparPor(objeto, "__total", { vista: v, usuarioId }))[0]?.total ?? 0] as const));
  return Object.fromEntries(pares);
}
