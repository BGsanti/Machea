"use server";

import { and, eq, inArray, isNotNull, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { ErrorPermiso, puede, type Permiso } from "@/auth/permisos";
import { requerirPermiso, requerirUsuario } from "@/auth/sesion";
import { bd } from "@/db/cliente";
import type { Usuario } from "@/db/contexto";
import { configuracion, prospectoContactos, prospectoPersonas, prospectos, usuarios } from "@/db/esquema";
import { desdeHoraLocal, fechaLocal } from "../fechas";
import type { EstadoAccion } from "../servidor/acciones";
import { obtenerConfiguracion } from "../servidor/consultas";
import { textoDeError } from "../servidor/errores";
import { camilaConectada, encolar, sacarDeLaCola, telefonoDeCamila } from "./camila";
import { delUsuario, historialDe, mediosDe, type ContactoVista } from "./datos";
import { agrupar, leerFila, type Mapa, type ProspectoNuevo } from "./importar";
import { claveDeEmpresa, correosDe, dominioDe, linkedinLimpio, sinTildes, telefonosDe, urlLimpia } from "./limpieza";
import { moverLote, PRIMERO_LAS_MEJORES, programarCanal } from "./lote";
import { anotarContacto, deshacerUltimo, pasarALead } from "./registro";
import { CAMILA, CANALES, diaHabil, esDiaDeContacto, PASO_LLAMADA, pasoDisponible, pasoInicial, PASOS, repartirDias, RESULTADOS, tieneClave, type Canal, type Paso, type Responsables } from "./secuencia";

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
    const porDia = ritmo(datos.porDia, 10);
    const desde = diaDesde(datos.desde);
    const validas = new Set((await db.select({ id: usuarios.id }).from(usuarios).where(and(inArray(usuarios.id, personas), eq(usuarios.empresaId, u.empresaId), eq(usuarios.activo, true)))).map((x) => x.id));
    if (validas.size !== personas.length) return falla("Alguna de esas personas ya no está en el equipo.");
    const filas = await db
      .select()
      .from(prospectos)
      .where(and(inArray(prospectos.id, elegidas), eq(prospectos.empresaId, u.empresaId)))
      .orderBy(...PRIMERO_LAS_MEJORES);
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
    const hecho = await db.transaction(async (tx) => {
      const [p] = await tx.update(prospectos).set({ proximoEn: dia, actualizadoEn: new Date() }).where(and(eq(prospectos.id, id), delUsuario(u), eq(prospectos.noContactar, false))).returning();
      if (p?.conCamilaEn) await encolar(tx, u.empresaId, p, dia);
      return Boolean(p);
    });
    if (!hecho) return falla("No se pudo cambiar la fecha.");
    return { ok: true, mensaje: esDiaDeContacto(fecha) ? "Fecha cambiada." : `Ese día no se contacta: quedó para el ${dia.slice(8)}/${dia.slice(5, 7)}.` };
  });
}

type Tx = Parameters<Parameters<Bd["transaction"]>[0]>[0];
type Fila = typeof prospectos.$inferSelect;
const diaDesde = (v: unknown) => {
  const hoy = fechaLocal();
  return typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) && v > hoy ? v : hoy;
};
const ritmo = (v: unknown, porDefecto: number) => Math.min(100, Math.max(1, Math.trunc(Number(v)) || porDefecto));

/** Las pone en la cola de Camila, `porDia` cada día. Devuelve cuántas quedaron. Las que no tienen dueño quedan a nombre de quien las manda. */
async function mandarACamila(tx: Tx, u: Usuario, filas: Fila[], porDia: number, desde: string): Promise<number> {
  const dias = repartirDias(filas.length, porDia, desde);
  let n = 0;
  for (const p of filas) {
    const dia = dias[n]!;
    const cola = await encolar(tx, u.empresaId, p, dia);
    if (cola === "excluido") {
      // Pidieron en otra llamada o por WhatsApp que no los contacten: vale para todos los canales.
      await tx.update(prospectos).set({ estado: "no_interesa", noContactar: true, proximoEn: null, conCamilaEn: null, actualizadoEn: new Date() }).where(eq(prospectos.id, p.id));
      continue;
    }
    if (cola !== "en_cola" && cola !== "llamando") continue;
    await tx.update(prospectos).set({ estado: "en_secuencia", paso: Math.max(p.estado === "sin_respuesta" ? 0 : p.paso, PASO_LLAMADA), proximoEn: dia, conCamilaEn: new Date(), propietarioId: p.propietarioId ?? u.id, actualizadoEn: new Date() }).where(eq(prospectos.id, p.id));
    n++;
  }
  return n;
}

/** Pone empresas en la cola de llamadas de Camila, o las saca. */
export async function marcarCamila(lista: string[], conCamila: boolean, datos: { porDia?: number; desde?: string } = {}): Promise<EstadoAccion> {
  return correr("repartir", async ({ u, db }) => {
    const elegidas = ids(lista);
    if (!elegidas.length) return falla("Elige las empresas.");
    if (conCamila && !(await camilaConectada(db))) return falla(SIN_CAMILA);
    return db.transaction(async (tx) => {
      const base = and(inArray(prospectos.id, elegidas), eq(prospectos.empresaId, u.empresaId));
      if (!conCamila) {
        const r = await tx.update(prospectos).set({ conCamilaEn: null, actualizadoEn: new Date() }).where(and(base, isNotNull(prospectos.conCamilaEn))).returning({ telefonos: prospectos.telefonos });
        await sacarDeLaCola(tx, u.empresaId, r.flatMap((x) => x.telefonos));
        return { ok: true, mensaje: `${r.length} fuera de la cola de Camila.` };
      }
      const filas = await tx.select().from(prospectos).where(and(base, eq(prospectos.noContactar, false), inArray(prospectos.estado, ["sin_empezar", "en_secuencia", "sin_respuesta"]))).orderBy(...PRIMERO_LAS_MEJORES).for("update");
      const n = await mandarACamila(tx, u, filas, ritmo(datos.porDia, 20), diaDesde(datos.desde));
      const fuera = elegidas.length - n;
      return n ? { ok: true, mensaje: `${n} en la cola de Camila.${fuera ? ` ${fuera} no entraron.` : ""}` } : falla("Ninguna se puede llamar: no tienen teléfono, ya hablaron con Camila o pidieron que no las contacten.");
    });
  });
}

/** Empieza (o sigue) por un canal con una lista de empresas: cada día `porDia`, a nombre de `quien`. Las llamadas las puede hacer Camila. */
export async function lanzarCanal(lista: string[], datos: { canal: Paso["canal"]; quien: string; porDia: number; desde: string }): Promise<EstadoAccion> {
  const { canal, quien } = datos;
  if (quien === CAMILA) return canal === "llamada" ? marcarCamila(lista, true, datos) : falla("Camila solo hace llamadas.");
  return correr("repartir", async ({ u, db }) => {
    const elegidas = ids(lista);
    if (!elegidas.length || !PASOS.some((x) => x.canal === canal)) return falla("Elige las empresas y el canal.");
    const [persona] = await db.select({ nombre: usuarios.name, rol: usuarios.rol }).from(usuarios).where(and(eq(usuarios.id, corto(quien, 100)), eq(usuarios.empresaId, u.empresaId), eq(usuarios.activo, true)));
    if (!persona || !puede(persona.rol, "escribir")) return falla("Elige a alguien del equipo que pueda contactar.");
    const n = await programarCanal(db, u, elegidas, { canal, quien, porDia: ritmo(datos.porDia, 20), desde: diaDesde(datos.desde) });
    if (!n) return falla("Ninguna tiene ese dato de contacto.");
    const fuera = elegidas.length - n;
    return { ok: true, mensaje: `${n} ${n === 1 ? "programada" : "programadas"} para ${persona.nombre}.${fuera ? ` ${fuera} no entraron.` : ""}` };
  });
}

/** Mueve de una vez la fecha de las que ya están programadas, `porDia` cada día. Las de Camila cambian también en su cola. */
export async function moverFechas(lista: string[], datos: { porDia: number; desde: string }): Promise<EstadoAccion> {
  return correr("repartir", async ({ u, db }) => {
    const elegidas = ids(lista);
    if (!elegidas.length) return falla("Elige las empresas.");
    const dias = await moverLote(db, u, elegidas, { porDia: ritmo(datos.porDia, 20), desde: diaDesde(datos.desde) });
    const ultima = dias.at(-1);
    if (!ultima) return falla("Ninguna de esas está programada todavía.");
    return { ok: true, mensaje: `${dias.length} ${dias.length === 1 ? "empresa movida" : "empresas movidas"}, hasta el ${ultima.slice(8)}/${ultima.slice(5, 7)}.` };
  });
}
const SIN_CAMILA = "Falta conectar a Camila con la base de datos.";

/**
 * Reparte las que no han empezado, cada una por su mejor canal, y guarda quién lleva cada canal. Desde ahí la empresa cambia de
 * responsable sola a medida que avanza: LinkedIn, correo y llamada.
 */
export async function repartirPorCanal(lista: string[], datos: { responsables: Responsables; porDia: Partial<Record<Paso["canal"], number>>; desde: string }): Promise<EstadoAccion> {
  return correr("repartir", async ({ u, db }) => {
    const elegidas = ids(lista);
    const quien: Responsables = {};
    for (const c of ["linkedin", "correo", "llamada"] as const) if (corto(datos.responsables?.[c], 100)) quien[c] = corto(datos.responsables[c], 100);
    if (!elegidas.length || !Object.keys(quien).length) return falla("Elige quién lleva al menos un canal.");
    if (quien.linkedin === CAMILA || quien.correo === CAMILA) return falla("Camila solo hace llamadas.");
    const personas = [...new Set(Object.values(quien).filter((x) => x !== CAMILA))];
    const equipo = personas.length ? await db.select({ id: usuarios.id, nombre: usuarios.name, rol: usuarios.rol }).from(usuarios).where(and(inArray(usuarios.id, personas), eq(usuarios.empresaId, u.empresaId), eq(usuarios.activo, true))) : [];
    if (equipo.filter((x) => puede(x.rol, "escribir")).length !== personas.length) return falla("Alguna de esas personas ya no está en el equipo o no puede contactar.");
    if (quien.llamada === CAMILA && !(await camilaConectada(db))) return falla(SIN_CAMILA);
    const desde = diaDesde(datos.desde);
    return db.transaction(async (tx) => {
      await tx.update(configuracion).set({ prospeccion: quien, actualizadoEn: new Date() }).where(eq(configuracion.empresaId, u.empresaId));
      const filas = await tx
        .select()
        .from(prospectos)
        .where(and(inArray(prospectos.id, elegidas), eq(prospectos.empresaId, u.empresaId), eq(prospectos.estado, "sin_empezar"), eq(prospectos.noContactar, false)))
        .orderBy(...PRIMERO_LAS_MEJORES)
        .for("update");
      const medios = await mediosDe(tx, filas);
      const partes: string[] = [];
      let hechas = 0;
      for (const c of ["linkedin", "correo", "llamada"] as const) {
        const r = quien[c];
        const suyas = filas.filter((p) => {
          const i = pasoInicial(medios.get(p.id)!);
          return i !== null && PASOS[i]!.canal === c;
        });
        if (!r || !suyas.length) continue;
        let n = suyas.length;
        if (r === CAMILA) n = await mandarACamila(tx, u, suyas, ritmo(datos.porDia?.[c], 20), desde);
        else {
          const dias = repartirDias(suyas.length, ritmo(datos.porDia?.[c], 15), desde);
          const paso = PASOS.findIndex((x) => x.canal === c);
          for (const [i, p] of suyas.entries()) await tx.update(prospectos).set({ propietarioId: r, paso, proximoEn: dias[i]!, actualizadoEn: new Date() }).where(eq(prospectos.id, p.id));
        }
        hechas += n;
        partes.push(`${n} para ${r === CAMILA ? "Camila" : equipo.find((x) => x.id === r)!.nombre}`);
      }
      const quedan = filas.length - hechas;
      return { ok: true, mensaje: `${partes.length ? `Repartidas: ${partes.join(", ")}.` : "Guardado."}${quedan ? ` ${quedan} sin repartir.` : ""}` };
    });
  });
}

export async function eliminarProspectos(lista: string[]): Promise<EstadoAccion> {
  return correr("eliminar", async ({ u, db }) => {
    const elegidas = ids(lista);
    if (!elegidas.length) return falla("Elige las empresas.");
    // Las que pidieron no ser contactadas se quedan: si se borran, una importación podría volver a traerlas.
    const r = await db.transaction(async (tx) => {
      const borradas = await tx.delete(prospectos).where(and(inArray(prospectos.id, elegidas), eq(prospectos.empresaId, u.empresaId), eq(prospectos.noContactar, false))).returning({ telefonos: prospectos.telefonos, conCamilaEn: prospectos.conCamilaEn });
      await sacarDeLaCola(tx, u.empresaId, borradas.filter((x) => x.conCamilaEn).flatMap((x) => x.telefonos));
      return borradas;
    });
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
      const [antes] = await db.select().from(prospectos).where(and(eq(prospectos.id, id), delUsuario(u)));
      if (!antes) return falla("Esta empresa ya no está en tu lista.");
      await db.transaction(async (tx) => {
        await tx.update(prospectos).set({ ...valores, ...(antes.sitioWeb === sitioWeb ? {} : { logo: null, logoBuscadoEn: null }) }).where(eq(prospectos.id, id));
        if (!antes.conCamilaEn || telefonoDeCamila(antes.telefonos) === telefonoDeCamila(telefonos)) return;
        // Cambió el número al que iba a llamar Camila: sale el viejo y entra el nuevo.
        await sacarDeLaCola(tx, u.empresaId, antes.telefonos);
        const cola = await encolar(tx, u.empresaId, { id, telefonos }, antes.proximoEn ?? diaHabil(fechaLocal()));
        if (cola !== "en_cola" && cola !== "llamando") await tx.update(prospectos).set({ conCamilaEn: null }).where(eq(prospectos.id, id));
      });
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
