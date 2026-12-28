"use server";

import { and, eq, inArray, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { ErrorPermiso, type Permiso } from "@/auth/permisos";
import { requerirPermiso, requerirUsuario } from "@/auth/sesion";
import { bd } from "@/db/cliente";
import type { Usuario } from "@/db/contexto";
import { prospectoContactos, prospectoPersonas, prospectos, usuarios } from "@/db/esquema";
import { desdeHoraLocal, fechaLocal } from "../fechas";
import type { EstadoAccion } from "../servidor/acciones";
import { obtenerConfiguracion } from "../servidor/consultas";
import { textoDeError } from "../servidor/errores";
import { delUsuario, historialDe, mediosDe, type ContactoVista } from "./datos";
import { agrupar, leerFila, type Mapa, type ProspectoNuevo } from "./importar";
import { claveDeEmpresa, correosDe, dominioDe, linkedinLimpio, sinTildes, telefonosDe, urlLimpia } from "./limpieza";
import { anotarContacto, deshacerUltimo, pasarALead } from "./registro";
import { CANALES, diaHabil, esDiaDeContacto, pasoDisponible, repartirDias, RESULTADOS, tieneClave, type Canal } from "./secuencia";

/** Todo lo que se hace en Prospección. Solo existe para la empresa de Machea; cada acción revisa el permiso y la empresa. */

const ES_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const falla = (mensaje: string): EstadoAccion => ({ ok: false, mensaje });
const ids = (v: unknown): string[] => (Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === "string" && ES_ID.test(x)))].slice(0, 5000) : []);
const corto = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
type Bd = Awaited<ReturnType<typeof bd>>;

async function entrar(permiso: Permiso): Promise<{ u: Usuario; db: Bd }> {
  const u = await requerirPermiso(permiso);
  if ((await obtenerConfiguracion()).perfil !== "machea") throw new ErrorPermiso("Prospección no está disponible en esta cuenta.");
  return { u, db: await bd() };
}
async function correr(permiso: Permiso, fn: (x: { u: Usuario; db: Bd }) => Promise<EstadoAccion>): Promise<EstadoAccion> {
  try {
    const r = await fn(await entrar(permiso));
    if (r.ok) revalidatePath("/", "layout");
    return r;
  } catch (e) {
    return falla(textoDeError(e));
  }
}

export async function verHistorial(id: string): Promise<ContactoVista[]> {
  if (!ES_ID.test(id)) return [];
  return historialDe(await requerirUsuario(), id);
}

/** Anota un contacto y mueve la secuencia. `cuando`: la hora de la demo («AAAA-MM-DDTHH:mm»). */
export async function registrarContacto(id: string, datos: { canal: string; resultado: string; nota?: string; cuando?: string }): Promise<EstadoAccion> {
  return correr("escribir", async ({ u, db }) => {
    const { canal, resultado } = datos;
    if (!ES_ID.test(id) || !tieneClave(CANALES, canal) || !tieneClave(RESULTADOS, resultado)) return falla("Elige por dónde le hablaste y qué pasó.");
    const nota = corto(datos.nota, 2000) || null;
    if (resultado === "nota" && !nota) return falla("Escribe la nota.");
    const inicio = resultado === "demo" ? desdeHoraLocal(corto(datos.cuando, 16)) : null;
    if (resultado === "demo" && (!inicio || inicio < new Date())) return falla("Elige el día y la hora de la demo.");
    const r = await anotarContacto(db, u, id, { canal, resultado, nota });
    if (r.ok && inicio) await pasarALead(db, u, id, inicio, nota);
    return r;
  });
}

/** Deshace el último contacto anotado de una empresa (no borra el lead ni la cita que ya se crearon). */
export async function deshacerContacto(id: string): Promise<EstadoAccion> {
  return correr("escribir", async ({ u, db }) => {
    if (!ES_ID.test(id)) return falla("Ya no existe.");
    return deshacerUltimo(db, u, id);
  });
}

/** Reparte empresas entre una o varias personas y las pone en agenda, `porDia` por persona. No toca las que ya van en camino. */
export async function asignar(lista: string[], datos: { personas: string[]; porDia: number; desde: string }): Promise<EstadoAccion> {
  return correr("repartir", async ({ u, db }) => {
    const elegidas = ids(lista);
    const personas = Array.isArray(datos.personas) ? [...new Set(datos.personas.filter((x) => typeof x === "string"))].slice(0, 50) : [];
    if (!elegidas.length || !personas.length) return falla("Elige las empresas y a quién se las das.");
    const porDia = Math.min(100, Math.max(1, Math.trunc(Number(datos.porDia)) || 10));
    const hoy = fechaLocal();
    const desde = /^\d{4}-\d{2}-\d{2}$/.test(datos.desde) && !Number.isNaN(Date.parse(datos.desde)) && datos.desde > hoy ? datos.desde : hoy;
    const validas = new Set((await db.select({ id: usuarios.id }).from(usuarios).where(and(inArray(usuarios.id, personas), eq(usuarios.empresaId, u.empresaId), eq(usuarios.activo, true)))).map((x) => x.id));
    if (validas.size !== personas.length) return falla("Alguna de esas personas ya no está en el equipo.");
    const filas = await db
      .select()
      .from(prospectos)
      .where(and(inArray(prospectos.id, elegidas), eq(prospectos.empresaId, u.empresaId)))
      .orderBy(prospectos.prioridad, sql`${prospectos.puntaje} desc nulls last`, prospectos.nombre);
    const medios = await mediosDe(db, filas);
    const cambios = filas.map((p, i) => ({ p, quien: personas[i % personas.length]! }));
    // Las que ya empezaron conservan su fecha: solo cambian de persona.
    const nuevas = cambios.filter(({ p }) => p.estado === "sin_empezar" && !p.noContactar);
    const fechas = new Map<string, string>();
    for (const quien of personas) {
      const suyas = nuevas.filter((c) => c.quien === quien);
      const dias = repartirDias(suyas.length, porDia, desde);
      suyas.forEach((c, i) => fechas.set(c.p.id, dias[i]!));
    }
    await db.transaction(async (tx) => {
      for (const { p, quien } of cambios) {
        const dia = fechas.get(p.id);
        const paso = dia ? pasoDisponible(p.paso, medios.get(p.id)!) : null;
        await tx.update(prospectos).set({ propietarioId: quien, ...(dia ? { proximoEn: dia, paso: paso ?? 0 } : {}), actualizadoEn: new Date() }).where(eq(prospectos.id, p.id));
      }
    });
    const ultima = [...fechas.values()].sort().at(-1);
    return { ok: true, mensaje: `${cambios.length} ${cambios.length === 1 ? "empresa asignada" : "empresas asignadas"}${ultima ? `, con primer contacto hasta el ${ultima.slice(8)}/${ultima.slice(5, 7)}` : ""}.` };
  });
}

export async function cambiarFecha(id: string, fecha: string): Promise<EstadoAccion> {
  return correr("escribir", async ({ u, db }) => {
    if (!ES_ID.test(id) || !/^\d{4}-\d{2}-\d{2}$/.test(fecha) || Number.isNaN(Date.parse(fecha)) || fecha < fechaLocal()) return falla("Elige una fecha de hoy en adelante.");
    const dia = diaHabil(fecha);
    const r = await db.update(prospectos).set({ proximoEn: dia, actualizadoEn: new Date() }).where(and(eq(prospectos.id, id), delUsuario(u), eq(prospectos.noContactar, false))).returning({ id: prospectos.id });
    if (!r.length) return falla("No se pudo cambiar la fecha.");
    return { ok: true, mensaje: esDiaDeContacto(fecha) ? "Fecha cambiada." : `Ese día no se contacta: quedó para el ${dia.slice(8)}/${dia.slice(5, 7)}.` };
  });
}

/** Marca (o desmarca) las que van en la lista de Camila: mientras tanto nadie más las llama. */
export async function marcarCamila(lista: string[], conCamila: boolean): Promise<EstadoAccion> {
  return correr("repartir", async ({ u, db }) => {
    const elegidas = ids(lista);
    if (!elegidas.length) return falla("Elige las empresas.");
    const r = await db
      .update(prospectos)
      .set({ conCamilaEn: conCamila ? new Date() : null, actualizadoEn: new Date() })
      .where(and(inArray(prospectos.id, elegidas), eq(prospectos.empresaId, u.empresaId), conCamila ? and(eq(prospectos.noContactar, false), inArray(prospectos.estado, ["sin_empezar", "en_secuencia", "sin_respuesta"]), sql`jsonb_array_length(${prospectos.telefonos}) > 0`) : undefined))
      .returning({ id: prospectos.id });
    return { ok: true, mensaje: conCamila ? `${r.length} en la lista de Camila.` : `${r.length} fuera de la lista de Camila.`, id: String(r.length) };
  });
}

export async function eliminarProspectos(lista: string[]): Promise<EstadoAccion> {
  return correr("eliminar", async ({ u, db }) => {
    const elegidas = ids(lista);
    if (!elegidas.length) return falla("Elige las empresas.");
    // Las que pidieron no ser contactadas se quedan: si se borran, una importación podría volver a traerlas.
    const r = await db.delete(prospectos).where(and(inArray(prospectos.id, elegidas), eq(prospectos.empresaId, u.empresaId), eq(prospectos.noContactar, false))).returning({ id: prospectos.id });
    const quedan = elegidas.length - r.length;
    return { ok: true, mensaje: `${r.length} ${r.length === 1 ? "empresa borrada" : "empresas borradas"}${quedan ? `. ${quedan} se ${quedan === 1 ? "conserva" : "conservan"} porque pidieron que no las contacten` : ""}.` };
  });
}

/** Crea o cambia una empresa a mano. */
export async function guardarProspecto(datos: FormData): Promise<EstadoAccion> {
  return correr("escribir", async ({ u, db }) => {
    const d = (k: string, max = 300) => corto(datos.get(k), max);
    const id = d("id", 40);
    const nombre = d("nombre", 160);
    if (!nombre) return falla("Escribe el nombre de la empresa.");
    const sitioWeb = urlLimpia(d("sitioWeb", 500));
    const linkedin = linkedinLimpio(d("linkedin", 500));
    const telefonos = telefonosDe(d("telefonos"));
    const correos = correosDe(d("correos", 500));
    if (d("sitioWeb") && !sitioWeb) return falla("La página web no parece válida.");
    if (d("linkedin") && !linkedin) return falla("El enlace de LinkedIn no parece válido.");
    if (d("telefonos") && !telefonos.length) return falla("El teléfono debe ser colombiano, de 10 dígitos.");
    if (d("correos") && !correos.length) return falla("El correo no parece válido.");
    const prioridad = d("prioridad", 1);
    const valores = {
      nombre,
      clave: claveDeEmpresa(nombre),
      tipo: d("tipo") === "constructora" ? "constructora" : "inmobiliaria",
      ciudad: d("ciudad", 120) || null,
      sitioWeb,
      dominio: dominioDe(sitioWeb),
      linkedin,
      telefonos,
      correos,
      prioridad: ["A", "B", "C"].includes(prioridad) ? prioridad : "C",
      notas: d("notas", 2000) || null,
      actualizadoEn: new Date(),
    };
    const [repetida] = await db.select({ id: prospectos.id }).from(prospectos).where(and(eq(prospectos.empresaId, u.empresaId), eq(prospectos.clave, valores.clave)));
    if (repetida && repetida.id !== id) return falla("Esa empresa ya está en la lista.");
    let destino = id;
    if (id) {
      if (!ES_ID.test(id)) return falla("Ya no existe.");
      const [antes] = await db.select({ sitioWeb: prospectos.sitioWeb }).from(prospectos).where(and(eq(prospectos.id, id), delUsuario(u)));
      if (!antes) return falla("Esta empresa ya no está en tu lista.");
      await db.update(prospectos).set({ ...valores, ...(antes.sitioWeb === sitioWeb ? {} : { logo: null, logoBuscadoEn: null }) }).where(eq(prospectos.id, id));
    } else {
      const [n] = await db.insert(prospectos).values({ ...valores, empresaId: u.empresaId, creadoPorId: u.id, propietarioId: u.id, proximoEn: diaHabil(fechaLocal()), fuente: "Agregada a mano" }).returning({ id: prospectos.id });
      destino = n!.id;
    }
    const persona = d("persona", 160);
    if (persona) await agregarPersona(db, u.empresaId, destino, { nombre: persona, cargo: d("personaCargo", 160) || null, correo: correosDe(d("personaCorreo"))[0] ?? null, telefono: telefonosDe(d("personaTelefono"))[0] ?? null, linkedin: linkedinLimpio(d("personaLinkedin", 500)), fuente: "Agregada a mano" });
    return { ok: true, mensaje: id ? "Cambios guardados." : "Empresa agregada.", id: destino };
  });
}

type Persona = ProspectoNuevo["personas"][number];
async function agregarPersona(db: Pick<Bd, "select" | "insert" | "update">, empresaId: string, prospectoId: string, p: Persona) {
  const ya = (await db.select().from(prospectoPersonas).where(eq(prospectoPersonas.prospectoId, prospectoId))).find((x) => sinTildes(x.nombre) === sinTildes(p.nombre));
  if (!ya) {
    await db.insert(prospectoPersonas).values({ ...p, empresaId, prospectoId, creadoEn: sql`clock_timestamp()` });
    return;
  }
  // Se completa lo que falta; lo que ya había no se pisa.
  const faltan = Object.fromEntries((["cargo", "correo", "telefono", "linkedin"] as const).filter((k) => !ya[k] && p[k]).map((k) => [k, p[k]]));
  if (Object.keys(faltan).length) await db.update(prospectoPersonas).set(faltan).where(eq(prospectoPersonas.id, ya.id));
}

export async function borrarPersona(id: string): Promise<EstadoAccion> {
  return correr("escribir", async ({ u, db }) => {
    if (!ES_ID.test(id)) return falla("Ya no existe.");
    const [x] = await db.select({ id: prospectoPersonas.id }).from(prospectoPersonas).innerJoin(prospectos, eq(prospectos.id, prospectoPersonas.prospectoId)).where(and(eq(prospectoPersonas.id, id), delUsuario(u)));
    if (!x) return falla("Ya no existe.");
    await db.delete(prospectoPersonas).where(eq(prospectoPersonas.id, id));
    return { ok: true, mensaje: "Persona borrada." };
  });
}

export interface ResultadoProspectos {
  nuevas: number;
  completadas: number;
  iguales: number;
  malas: number;
  error?: string;
}

/** Importa un lote. Una empresa que ya está (por nombre, página o teléfono) no se repite: solo se completa lo que le falte. */
export async function importarProspectos(filas: Record<string, string>[], mapa: Mapa, archivo: string): Promise<ResultadoProspectos> {
  const r: ResultadoProspectos = { nuevas: 0, completadas: 0, iguales: 0, malas: 0 };
  try {
    const { u, db } = await entrar("importar");
    if (!Array.isArray(filas) || filas.length > 200) return { ...r, error: "Son demasiadas filas a la vez." };
    const leidas = filas.map((f) => leerFila(f, mapa));
    r.malas = leidas.filter((x) => "error" in x).length;
    const nuevos = agrupar(leidas.filter((x): x is ProspectoNuevo => !("error" in x)));
    await db.transaction(async (tx) => {
      const existentes = await tx.select(COLUMNAS).from(prospectos).where(eq(prospectos.empresaId, u.empresaId));
      for (const p of nuevos) {
        const ya =
          existentes.find((x) => x.clave === p.clave) ??
          (p.dominio ? existentes.find((x) => x.dominio === p.dominio) : undefined) ??
          existentes.find((x) => x.telefonos.some((t) => p.telefonos.includes(t)));
        let id: string;
        if (ya) {
          id = ya.id;
          const cambios: Record<string, unknown> = {};
          for (const k of ["ciudad", "sitioWeb", "dominio", "linkedin", "puntaje", "porque", "proyecto", "notas"] as const) if (ya[k] === null && p[k] !== null) cambios[k] = p[k];
          for (const k of ["telefonos", "correos"] as const) if (!ya[k].length && p[k].length) cambios[k] = p[k];
          const personasAntes = await tx.select({ n: sql<number>`count(*)::int` }).from(prospectoPersonas).where(eq(prospectoPersonas.prospectoId, id));
          for (const x of p.personas) await agregarPersona(tx, u.empresaId, id, x);
          const personasDespues = p.personas.length ? await tx.select({ n: sql<number>`count(*)::int` }).from(prospectoPersonas).where(eq(prospectoPersonas.prospectoId, id)) : personasAntes;
          if (Object.keys(cambios).length) {
            await tx.update(prospectos).set({ ...cambios, actualizadoEn: new Date() }).where(eq(prospectos.id, id));
            Object.assign(ya, cambios);
          }
          if (Object.keys(cambios).length || personasDespues[0]!.n !== personasAntes[0]!.n) r.completadas++;
          else r.iguales++;
        } else {
          const { personas, visita, prioridad, ...valores } = p;
          const [n] = await tx
            .insert(prospectos)
            .values({ ...valores, prioridad: prioridad ?? "C", fuente: p.fuente ?? corto(archivo, 200), empresaId: u.empresaId, creadoPorId: u.id, ultimoContactoEn: visita ? new Date(`${visita.fecha}T12:00:00-05:00`) : null })
            .returning(COLUMNAS);
          id = n!.id;
          existentes.push(n!);
          for (const x of personas) await agregarPersona(tx, u.empresaId, id, x);
          if (visita) await tx.insert(prospectoContactos).values({ empresaId: u.empresaId, prospectoId: id, canal: "visita" satisfies Canal, resultado: "enviado", nota: visita.nota, creadoEn: new Date(`${visita.fecha}T12:00:00-05:00`) });
          r.nuevas++;
        }
      }
    });
    revalidatePath("/prospeccion");
    return r;
  } catch (e) {
    return { nuevas: 0, completadas: 0, iguales: 0, malas: 0, error: textoDeError(e) };
  }
}

const COLUMNAS = {
  id: prospectos.id,
  clave: prospectos.clave,
  ciudad: prospectos.ciudad,
  sitioWeb: prospectos.sitioWeb,
  dominio: prospectos.dominio,
  linkedin: prospectos.linkedin,
  telefonos: prospectos.telefonos,
  correos: prospectos.correos,
  puntaje: prospectos.puntaje,
  porque: prospectos.porque,
  proyecto: prospectos.proyecto,
  notas: prospectos.notas,
};
