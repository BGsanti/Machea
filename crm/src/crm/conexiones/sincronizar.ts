import { createHash } from "node:crypto";
import { and, asc, eq, inArray, isNotNull, isNull, lt, ne, or, sql } from "drizzle-orm";
import type { PgUpdateSetSource } from "drizzle-orm/pg-core";
import { bd } from "@/db/cliente";
import { candidatos, conexionesExternas, contactosExternos, leadsMachea, usuarios, type ConteoConexion } from "@/db/esquema";
import { canalPorNombre } from "../canales/datos";
import { normalizarTelefono, partirNombre } from "../formularios/validar";
import { descifrar } from "../meta/cifrado";
import { llaveCorreo, llaveTelefono } from "../servidor/duplicados";
import { estadoDePrueba, mensajeDeCierre } from "../servidor/prueba";
import { telefonoValido } from "../validacion";
import { ADAPTADORES, type Claves, type ContactoExterno } from "./adaptadores";
import { crearPedir, ErrorExterno, esErrorExterno } from "./pedir";
import { proveedorDe } from "./proveedores";

/**
 * Trae los contactos de otro CRM a los leads de la empresa, una página a la vez, y recuerda por dónde va: si se corta, sigue desde
 * ahí. Una persona que ya está (por su teléfono o su correo) no se repite: se enlaza y solo se le completa lo que tenía vacío.
 *
 * Son personas de ANTES. Por eso entran como «Contactado», con la fecha que tenían en el otro CRM, y no crean tareas ni avisos, no
 * corren flujos, no se le mandan a Meta y nadie las llama solo. Reactivarlas es una decisión aparte (reactivar.ts).
 */
export type ConexionExterna = typeof conexionesExternas.$inferSelect;

const CADA_CUANTO_MS = 6 * 3_600_000;
const REINTENTO_MS = 30 * 60_000;
const CANDADO_MS = 3 * 60_000;
/** Más que esto no es la base de una inmobiliaria: es un error o un abuso. */
export const MAX_CONTACTOS = 50_000;

const CERO: ConteoConexion = { leidos: 0, nuevos: 0, yaEstaban: 0, actualizados: 0, sinDatos: 0 };

const huellaDe = (c: ContactoExterno) => createHash("sha256").update(JSON.stringify([c.nombre, c.apellidos, c.telefono, c.email, c.ciudad, c.interes, c.noContactar])).digest("base64url").slice(0, 22);

/** Un contacto listo para guardar: teléfono con el formato de Machea, nombre y apellidos separados. Null si no hay cómo contactarlo. */
export function limpiarContacto(c: ContactoExterno) {
  const crudo = c.telefono?.trim().slice(0, 40) ?? "";
  const telefono = normalizarTelefono(crudo)?.telefono ?? (telefonoValido(crudo) ? crudo : null);
  const email = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(c.email ?? "") ? c.email!.toLowerCase() : null;
  if (!telefono && !email) return null;
  const partido = c.nombre && !c.apellidos ? partirNombre(c.nombre) : { nombre: c.nombre, apellidos: c.apellidos ?? "(sin apellido)" };
  return { ...partido, telefono, email, ciudad: c.ciudad, interes: c.interes };
}

export interface Avance {
  /** Ya se leyó todo el otro CRM. */
  termino: boolean;
  /** La prueba gratis llegó a su tope: lo que falta entra cuando la empresa pase a un plan. */
  tope: string | null;
  /** Otra carga de la misma conexión está corriendo. */
  ocupada?: boolean;
  conteo: ConteoConexion;
  total: number | null;
  error?: string;
}

/** Corre hasta `presupuestoMs` y deja guardado el avance. Quien llama ya comprobó el permiso y la empresa. */
export async function sincronizar(empresaId: string, conexionId: string, presupuestoMs = 20_000): Promise<Avance> {
  const db = await bd();
  const esta = and(eq(conexionesExternas.id, conexionId), eq(conexionesExternas.empresaId, empresaId));
  const [con] = await db
    .update(conexionesExternas)
    .set({ ocupadaHasta: new Date(Date.now() + CANDADO_MS) })
    .where(and(esta, ne(conexionesExternas.estado, "quitada"), or(isNull(conexionesExternas.ocupadaHasta), lt(conexionesExternas.ocupadaHasta, new Date()))))
    .returning();
  if (!con) return { termino: false, tope: null, ocupada: true, conteo: CERO, total: null };

  const nombre = proveedorDe(con.proveedor)?.nombre ?? con.proveedor;
  const conteo: ConteoConexion = { ...CERO, ...(con.cursor ? con.enCurso : null) };
  let cursor = con.cursor;
  let total = con.cursor ? con.total : null;
  const guardar = (v: PgUpdateSetSource<typeof conexionesExternas>) => db.update(conexionesExternas).set({ ...v, actualizadoEn: new Date() }).where(esta);
  // Alguien pudo pausarla o quitarla mientras corría: eso manda sobre lo que se iba a guardar.
  const sigue = (estado: "activa" | "error") => sql<"activa">`case when ${conexionesExternas.estado} in ('pausada', 'quitada') then ${conexionesExternas.estado} else ${estado} end`;
  const programar = (d: Date | null) => sql<Date | null>`case when ${conexionesExternas.estado} in ('pausada', 'quitada') then null else ${d?.toISOString() ?? null}::timestamptz end`;
  const fin = Date.now() + presupuestoMs;
  try {
    const adaptador = ADAPTADORES[con.proveedor];
    if (!adaptador) throw new ErrorExterno("Este CRM ya no se puede sincronizar.");
    const pedir = crearPedir(nombre);
    const guardadas = JSON.parse(descifrar(con.credenciales)) as Claves;
    const claves = adaptador.preparar ? await adaptador.preparar(guardadas, pedir) : guardadas;
    do {
      const p = await adaptador.pagina(claves, cursor, pedir);
      const { tope } = await guardarPagina(empresaId, con, nombre, p.contactos, conteo);
      total = p.total ?? total;
      if (tope) {
        // El avance queda donde iba: con un plan, la carga sigue desde esta misma página.
        await guardar({ cursor, enCurso: conteo, total, ultimoError: tope, proximaEn: null, ultimoResultado: conteo, ultimaEn: new Date() });
        return { termino: false, tope, conteo, total };
      }
      conteo.leidos += p.contactos.length;
      if (p.siguiente === cursor && cursor !== null) throw new ErrorExterno(`${nombre} repitió la misma página. Lo intentamos más tarde.`, "espera");
      cursor = conteo.leidos >= MAX_CONTACTOS ? null : p.siguiente;
      await guardar({ cursor, enCurso: cursor ? conteo : null, total, ocupadaHasta: new Date(Date.now() + CANDADO_MS) });
    } while (cursor && Date.now() < fin);
    // Si quedó a medias, el cron la retoma aunque se cierre la pantalla.
    const proxima = !cursor && con.alDia ? new Date(Date.now() + CADA_CUANTO_MS) : cursor ? new Date() : null;
    await guardar({ estado: sigue("activa"), ultimoError: null, proximaEn: programar(proxima), ...(cursor ? {} : { ultimoResultado: conteo, ultimaEn: new Date() }) });
    return { termino: !cursor, tope: null, conteo, total };
  } catch (e) {
    const externo = esErrorExterno(e);
    if (!externo) console.error("[conexiones] sincronizar:", e instanceof Error ? e.message : e);
    const error = externo ? e.message : "Algo falló de nuestro lado. Lo intentamos de nuevo en media hora.";
    const clave = externo && e.tipo === "clave";
    // Un pedido rechazado a mitad de camino casi siempre es un cursor vencido: se empieza de nuevo (lo ya traído no se repite).
    const deNuevo = externo && e.tipo === "otro" ? { cursor: null, enCurso: null } : {};
    await guardar({ ...deNuevo, ...(clave ? { estado: sigue("error") } : {}), ultimoError: error, proximaEn: programar(clave ? null : new Date(Date.now() + REINTENTO_MS)) });
    return { termino: false, tope: null, conteo, total, error };
  } finally {
    await guardar({ ocupadaHasta: null }).catch(() => undefined);
  }
}

async function guardarPagina(empresaId: string, con: ConexionExterna, nombreCrm: string, crudos: ContactoExterno[], conteo: ConteoConexion): Promise<{ tope: string | null }> {
  if (!crudos.length) return { tope: null };
  const db = await bd();
  const deLaEmpresa = eq(candidatos.empresaId, empresaId);
  // El mismo contacto dos veces en una página: gana el último.
  const contactos = [...new Map(crudos.map((c) => [c.externoId, c])).values()];
  const enlaces = new Map(
    (await db.select().from(contactosExternos).where(and(eq(contactosExternos.conexionId, con.id), inArray(contactosExternos.externoId, contactos.map((c) => c.externoId))))).map((x) => [x.externoId, x]),
  );

  const listos = contactos.map((c) => ({ c, huella: huellaDe(c), datos: limpiarContacto(c), enlace: enlaces.get(c.externoId) }));
  // Los que ya están en el CRM por otro camino: mismo teléfono (sin importar cómo se escribió) o mismo correo.
  const porEnlazar = listos.filter((x) => !x.enlace && x.datos);
  const telefonos = [...new Set(porEnlazar.map((x) => llaveTelefono(x.datos!.telefono)).filter((x): x is string => Boolean(x)))];
  const correos = [...new Set(porEnlazar.map((x) => llaveCorreo(x.datos!.email)).filter((x): x is string => Boolean(x)))];
  const porTelefono = new Map<string, string>();
  const porCorreo = new Map<string, string>();
  if (telefonos.length || correos.length) {
    const digitos = sql`regexp_replace(regexp_replace(${candidatos.telefono}, '[^0-9]', '', 'g'), '^57(?=[0-9]{10}$)', '')`;
    const previos = await db
      .select({ id: candidatos.id, telefono: candidatos.telefono, email: candidatos.email })
      .from(candidatos)
      .where(and(deLaEmpresa, or(telefonos.length ? inArray(digitos, telefonos) : undefined, correos.length ? inArray(sql`lower(${candidatos.email})`, correos) : undefined)))
      .orderBy(asc(candidatos.creadoEn));
    for (const p of previos) recordarLead(porTelefono, porCorreo, p);
  }

  const prueba = await estadoDePrueba(empresaId);
  let cupo = prueba.motivoCierre === "vencida" ? 0 : prueba.leadsMax === null ? Infinity : Math.max(0, prueba.leadsMax - prueba.leadsUsados);
  const [dueno] = await db.select({ id: usuarios.id }).from(usuarios).where(and(eq(usuarios.empresaId, empresaId), eq(usuarios.rol, "admin"))).orderBy(asc(usuarios.createdAt)).limit(1);
  const canales = new Map<string, string | null>();

  for (const { c, huella, datos, enlace } of listos) {
    if (enlace) {
      if (enlace.huella === huella) continue;
      // Cambió allá. Lo que el equipo ya escribió aquí no se toca: solo se llena lo vacío.
      if (enlace.candidatoId && (await completar(empresaId, enlace.candidatoId, datos, c.noContactar, true))) conteo.actualizados++;
      await db.update(contactosExternos).set({ huella, actualizadoEn: new Date() }).where(and(eq(contactosExternos.conexionId, con.id), eq(contactosExternos.externoId, c.externoId)));
      continue;
    }
    if (!datos) {
      conteo.sinDatos++;
      continue;
    }
    const tel = llaveTelefono(datos.telefono);
    const correo = llaveCorreo(datos.email);
    let candidatoId = (tel && porTelefono.get(tel)) || (correo && porCorreo.get(correo)) || null;
    if (candidatoId) {
      await completar(empresaId, candidatoId, datos, c.noContactar);
      conteo.yaEstaban++;
    } else {
      if (cupo <= 0) return { tope: mensajeDeCierre(prueba.motivoCierre ? prueba : { ...prueba, motivoCierre: "leads" }) };
      if (c.origen && !canales.has(c.origen)) canales.set(c.origen, await canalPorNombre(empresaId, c.origen));
      const canalId = c.origen ? (canales.get(c.origen) ?? null) : null;
      const creadoEn = c.creadoEn ?? new Date();
      const [nuevo] = await db
        .insert(candidatos)
        .values({
          empresaId,
          propietarioId: dueno?.id ?? null,
          creadoPorId: dueno?.id ?? null,
          estado: "contactado",
          nombre: datos.nombre,
          apellidos: datos.apellidos,
          compania: [datos.nombre, datos.apellidos].filter((x) => x && x !== "(sin apellido)").join(" ") || "Persona natural",
          telefono: datos.telefono,
          email: datos.email,
          ciudad: datos.ciudad,
          interes: datos.interes,
          descripcion: [`Traído de ${nombreCrm}.`, c.nota].filter(Boolean).join("\n"),
          origen: "otro",
          canalId,
          canalMotivo: canalId ? `Así estaba en ${nombreCrm}: «${c.origen}».` : null,
          migradoDe: con.proveedor,
          noContactar: c.noContactar,
          origenExterno: `${con.proveedor}:${c.externoId}`,
          creadoEn,
        })
        .onConflictDoNothing()
        .returning({ id: candidatos.id });
      if (nuevo) {
        candidatoId = nuevo.id;
        cupo--;
        conteo.nuevos++;
        recordarLead(porTelefono, porCorreo, { id: nuevo.id, telefono: datos.telefono, email: datos.email });
      } else {
        // Se desconectó y se volvió a conectar: el lead sigue aquí con su id de allá.
        const [previo] = await db.select({ id: candidatos.id }).from(candidatos).where(and(deLaEmpresa, eq(candidatos.origenExterno, `${con.proveedor}:${c.externoId}`)));
        candidatoId = previo?.id ?? null;
        conteo.yaEstaban++;
      }
    }
    await db.insert(contactosExternos).values({ conexionId: con.id, externoId: c.externoId, empresaId, candidatoId, huella }).onConflictDoNothing();
    // Si esa persona llena mañana un formulario, es este mismo lead y no uno repetido.
    const digitos = normalizarTelefono(datos.telefono ?? "")?.digitos;
    if (digitos && candidatoId) await db.insert(leadsMachea).values({ empresaId, telefonoDigitos: digitos, candidatoId }).onConflictDoNothing();
  }
  return { tope: null };
}

function recordarLead(porTelefono: Map<string, string>, porCorreo: Map<string, string>, l: { id: string; telefono: string | null; email: string | null }) {
  const tel = llaveTelefono(l.telefono);
  if (tel && !porTelefono.has(tel)) porTelefono.set(tel, l.id);
  const correo = llaveCorreo(l.email);
  if (correo && !porCorreo.has(correo)) porCorreo.set(correo, l.id);
}

/** Llena solo lo que el lead tenía vacío. «No contactar» se enciende si allá está, y nunca se apaga desde aquí. */
async function completar(empresaId: string, candidatoId: string, d: ReturnType<typeof limpiarContacto>, noContactar: boolean, comprobar = false): Promise<boolean> {
  if (!d && !noContactar) return false;
  const db = await bd();
  const de = and(eq(candidatos.id, candidatoId), eq(candidatos.empresaId, empresaId));
  const [l] = await db.select({ nombre: candidatos.nombre, telefono: candidatos.telefono, email: candidatos.email, ciudad: candidatos.ciudad, interes: candidatos.interes, noContactar: candidatos.noContactar }).from(candidatos).where(de);
  if (!l) return false;
  // Si reconectaron con OTRA cuenta del mismo CRM, el mismo número de contacto puede ser otra persona: no se mezclan.
  if (comprobar && !(d && ((d.nombre && d.nombre === l.nombre) || (d.telefono && d.telefono === l.telefono) || (d.email && d.email === l.email)))) return false;
  const cambios: Partial<typeof candidatos.$inferInsert> = {};
  for (const k of ["telefono", "email", "ciudad", "interes"] as const) if (!l[k] && d?.[k]) cambios[k] = d[k];
  if (noContactar && !l.noContactar) cambios.noContactar = true;
  if (!Object.keys(cambios).length) return false;
  await db.update(candidatos).set({ ...cambios, actualizadoEn: new Date() }).where(de);
  return true;
}

/** Lo que corre el cron: las conexiones a las que ya les toca, de la más atrasada a la más nueva, sin pasarse del tiempo. */
export async function sincronizarPendientes(presupuestoMs = 25_000): Promise<{ conexiones: number; nuevos: number }> {
  const db = await bd();
  const fin = Date.now() + presupuestoMs;
  const tocan = await db
    .select({ id: conexionesExternas.id, empresaId: conexionesExternas.empresaId })
    .from(conexionesExternas)
    .where(and(eq(conexionesExternas.estado, "activa"), isNotNull(conexionesExternas.proximaEn), lt(conexionesExternas.proximaEn, new Date())))
    .orderBy(asc(conexionesExternas.proximaEn))
    .limit(20);
  let conexiones = 0;
  let nuevos = 0;
  for (const c of tocan) {
    const queda = fin - Date.now();
    if (queda < 3_000) break;
    const r = await sincronizar(c.empresaId, c.id, Math.min(queda, 10_000));
    conexiones++;
    nuevos += r.conteo.nuevos;
  }
  return { conexiones, nuevos };
}
