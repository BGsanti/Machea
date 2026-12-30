import { and, eq, like, ne, sql } from "drizzle-orm";
import { soloVeLoSuyo } from "@/auth/permisos";
import { bd } from "@/db/cliente";
import { empresaActual, exigirPermiso } from "@/db/empresa";
import type { Usuario } from "@/db/contexto";
import { candidatos, prospectoContactos, prospectos, tareas } from "@/db/esquema";
import { aHoraLocal, desdeHoraLocal, esFechaValida, fechaLocal, hoyMas } from "../fechas";
import { formatoCita, nombreVisible } from "../formato";
import { campoDeFiltro, obtenerObjeto } from "../objetos";
import { perfilDe } from "../perfiles";
import { delUsuario } from "../prospeccion/datos";
import { anotarContacto, pasarALead } from "../prospeccion/registro";
import { diaHabil, type Canal } from "../prospeccion/secuencia";
import { FILTROS_RAPIDOS, NINGUNO, partirNombre, type Ocupado, type PasoLead } from "../seguimiento";
import type { Condicion } from "../tipos";
import { convertirValor } from "../validacion";
import { eventosEntre, obtenerConfiguracion } from "./consultas";
import { llaveCorreo, llaveTelefono } from "./duplicados";
import { actualizar, agruparPor, crear, listar, nombresDeIds, obtener, SIN_VISTA } from "./repositorio";
import { limpiarBusqueda, patronContiene, ACENTOS_A, ACENTOS_DE } from "./texto";

/**
 * Lo que consulta y guarda el seguimiento: qué sigue con cada lead, la cita rápida (con un lead que ya está o creándolo ahí
 * mismo) y cómo salió cada cita. Todo pasa por el repositorio (empresa, rol, flujos y el aviso a Meta) o filtra la empresa a mano.
 */

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const iso = (d: unknown) => new Date(d as string).toISOString();
const leadDef = obtenerObjeto("candidatos")!;

/** Lo que sigue con cada lead: su próxima cita y su tarea abierta más cercana. Los que no tienen nada no aparecen. */
export async function proximosPasos(ids: string[]): Promise<Record<string, PasoLead>> {
  if (ids.length === 0) return {};
  const db = await bd();
  const empresaId = await empresaActual();
  const lista = sql`(${sql.join(ids.map((x) => sql`${x}::uuid`), sql`, `)})`;
  const [t, c] = await Promise.all([
    db.execute<{ quien_id: string; id: string; asunto: string; vence: string | null }>(sql`
      select distinct on (quien_id) quien_id, id, asunto, fecha_vencimiento::text as vence from crm.tareas
      where empresa_id = ${empresaId} and quien_id in ${lista} and estado <> 'completada'
      order by quien_id, fecha_vencimiento asc nulls last, creado_en`),
    db.execute<{ quien_id: string; id: string; asunto: string; inicio: Date; fin: Date }>(sql`
      select distinct on (quien_id) quien_id, id, asunto, inicio, fin from crm.eventos
      where empresa_id = ${empresaId} and quien_id in ${lista} and fin >= now()
      order by quien_id, inicio`),
  ]);
  const pasos: Record<string, PasoLead> = {};
  const de = (id: string) => (pasos[id] ??= { cita: null, tarea: null });
  for (const f of t.rows) de(f.quien_id).tarea = { id: f.id, asunto: f.asunto, vence: f.vence };
  for (const f of c.rows) de(f.quien_id).cita = { id: f.id, asunto: f.asunto, inicio: iso(f.inicio), minutos: Math.max(5, Math.round((Date.parse(iso(f.fin)) - Date.parse(iso(f.inicio))) / 60_000)) };
  return pasos;
}

// ---------------------------------------------------------------------------
// Con quién es la cita
// ---------------------------------------------------------------------------

export interface ConQuien {
  tipo: "lead" | "contacto" | "prospecto";
  id: string;
  nombre: string;
  detalle: string | null;
  estado: string | null;
}

/** Leads, contactos y, en la cuenta de Machea, las empresas de Prospección que todavía no son leads. */
export async function buscarPersonas(q: string, u: Usuario): Promise<ConQuien[]> {
  const texto = limpiarBusqueda(q).slice(0, 80);
  const [leads, contactos, empresas] = await Promise.all([
    listar("candidatos", { vista: SIN_VISTA, q: texto, usuarioId: u.id, porPagina: texto ? 6 : 4, orden: "actualizadoEn", direccion: "desc", donde: [{ campo: "convertido", operador: "falso" }] }),
    texto.length > 1 ? listar("contactos", { vista: SIN_VISTA, q: texto, usuarioId: u.id, porPagina: 3 }) : null,
    texto.length > 1 && perfilDe((await obtenerConfiguracion()).perfil).id === "machea" ? buscarProspectos(texto, u) : [],
  ]);
  const contactoDef = obtenerObjeto("contactos")!;
  const unir = (...x: unknown[]) => x.filter((v) => typeof v === "string" && v).join(" · ") || null;
  return [
    ...leads.filas.map((f): ConQuien => {
      const nombre = nombreVisible(leadDef, f);
      return { tipo: "lead", id: f.id, nombre, detalle: unir(f.compania !== nombre && f.compania !== "Persona natural" ? f.compania : null, f.telefono ?? f.email), estado: String(f.estado) };
    }),
    ...(contactos?.filas ?? []).map((f): ConQuien => ({ tipo: "contacto", id: f.id, nombre: nombreVisible(contactoDef, f), detalle: unir(f.telefono ?? f.email), estado: null })),
    ...empresas,
  ];
}

async function buscarProspectos(texto: string, u: Usuario): Promise<ConQuien[]> {
  const db = await bd();
  const filas = await db
    .select({ id: prospectos.id, nombre: prospectos.nombre, ciudad: prospectos.ciudad })
    .from(prospectos)
    .where(and(delUsuario(u), eq(prospectos.noContactar, false), sql`${prospectos.candidatoId} is null`, sql`lower(translate(${prospectos.nombre}, ${ACENTOS_DE}, ${ACENTOS_A})) like ${patronContiene(texto)}`))
    .orderBy(prospectos.nombre)
    .limit(5);
  return filas.map((p) => ({ tipo: "prospecto", id: p.id, nombre: p.nombre, detalle: p.ciudad, estado: null }));
}

export interface DatosLead {
  nombre: string;
  telefono?: string | null;
  email?: string | null;
  empresa?: string | null;
  interes?: string | null;
  canalId?: string | null;
}

export type LeadCreado = { id: string; nombre: string } | { existe: { id: string; nombre: string } } | { error: string; campo?: "nombre" | "telefono" | "email" };

/** El lead con ese teléfono o correo, aunque lo lleve otra persona (entonces `id` es null: no se puede abrir). */
async function yaExiste(telefono: string | null, email: string | null): Promise<{ id: string | null; nombre: string } | null> {
  const tel = llaveTelefono(telefono);
  const correo = llaveCorreo(email);
  if (!tel && !correo) return null;
  const db = await bd();
  const digitos = sql`regexp_replace(coalesce(${candidatos.telefono}, ''), '[^0-9]', '', 'g')`;
  const [f] = await db
    .select({ id: candidatos.id })
    .from(candidatos)
    .where(
      and(
        eq(candidatos.empresaId, await empresaActual()),
        eq(candidatos.convertido, false),
        sql`(${tel ? sql`${digitos} in (${tel}, ${`57${tel}`})` : sql`false`} or ${correo ? sql`lower(${candidatos.email}) = ${correo}` : sql`false`})`,
      ),
    )
    .limit(1);
  if (!f) return null;
  const lead = await obtener("candidatos", f.id);
  return lead ? { id: lead.id, nombre: nombreVisible(leadDef, lead) } : { id: null, nombre: "" };
}

/** Un lead con lo mínimo: el nombre y, ojalá, cómo hablarle. Si ese teléfono o correo ya está, no lo repite: dice cuál es. */
export async function crearLead(d: DatosLead, u: Usuario, estado = "nuevo", duenoId?: string | null): Promise<LeadCreado> {
  const corto = (v: unknown, max = 200) => (typeof v === "string" ? v.trim().slice(0, max) : "") || null;
  const completo = corto(d.nombre);
  if (!completo) return { error: "Escribe el nombre.", campo: "nombre" };
  const leer = (campo: "telefono" | "email") => {
    const valor = corto(d[campo]);
    return valor ? convertirValor(leadDef.campos.find((c) => c.nombre === campo)!, () => valor, () => [valor]) : { valor: { [campo]: null } };
  };
  const tel = leer("telefono");
  if ("error" in tel) return { error: tel.error!, campo: "telefono" };
  const mail = leer("email");
  if ("error" in mail) return { error: mail.error!, campo: "email" };
  const telefono = (tel.valor as Record<string, string | null>).telefono ?? null;
  const email = (mail.valor as Record<string, string | null>).email ?? null;
  const repetido = await yaExiste(telefono, email);
  if (repetido) return repetido.id ? { existe: { id: repetido.id, nombre: repetido.nombre } } : { error: "Ese lead ya está y lo lleva otra persona de tu equipo.", campo: telefono ? "telefono" : "email" };
  const id = await crear(
    "candidatos",
    { ...partirNombre(completo), telefono, email, compania: corto(d.empresa), interes: corto(d.interes), estado, ...(d.canalId && UUID.test(d.canalId) ? { canalId: d.canalId } : {}), ...(duenoId ? { propietarioId: duenoId } : {}) },
    u.id,
  );
  return { id, nombre: completo.replace(/\s+/g, " ") };
}

// ---------------------------------------------------------------------------
// Citas
// ---------------------------------------------------------------------------

export type Quien = { tipo: "lead" | "contacto" | "prospecto"; id: string } | ({ tipo: "nuevo" } & DatosLead) | null;

export interface DatosCita {
  quien: Quien;
  /** «AAAA-MM-DDTHH:mm», en la zona del negocio. */
  inicio: string;
  minutos: number;
  /** «Demo», «Visita»… Si no hay con quién, es el asunto completo. */
  tipo: string;
  lugar?: string | null;
  nota?: string | null;
  /** Quién la atiende; por defecto, quien la crea. */
  atiendeId?: string | null;
  /** Ya sabe que a esa hora tiene otra cita y la quiere igual. */
  aunqueSeCruce?: boolean;
}

export type CitaAgendada =
  | { ok: true; eventoId: string | null; leadId: string | null; nombre: string | null; telefono: string | null; asunto: string; inicio: string; fin: string }
  | { ok: false; mensaje: string; campo?: "quien" | "nombre" | "telefono" | "email" | "inicio"; cruce?: boolean; existe?: { id: string; nombre: string } };

const mal = (mensaje: string, campo?: "quien" | "nombre" | "telefono" | "email" | "inicio") => ({ ok: false as const, mensaje, campo });

/** Las horas que ya tiene ocupadas quien va a atender. Un asesor solo puede ver las suyas. */
export async function ocupadasEl(dia: string, atiendeId: string | null, u: Usuario): Promise<Ocupado[]> {
  if (!esFechaValida(dia)) return [];
  const desde = desdeHoraLocal(`${dia}T00:00`)!;
  const quien = atiendeId && !soloVeLoSuyo(u.rol) ? atiendeId : u.id;
  const filas = await eventosEntre(desde, new Date(desde.getTime() + 864e5), quien, true);
  return filas.filter((e) => !e.todoElDia).map((e) => ({ inicio: aHoraLocal(e.inicio), fin: aHoraLocal(e.fin) }));
}

async function cruceEn(inicio: Date, minutos: number, quien: string, menos?: string) {
  const filas = await eventosEntre(inicio, new Date(inicio.getTime() + minutos * 60_000 - 1), quien, true);
  return filas.find((e) => e.fin > inicio && !e.todoElDia && e.id !== menos);
}

const minutosValidos = (n: unknown) => (typeof n === "number" && Number.isFinite(n) ? Math.min(480, Math.max(5, Math.trunc(n))) : 60);

/**
 * Agenda una cita. Si es con alguien que no está, lo crea primero; si es con una empresa de Prospección, la pasa a lead y anota
 * que agendó demo. Con la cita puesta, las llamadas pendientes con esa persona quedan hechas y el lead deja de ser «Nuevo».
 */
export async function agendar(d: DatosCita, u: Usuario): Promise<CitaAgendada> {
  await exigirPermiso("escribir");
  const inicio = desdeHoraLocal(d.inicio);
  if (!inicio || !esFechaValida(d.inicio.slice(0, 10))) return mal("Elige el día y la hora.", "inicio");
  if (inicio.getTime() < Date.now() - 5 * 60_000) return mal("Esa hora ya pasó.", "inicio");
  const minutos = minutosValidos(d.minutos);
  const fin = new Date(inicio.getTime() + minutos * 60_000);
  const atiende = d.atiendeId && !soloVeLoSuyo(u.rol) ? d.atiendeId : u.id;
  const tipo = d.tipo.trim().slice(0, 120);
  const lugar = d.lugar?.trim().slice(0, 200) || null;
  const nota = d.nota?.trim().slice(0, 2000) || null;
  if (!d.quien && !tipo) return mal("Escribe de qué es la cita.");
  if (d.quien && d.quien.tipo !== "nuevo" && !UUID.test(d.quien.id)) return mal("Elige con quién es.", "quien");
  if (!d.aunqueSeCruce) {
    const choque = await cruceEn(inicio, minutos, atiende);
    if (choque) return { ...mal(`A esa hora ya hay otra cita: ${choque.propietarioId === u.id || !choque.privado ? `«${choque.asunto}», ` : ""}${formatoCita(choque.inicio)}`, "inicio"), cruce: true };
  }

  if (d.quien?.tipo === "prospecto") return agendarConProspecto(d.quien.id, { inicio, minutos, tipo: tipo || "Demo", lugar, nota, atiende }, u);

  let objeto: "candidatos" | "contactos" = "candidatos";
  let id: string | null = null;
  let nombre: string | null = null;
  let telefono: string | null = null;
  if (d.quien?.tipo === "nuevo") {
    const r = await crearLead(d.quien, u, "contactado", atiende);
    if ("error" in r) return mal(r.error, r.campo);
    if ("existe" in r) return { ...mal(`${r.existe.nombre} ya está en tus leads.`, "telefono"), existe: r.existe };
    id = r.id;
    nombre = r.nombre;
    telefono = d.quien.telefono?.trim() || null;
  } else if (d.quien) {
    objeto = d.quien.tipo === "lead" ? "candidatos" : "contactos";
    const f = await obtener(objeto, d.quien.id);
    if (!f) return mal("Ya no está o lo lleva otra persona.", "quien");
    id = f.id;
    nombre = nombreVisible(obtenerObjeto(objeto)!, f);
    telefono = typeof f.telefono === "string" ? f.telefono : null;
    if (objeto === "candidatos" && f.estado === "nuevo") await actualizar("candidatos", f.id, { estado: "contactado" }, u.id);
  }
  const asunto = nombre ? `${tipo || "Cita"} con ${nombre}` : tipo;
  const eventoId = await crear("eventos", { asunto, inicio, fin, ubicacion: lugar, descripcion: nota, propietarioId: atiende, ...(id ? { quienObjeto: objeto, quienId: id } : {}) }, u.id);
  if (id) await cerrarLlamadas(id, u);
  return { ok: true, eventoId, leadId: objeto === "candidatos" ? id : null, nombre, telefono, asunto, inicio: inicio.toISOString(), fin: fin.toISOString() };
}

async function agendarConProspecto(id: string, c: { inicio: Date; minutos: number; tipo: string; lugar: string | null; nota: string | null; atiende: string }, u: Usuario): Promise<CitaAgendada> {
  const db = await bd();
  if (perfilDe((await obtenerConfiguracion()).perfil).id !== "machea") return mal("Elige con quién es.", "quien");
  const [ultimo] = await db.select({ canal: prospectoContactos.canal }).from(prospectoContactos).where(and(eq(prospectoContactos.empresaId, u.empresaId), eq(prospectoContactos.prospectoId, id))).orderBy(sql`${prospectoContactos.creadoEn} desc`).limit(1);
  // La demo se le cuenta al canal por el que se venía hablando.
  const r = await anotarContacto(db, u, id, { canal: (ultimo?.canal as Canal | undefined) ?? "llamada", resultado: "demo", nota: c.nota });
  if (!r.ok) return mal(r.mensaje, "quien");
  const hecha = await pasarALead(db, u, id, c.inicio, c.nota, { minutos: c.minutos, tipo: c.tipo, lugar: c.lugar, atiendeId: c.atiende });
  if (!hecha) return mal("Esa empresa ya no está.", "quien");
  return { ok: true, ...hecha, inicio: c.inicio.toISOString(), fin: new Date(c.inicio.getTime() + c.minutos * 60_000).toISOString() };
}

/** Las llamadas abiertas con esta persona ya cumplieron: hay cita. Las que lleva otra persona se quedan como están. */
async function cerrarLlamadas(personaId: string, u: Usuario): Promise<void> {
  const db = await bd();
  const abiertas = await db
    .select({ id: tareas.id })
    .from(tareas)
    .where(and(eq(tareas.empresaId, await empresaActual()), eq(tareas.quienId, personaId), eq(tareas.tipo, "llamada"), ne(tareas.estado, "completada")));
  for (const t of abiertas) await actualizar("tareas", t.id, { estado: "completada" }, u.id).catch(() => undefined);
}

/** Cambia la hora de una cita. */
export async function mover(id: string, inicioLocal: string, minutos: number, aunqueSeCruce: boolean, u: Usuario): Promise<{ ok: boolean; mensaje: string; cruce?: boolean }> {
  const cita = UUID.test(id) ? await obtener("eventos", id) : null;
  if (!cita) return { ok: false, mensaje: "Esta cita ya no existe." };
  if (cita.privado && cita.propietarioId !== u.id) return { ok: false, mensaje: "Es una cita privada de otra persona." };
  const inicio = desdeHoraLocal(inicioLocal);
  if (!inicio || inicio.getTime() < Date.now() - 5 * 60_000) return { ok: false, mensaje: "Elige una hora que no haya pasado." };
  const dura = minutosValidos(minutos);
  if (!aunqueSeCruce) {
    const choque = await cruceEn(inicio, dura, String(cita.propietarioId ?? u.id), id);
    if (choque) return { ok: false, mensaje: `A esa hora ya hay otra cita, ${formatoCita(choque.inicio)}`, cruce: true };
  }
  await actualizar("eventos", id, { inicio, fin: new Date(inicio.getTime() + dura * 60_000), todoElDia: false }, u.id);
  return { ok: true, mensaje: `Quedó para el ${formatoCita(inicio)}` };
}

// ---------------------------------------------------------------------------
// Lo que sigue
// ---------------------------------------------------------------------------

/** Deja anotado cuándo se retoma un lead. Si ya había una llamada pendiente, la mueve: nunca quedan dos recordatorios de lo mismo. */
export async function programarPaso(leadId: string, fecha: string, asunto: string | null, u: Usuario): Promise<void> {
  await exigirPermiso("escribir");
  if (!esFechaValida(fecha) || fecha < fechaLocal()) throw new Error("Elige una fecha de hoy en adelante.");
  const lead = UUID.test(leadId) ? await obtener("candidatos", leadId) : null;
  if (!lead) throw new Error("Este lead ya no existe o no es tuyo.");
  if (lead.noContactar) throw new Error("Pidió que no lo contacten.");
  const db = await bd();
  const [abierta] = await db
    .select({ id: tareas.id })
    .from(tareas)
    .where(and(eq(tareas.empresaId, await empresaActual()), eq(tareas.quienObjeto, "candidatos"), eq(tareas.quienId, leadId), eq(tareas.tipo, "llamada"), ne(tareas.estado, "completada")))
    .orderBy(sql`${tareas.fechaVencimiento} asc nulls last`)
    .limit(1);
  const que = asunto?.trim().slice(0, 200) || null;
  const movida = abierta
    ? await actualizar("tareas", abierta.id, { fechaVencimiento: fecha, ...(que ? { asunto: que } : {}) }, u.id).then(
        () => true,
        () => false, // la lleva otra persona: se crea una propia
      )
    : false;
  if (!movida) await crear("tareas", { asunto: que ?? "Hacer seguimiento", tipo: "llamada", estado: "no_iniciada", fechaVencimiento: fecha, quienObjeto: "candidatos", quienId: leadId, propietarioId: lead.propietarioId ?? u.id }, u.id);
}

// ---------------------------------------------------------------------------
// Cómo salió la cita
// ---------------------------------------------------------------------------

export type ResultadoCita = "asistio" | "no_asistio";
const RESULTADO: Record<ResultadoCita, { hecho: string; sigue: string }> = {
  asistio: { hecho: "Asistió a la cita", sigue: "Hacer seguimiento después de la cita" },
  no_asistio: { hecho: "No asistió a la cita", sigue: "Volver a agendar la cita" },
};
const marcaDe = (eventoId: string) => `resultado-cita:${eventoId}`;

export interface CitaPorCerrar {
  id: string;
  asunto: string;
  inicio: string;
  leadId: string;
  nombre: string;
  telefono: string | null;
}

/** Mis citas con leads que ya pasaron y nadie ha dicho cómo salieron (de las últimas dos semanas). */
export async function citasPorCerrar(u: Usuario, limite = 5): Promise<CitaPorCerrar[]> {
  const db = await bd();
  const empresaId = await empresaActual();
  const r = await db.execute<{ id: string; asunto: string; inicio: Date; lead: string; nombre: string | null; apellidos: string; telefono: string | null }>(sql`
    select e.id, e.asunto, e.inicio, l.id as lead, l.nombre, l.apellidos, l.telefono from crm.eventos e
    join crm.candidatos l on l.id = e.quien_id and l.empresa_id = ${empresaId}
    where e.empresa_id = ${empresaId} and e.propietario_id = ${u.id} and e.quien_objeto = 'candidatos' and not l.convertido
      ${soloVeLoSuyo(u.rol) ? sql`and l.propietario_id = ${u.id}` : sql``}
      and e.fin < now() and e.fin > now() - interval '14 days'
      and not exists (select 1 from crm.tareas t where t.empresa_id = ${empresaId} and t.origen_externo = 'resultado-cita:' || e.id::text)
      and not exists (select 1 from crm.eventos otra where otra.empresa_id = ${empresaId} and otra.quien_id = l.id and otra.inicio > e.inicio)
    order by e.inicio desc limit ${limite}`);
  return r.rows.map((f) => ({ id: f.id, asunto: f.asunto, inicio: iso(f.inicio), leadId: f.lead, nombre: nombreVisible(leadDef, { id: f.lead, nombre: f.nombre, apellidos: f.apellidos }), telefono: f.telefono }));
}

export interface DeshacerResultado {
  eventoId: string;
  leadId: string;
  estadoAnterior: string | null;
}

/**
 * Anota si asistió y deja puesto lo que sigue: si asistió, hacerle seguimiento el siguiente día hábil; si no, volver a agendar
 * hoy mismo. Decirlo dos veces no crea nada de más.
 */
export async function anotarResultado(eventoId: string, resultado: ResultadoCita, u: Usuario): Promise<DeshacerResultado> {
  await exigirPermiso("escribir");
  const cita = UUID.test(eventoId) ? await obtener("eventos", eventoId) : null;
  if (!cita || cita.quienObjeto !== "candidatos" || typeof cita.quienId !== "string") throw new Error("Esta cita ya no existe.");
  if ((cita.inicio as Date).getTime() > Date.now()) throw new Error("Esta cita todavía no ha pasado.");
  const lead = await obtener("candidatos", cita.quienId);
  if (!lead) throw new Error("Este lead ya no existe o no es tuyo.");
  const db = await bd();
  const marca = marcaDe(eventoId);
  const [ya] = await db.select({ id: tareas.id }).from(tareas).where(and(eq(tareas.empresaId, await empresaActual()), eq(tareas.origenExterno, marca))).limit(1);
  if (ya) throw new Error("Ya se había anotado cómo salió esta cita.");
  const base = { tipo: "llamada", quienObjeto: "candidatos", quienId: lead.id, propietarioId: lead.propietarioId ?? u.id };
  const t = RESULTADO[resultado];
  await crear("tareas", { ...base, tipo: "tarea", asunto: t.hecho, estado: "completada", fechaVencimiento: fechaLocal(), origenExterno: marca }, u.id);
  await crear("tareas", { ...base, asunto: t.sigue, estado: "no_iniciada", fechaVencimiento: resultado === "asistio" ? diaHabil(hoyMas(1)) : fechaLocal(), origenExterno: `${marca}:luego` }, u.id);
  const sube = resultado === "asistio" && ["nuevo", "contactado"].includes(String(lead.estado));
  if (sube) await actualizar("candidatos", lead.id, { estado: "en_seguimiento" }, u.id);
  return { eventoId, leadId: lead.id, estadoAnterior: sube ? String(lead.estado) : null };
}

export async function deshacerResultado(d: DeshacerResultado, u: Usuario): Promise<void> {
  await exigirPermiso("escribir");
  if (!UUID.test(d.eventoId) || !UUID.test(d.leadId)) throw new Error("No se puede deshacer.");
  const lead = await obtener("candidatos", d.leadId);
  if (!lead) throw new Error("Este lead ya no existe o no es tuyo.");
  const db = await bd();
  await db.delete(tareas).where(and(eq(tareas.empresaId, await empresaActual()), eq(tareas.quienId, d.leadId), like(tareas.origenExterno, `${marcaDe(d.eventoId)}%`)));
  if (d.estadoAnterior && ["nuevo", "contactado"].includes(d.estadoAnterior) && lead.estado === "en_seguimiento") await actualizar("candidatos", d.leadId, { estado: d.estadoAnterior }, u.id);
}

// ---------------------------------------------------------------------------
// Las opciones de cada filtro, con cuántos leads hay
// ---------------------------------------------------------------------------

export interface OpcionFiltro {
  valor: string;
  etiqueta: string;
  total: number;
}

export type CampoFiltro = (typeof FILTROS_RAPIDOS)[number]["campo"];

/** Qué se puede elegir en un filtro y cuántos quedarían, contando los otros filtros que ya están puestos. */
export async function opcionesDe(campo: CampoFiltro, o: { vista: string; q: string; filtros: Condicion[] }, usuarioId: string): Promise<OpcionFiltro[]> {
  const def = campoDeFiltro(leadDef, campo)!;
  const opciones = { vista: o.vista, q: o.q, usuarioId, filtros: o.filtros.filter((f) => f.campo !== campo) };
  if (campo === "siguiente" || campo === "llego") {
    return Promise.all(def.opciones!.map(async (x) => ({ valor: x.valor, etiqueta: x.etiqueta, total: (await agruparPor("candidatos", "__total", { ...opciones, donde: [{ campo, operador: "igual", valor: x.valor }] }))[0]?.total ?? 0 })));
  }
  const grupos = await agruparPor("candidatos", campo, opciones);
  const de = (valor: string | null) => grupos.find((g) => g.valor === valor)?.total ?? 0;
  if (def.opciones) return def.opciones.map((x) => ({ valor: x.valor, etiqueta: x.etiqueta, total: de(x.valor) }));
  // Personas y canales: los que tienen leads, y los que ya están elegidos aunque ahora den cero.
  const elegidos = o.filtros.filter((f) => f.campo === campo).flatMap((f) => f.valor ?? []).filter((v) => UUID.test(v));
  const ids = [...new Set([...grupos.flatMap((g) => g.valor ?? []), ...elegidos])];
  const nombres = await nombresDeIds(def.objetoDestino!, ids);
  const lista = ids.flatMap((id) => (nombres.has(id) ? [{ valor: id, etiqueta: nombres.get(id)!, total: de(id) }] : [])).sort((a, b) => b.total - a.total);
  const sin = de(null);
  return [...lista, ...(sin || o.filtros.some((f) => f.campo === campo && f.valor?.includes(NINGUNO)) ? [{ valor: NINGUNO, etiqueta: campo === "propietarioId" ? "Sin asesor" : "Sin identificar", total: sin }] : [])];
}
