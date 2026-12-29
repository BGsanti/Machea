import { and, asc, desc, eq, gt, isNotNull, lte, ne, sql } from "drizzle-orm";
import { bd } from "@/db/cliente";
import { candidatos, metaConexiones, metaEnvios, prospectos, toquesLead } from "@/db/esquema";
import type { Entrada } from "../canales/datos";
import { enviarEventos, eventoParaMeta, type Fetch, type FuenteAccion, type ResultadoMeta } from "./capi";
import { conexionParaEnviar } from "./conexion";
import type { Atribucion, NombreEvento } from "./tipos";

/**
 * Cuándo y cómo el CRM le avisa a Meta lo que pasó con un lead. NUNCA rompe lo que la persona estaba haciendo: cualquier
 * falla (sin conexión, sin internet, Meta caído, tabla sin migrar) queda en la bitácora o se ignora, y el lead se guarda igual.
 *
 *   Lead            → el lead entró (con el mismo event_id del píxel del navegador, para que Meta no lo cuente dos veces)
 *   LeadCalificado  → pasó a «Calificado»
 *   LeadCaliente    → su valoración es «Caliente» (la que pone la llamada de Manuela)
 *   Schedule        → se agendó una visita o cita
 *   Purchase        → se cerró la venta (con su valor)
 *
 * Si Meta no recibe un aviso, se reintenta solo (reintentarPendientes, desde el cron de la bandeja) hasta 7 días después, que
 * es lo máximo que Meta acepta, siempre con la hora en que pasó de verdad.
 */

// Empresas sin conexión: se recuerda 30 s para no consultar la base en cada cambio de cada lead.
const SIN_CONEXION = new Map<string, number>();
const RECORDAR_MS = 30_000;
export const olvidarSinConexion = (empresaId?: string) => (empresaId ? SIN_CONEXION.delete(empresaId) : SIN_CONEXION.clear());

export interface OpcionesEvento {
  valor?: number | null;
  /** La venta (oportunidad) de un Purchase: cada venta se cuenta una vez. */
  ventaId?: string | null;
  /** La IP de la persona, solo en el momento en que llena el formulario: ayuda a Meta a reconocerla y no se guarda. */
  ip?: string | null;
  /** Cuándo llegó esta vez, si es un Lead de alguien que ya estaba en el CRM. */
  momento?: Date | null;
  /** Para reintentos y pruebas. */
  http?: Fetch;
  ahora?: Date;
}

const eventIdDe = (nombre: NombreEvento, candidatoId: string, atribucion?: Atribucion | null, ventaId?: string | null) => {
  if (nombre === "Lead" && atribucion?.event_id) return atribucion.event_id;
  return `${nombre.toLowerCase()}-${nombre === "Purchase" && ventaId ? ventaId : candidatoId}`;
};

type Lead = typeof candidatos.$inferSelect;
const SIETE_DIAS_MS = 7 * 24 * 3_600_000;
const MINUTO = 60_000;
/** Cuánto esperar después de cada intento fallido. */
const ESPERAS = [5, 30, 120, 360, 720].map((m) => m * MINUTO);
/** Errores que no se arreglan esperando: token vencido, píxel equivocado o sin permiso. Se reactivan al guardar la conexión. */
const DE_CONEXION = new Set([10, 100, 190, 200, 803]);

function proximoIntento(r: ResultadoMeta, intentos: number, momento: Date, ahora: Date): Date | null {
  if (r.ok || (r.codigo !== undefined && DE_CONEXION.has(r.codigo))) return null;
  const cuando = new Date(ahora.getTime() + ESPERAS[Math.min(intentos, ESPERAS.length) - 1]!);
  return cuando.getTime() - momento.getTime() < SIETE_DIAS_MS ? cuando : null;
}

function armar(c: Lead, nombre: NombreEvento, eventId: string, momento: Date, o: { valor?: number | null; ip?: string | null; ahora?: Date }) {
  const a = (c.atribucion ?? null) as Atribucion | null;
  // «website» exige la página y el navegador de la persona; sin los dos, Meta rechaza el evento.
  const accion: FuenteAccion = nombre === "Lead" && a?.pagina && a.agente ? "website" : "system_generated";
  // Un lead de un formulario instantáneo: con su lead_id, Meta sabe en qué quedó y optimiza hacia los que avanzan.
  const leadId = a?.lead_id && /^\d{15,17}$/.test(a.lead_id) ? a.lead_id : null;
  return eventoParaMeta(
    {
      nombre,
      eventId,
      momento,
      accion,
      url: a?.pagina ?? null,
      valor: o.valor ?? null,
      ...(leadId ? { propiedades: { event_source: "crm", lead_event_source: "Machea" } } : {}),
      usuario: {
        telefono: c.telefono,
        correo: c.email,
        nombre: c.nombre,
        apellidos: c.apellidos,
        ciudad: c.ciudad,
        idExterno: c.id,
        fbp: a?.fbp,
        fbc: a?.fbc,
        agente: a?.agente,
        ip: accion === "website" ? o.ip : null,
        leadId,
      },
    },
    o.ahora,
  );
}

/** Llegadas en las que fue la persona quien llenó un formulario: con ellas sí dio permiso. */
const LLENO_FORMULARIO = new Set<string>(["formulario", "match", "sitio", "webhook", "facebook"] satisfies Entrada[]);

/**
 * La persona no autorizó que sus datos vayan a Meta:
 *  - no aceptó el aviso de cookies y píxel (vale su respuesta más reciente);
 *  - se le buscó en frío (la lista de Camila o Prospección) y no ha llenado ningún formulario;
 *  - llegó solo por avisos de portales (canales/portal.ts) o se trajo de otro CRM (conexiones/).
 */
async function sinPermisoDeMeta(empresaId: string, c: Lead): Promise<boolean> {
  const db = await bd();
  const toques = await db.select({ entrada: toquesLead.entrada, atribucion: toquesLead.atribucion }).from(toquesLead).where(and(eq(toquesLead.empresaId, empresaId), eq(toquesLead.candidatoId, c.id))).orderBy(desc(toquesLead.creadoEn));
  const respuesta = toques.find((t) => t.atribucion?.acepta_pixel)?.atribucion?.acepta_pixel ?? (c.atribucion as Atribucion | null)?.acepta_pixel;
  // En la demo de machea.co el único permiso es el «sí» del aviso.
  if (respuesta === "no" || (c.origen === "demo_web" && respuesta !== "si")) return true;
  if (toques.some((t) => LLENO_FORMULARIO.has(t.entrada))) return false;
  const [prospectado] = await db.select({ id: prospectos.id }).from(prospectos).where(and(eq(prospectos.empresaId, empresaId), eq(prospectos.candidatoId, c.id))).limit(1);
  if (c.origen === "camila" || prospectado) return true;
  if (!c.migradoDe && !toques.some((t) => t.entrada === "portal")) return false;
  return toques.every((t) => t.entrada === "portal");
}

async function anotarEnConexion(empresaId: string, r: ResultadoMeta): Promise<void> {
  const db = await bd();
  await db
    .update(metaConexiones)
    .set(r.ok ? { ultimoEnvioEn: new Date(), ultimoError: null } : { ultimoError: r.error ?? "Error" })
    .where(eq(metaConexiones.empresaId, empresaId));
}

export async function enviarEventoDeLead(empresaId: string, candidatoId: string, nombre: NombreEvento, o: OpcionesEvento = {}): Promise<void> {
  try {
    const recordado = SIN_CONEXION.get(empresaId);
    if (recordado && recordado > Date.now()) return;
    const conexion = await conexionParaEnviar(empresaId);
    if (!conexion) {
      SIN_CONEXION.set(empresaId, Date.now() + RECORDAR_MS);
      return;
    }
    const db = await bd();
    const [c] = await db.select().from(candidatos).where(and(eq(candidatos.id, candidatoId), eq(candidatos.empresaId, empresaId))).limit(1);
    if (!c || (await sinPermisoDeMeta(empresaId, c))) return;

    const eventId = eventIdDe(nombre, candidatoId, c.atribucion as Atribucion | null, o.ventaId);
    // Cada evento sale una sola vez por lead (las compras, una vez por venta): si ya salió bien o está en la cola de
    // reintentos, no se repite.
    const [previo] = await db
      .select({ id: metaEnvios.id })
      .from(metaEnvios)
      .where(and(eq(metaEnvios.candidatoId, candidatoId), eq(metaEnvios.evento, nombre), nombre === "Purchase" ? eq(metaEnvios.eventId, eventId) : undefined, sql`(${metaEnvios.estado} = 'ok' or ${metaEnvios.proximoIntentoEn} is not null)`))
      .limit(1);
    if (previo) return;

    const ahora = o.ahora ?? new Date();
    // El lead se cuenta desde que llegó; lo demás, desde ahora.
    const momento = nombre === "Lead" ? (o.momento ?? c.creadoEn) : ahora;
    const r = await enviarEventos({ pixelId: conexion.pixelId, token: conexion.token, eventos: [armar(c, nombre, eventId, momento, o)], http: o.http });
    await db.insert(metaEnvios).values({
      empresaId,
      candidatoId,
      evento: nombre,
      eventId,
      estado: r.ok ? "ok" : "error",
      detalle: r.ok ? (r.trazaId ?? null) : (r.error ?? "Error"),
      momento,
      valor: o.valor ?? null,
      proximoIntentoEn: proximoIntento(r, 1, momento, ahora),
    });
    await anotarEnConexion(empresaId, r);
  } catch (e) {
    // Una falla aquí (base sin migrar, red) no puede afectar al lead ni a quien lo está guardando.
    console.error("[meta] no se pudo enviar el evento", nombre, e instanceof Error ? e.message : e);
  }
}

/** Vuelve a mandar lo que Meta no recibió y ya le toca. Lo llama el cron de la bandeja cada pocos minutos. */
export async function reintentarPendientes(o: { http?: Fetch; ahora?: Date; limite?: number; topeMs?: number } = {}): Promise<{ enviados: number; fallidos: number }> {
  const db = await bd();
  const ahora = o.ahora ?? new Date();
  const fin = Date.now() + (o.topeMs ?? 20_000);
  const cuenta = { enviados: 0, fallidos: 0 };
  const debidos = await db
    .select({ id: metaEnvios.id })
    .from(metaEnvios)
    .where(and(isNotNull(metaEnvios.proximoIntentoEn), lte(metaEnvios.proximoIntentoEn, ahora)))
    .orderBy(asc(metaEnvios.proximoIntentoEn))
    .limit(o.limite ?? 40);
  for (const { id } of debidos) {
    if (Date.now() > fin) break;
    // Se toma la fila corriendo su próximo intento: dos crones a la vez no mandan lo mismo dos veces.
    const [f] = await db
      .update(metaEnvios)
      .set({ proximoIntentoEn: new Date(ahora.getTime() + 10 * MINUTO), intentos: sql`${metaEnvios.intentos} + 1` })
      .where(and(eq(metaEnvios.id, id), lte(metaEnvios.proximoIntentoEn, ahora)))
      .returning();
    if (!f) continue;
    const momento = f.momento ?? f.creadoEn;
    const dejar = (detalle: string | null) => db.update(metaEnvios).set({ proximoIntentoEn: null, ...(detalle ? { detalle } : {}) }).where(eq(metaEnvios.id, id));
    const conexion = await conexionParaEnviar(f.empresaId);
    const [c] = f.candidatoId ? await db.select().from(candidatos).where(and(eq(candidatos.id, f.candidatoId), eq(candidatos.empresaId, f.empresaId))).limit(1) : [];
    if (!conexion || !c) {
      await dejar(null);
      continue;
    }
    if (ahora.getTime() - momento.getTime() >= SIETE_DIAS_MS) {
      await dejar("Pasaron 7 días: Meta ya no lo acepta.");
      continue;
    }
    const valor = f.valor == null ? null : Number(f.valor);
    const r = await enviarEventos({ pixelId: conexion.pixelId, token: conexion.token, eventos: [armar(c, f.evento as NombreEvento, f.eventId, momento, { valor, ahora })], http: o.http });
    await db
      .update(metaEnvios)
      .set({ estado: r.ok ? "ok" : "error", detalle: r.ok ? (r.trazaId ?? null) : (r.error ?? "Error"), proximoIntentoEn: proximoIntento(r, f.intentos, momento, ahora) })
      .where(eq(metaEnvios.id, id));
    await anotarEnConexion(f.empresaId, r);
    if (r.ok) cuenta.enviados++;
    else cuenta.fallidos++;
  }
  return cuenta;
}

/** Al guardar un píxel o un token nuevo: lo que falló en los últimos 7 días vuelve a la cola. */
export async function reactivarFallidos(empresaId: string): Promise<void> {
  const db = await bd();
  const hace7 = new Date(Date.now() - SIETE_DIAS_MS);
  await db
    .update(metaEnvios)
    .set({ proximoIntentoEn: new Date() })
    .where(and(eq(metaEnvios.empresaId, empresaId), eq(metaEnvios.estado, "error"), isNotNull(metaEnvios.candidatoId), gt(sql`coalesce(${metaEnvios.momento}, ${metaEnvios.creadoEn})`, hace7)));
}

/** El lead del que salió un contacto: así una cita agendada después de convertirlo también le cuenta a su anuncio. */
export async function leadDelContacto(empresaId: string, contactoId: string): Promise<string | null> {
  const db = await bd();
  const [c] = await db
    .select({ id: candidatos.id })
    .from(candidatos)
    .where(and(eq(candidatos.empresaId, empresaId), eq(candidatos.contactoConvertidoId, contactoId)))
    .orderBy(desc(candidatos.creadoEn))
    .limit(1);
  return c?.id ?? null;
}

/** Guarda de dónde vino el lead (utm, fbclid, cookies del píxel) para unirlo luego con su anuncio. */
export async function guardarAtribucion(empresaId: string, candidatoId: string, atribucion: Atribucion): Promise<void> {
  if (Object.keys(atribucion).length === 0) return;
  try {
    const db = await bd();
    await db.update(candidatos).set({ atribucion: atribucion as Record<string, string> }).where(and(eq(candidatos.id, candidatoId), eq(candidatos.empresaId, empresaId)));
  } catch (e) {
    console.error("[meta] no se pudo guardar la atribución", e instanceof Error ? e.message : e);
  }
}
