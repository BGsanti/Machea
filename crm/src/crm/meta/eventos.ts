import { and, asc, desc, eq, gt, isNotNull, lte, sql } from "drizzle-orm";
import { bd } from "@/db/cliente";
import { candidatos, configuracion, metaConexiones, metaEnvios, prospectos, toquesLead } from "@/db/esquema";
import type { Entrada } from "../canales/datos";
import type { FilaRegistro } from "../tipos";
import { enviarEventos, eventoParaMeta, type Fetch, type FuenteAccion, type ResultadoMeta } from "./capi";
import { conexionParaEnviar } from "./conexion";
import { eventosDelPaso, pasosDe, reglasDe } from "./reglas";
import type { Atribucion } from "./tipos";

/**
 * Cuándo y cómo el CRM le avisa a Meta lo que pasó con un lead. NUNCA rompe lo que la persona estaba haciendo: cualquier
 * falla (sin conexión, sin internet, Meta caído, tabla sin migrar) queda en la bitácora o se ignora, y el lead se guarda igual.
 *
 * «Lead» sale cuando el lead entra (con el mismo event_id del píxel del navegador, para que Meta no lo cuente dos veces). Lo demás
 * lo deciden las reglas de cada empresa (reglas.ts): qué paso manda qué evento y con qué valor.
 *
 * Si Meta no recibe un aviso, se reintenta solo (reintentarPendientes: el cron de la bandeja y cada vez que alguien abre el CRM)
 * hasta 7 días después, que es lo máximo que Meta acepta, siempre con la hora en que pasó de verdad.
 */

// Empresas sin conexión: se recuerda 30 s para no consultar la base en cada cambio de cada lead.
const SIN_CONEXION = new Map<string, number>();
const RECORDAR_MS = 30_000;
export const olvidarSinConexion = (empresaId?: string) => (empresaId ? SIN_CONEXION.delete(empresaId) : SIN_CONEXION.clear());

export interface OpcionesEvento {
  valor?: number | null;
  /** De qué oportunidad es: el mismo lead puede comprar dos veces, y cada compra cuenta una. */
  referencia?: string;
  /** La IP de la persona, solo en el momento en que llena el formulario: ayuda a Meta a reconocerla y no se guarda. */
  ip?: string | null;
  /** Cuándo llegó esta vez, si es un Lead de alguien que ya estaba en el CRM. */
  momento?: Date | null;
  /** Para reintentos y pruebas. */
  http?: Fetch;
  ahora?: Date;
}

const eventIdDe = (nombre: string, candidatoId: string, atribucion?: Atribucion | null, referencia?: string) =>
  nombre === "Lead" && atribucion?.event_id ? atribucion.event_id : `${nombre.toLowerCase()}-${referencia ?? candidatoId}`;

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

function armar(c: Lead, nombre: string, eventId: string, momento: Date, o: { valor?: number | null; moneda?: string; ip?: string | null; ahora?: Date }) {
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
      moneda: o.moneda,
      ...(leadId ? { propiedades: { event_source: "crm", lead_event_source: "Machea" } } : {}),
      usuario: {
        telefono: c.telefono,
        correo: c.email,
        nombre: c.nombre,
        apellidos: c.apellidos,
        ciudad: c.ciudad,
        idExterno: c.id,
        fbp: a?.fbp,
        // Sin la cookie, Meta acepta armarla con el fbclid del enlace y la hora de la llegada.
        fbc: a?.fbc ?? (a?.fbclid ? `fb.1.${c.creadoEn.getTime()}.${a.fbclid}` : null),
        agente: a?.agente,
        ip: accion === "website" ? o.ip : null,
        leadId,
      },
    },
    o.ahora,
  );
}

/**
 * Llegadas en las que la persona llenó un formulario DE LA EMPRESA. No lo son un aviso de un portal, una lista, ni el formulario
 * general de Machea (origen «proyecto_machea»): ahí la persona no vio el aviso de privacidad de esa empresa.
 */
const CON_FORMULARIO = new Set<string>(["formulario", "match", "sitio", "webhook", "facebook", "demo"] satisfies Entrada[]);
const ORIGEN_CON_FORMULARIO = new Set(["formulario_empresa", "formulario_marca", "demo_web"]);

/**
 * A Meta solo van los datos de quien llenó un formulario y no rechazó el aviso de cookies y píxel (vale su respuesta más reciente; en la
 * demo de machea.co hace falta un «sí»). Los de portales, los traídos de otro CRM y las empresas que se buscaron en frío, nunca. Los que
 * registra el equipo (sala de ventas, WhatsApp), solo si la empresa lo activó.
 */
async function puedeIrAMeta(c: Lead, incluirRegistrados: boolean): Promise<boolean> {
  if (c.noContactar) return false;
  const db = await bd();
  const toques = await db
    .select({ entrada: toquesLead.entrada, atribucion: toquesLead.atribucion })
    .from(toquesLead)
    .where(and(eq(toquesLead.empresaId, c.empresaId), eq(toquesLead.candidatoId, c.id)))
    .orderBy(desc(toquesLead.creadoEn));
  const respuesta = toques.find((t) => t.atribucion?.acepta_pixel)?.atribucion?.acepta_pixel ?? (c.atribucion as Atribucion | null)?.acepta_pixel;
  if (respuesta === "no" || (c.origen === "demo_web" && respuesta !== "si")) return false;
  if (toques.some((t) => CON_FORMULARIO.has(t.entrada))) return true;
  if (c.migradoDe || c.origen === "camila" || c.origen === "proyecto_machea") return false;
  const [prospectado] = await db.select({ id: prospectos.id }).from(prospectos).where(and(eq(prospectos.empresaId, c.empresaId), eq(prospectos.candidatoId, c.id))).limit(1);
  if (prospectado) return false;
  if (ORIGEN_CON_FORMULARIO.has(c.origen ?? "")) return true;
  return incluirRegistrados && !toques.some((t) => t.entrada === "portal");
}

async function monedaDe(empresaId: string): Promise<string> {
  const db = await bd();
  const [c] = await db.select({ moneda: configuracion.moneda }).from(configuracion).where(eq(configuracion.empresaId, empresaId));
  return c?.moneda ?? "COP";
}

/** La conexión encendida de la empresa, o null. Que no haya se recuerda 30 s: esto corre en cada cambio de cada lead. */
async function conexionDe(empresaId: string) {
  if ((SIN_CONEXION.get(empresaId) ?? 0) > Date.now()) return null;
  const conexion = await conexionParaEnviar(empresaId);
  if (!conexion) SIN_CONEXION.set(empresaId, Date.now() + RECORDAR_MS);
  return conexion;
}

async function anotarEnConexion(empresaId: string, r: ResultadoMeta): Promise<void> {
  const db = await bd();
  await db
    .update(metaConexiones)
    .set(r.ok ? { ultimoEnvioEn: new Date(), ultimoError: null } : { ultimoError: r.error ?? "Error" })
    .where(eq(metaConexiones.empresaId, empresaId));
}

export async function enviarEventoDeLead(empresaId: string, candidatoId: string, nombre: string, o: OpcionesEvento = {}): Promise<void> {
  try {
    const conexion = await conexionDe(empresaId);
    if (!conexion) return;
    const db = await bd();
    const [c] = await db.select().from(candidatos).where(and(eq(candidatos.id, candidatoId), eq(candidatos.empresaId, empresaId))).limit(1);
    if (!c || !(await puedeIrAMeta(c, conexion.incluirRegistrados))) return;

    const eventId = eventIdDe(nombre, candidatoId, c.atribucion as Atribucion | null, o.referencia);
    // Cada evento sale una sola vez por lead (o por oportunidad): si ya salió bien o está en la cola de reintentos, no se repite.
    const [previo] = await db
      .select({ id: metaEnvios.id })
      .from(metaEnvios)
      .where(
        and(
          eq(metaEnvios.candidatoId, candidatoId),
          eq(metaEnvios.evento, nombre),
          o.referencia ? eq(metaEnvios.eventId, eventId) : undefined,
          sql`(${metaEnvios.estado} = 'ok' or ${metaEnvios.proximoIntentoEn} is not null)`,
        ),
      )
      .limit(1);
    if (previo) return;

    const ahora = o.ahora ?? new Date();
    // El lead se cuenta desde que llegó; lo demás, desde ahora.
    const momento = nombre === "Lead" ? (o.momento ?? c.creadoEn) : ahora;
    if (ahora.getTime() - momento.getTime() >= SIETE_DIAS_MS) return;
    const moneda = o.valor == null ? undefined : await monedaDe(empresaId);
    const r = await enviarEventos({ pixelId: conexion.pixelId, token: conexion.token, eventos: [armar(c, nombre, eventId, momento, { ...o, moneda })], http: o.http });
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

/** Un registro del CRM se creó o cambió: manda lo que las reglas de la empresa digan. Lo llama repositorio.ts y nunca lanza. */
export async function avisarCambio(objeto: string, empresaId: string, nuevo: FilaRegistro, anterior: FilaRegistro | null): Promise<void> {
  try {
    const pasos = pasosDe(objeto, nuevo, anterior);
    if (!pasos.length || !(await conexionDe(empresaId))) return;
    const lead = await leadDe(objeto, empresaId, nuevo);
    if (!lead) return;
    const reglas = await reglasDe(empresaId);
    for (const p of pasos) for (const e of eventosDelPaso(reglas, p)) await enviarEventoDeLead(empresaId, lead, e.evento, { valor: e.valor, referencia: p.referencia });
  } catch (e) {
    console.error("[meta] aviso omitido", e instanceof Error ? e.message : e);
  }
}

/** El lead al que se le cuenta lo que pasó: el mismo, el de la cita o el que se convirtió en esa oportunidad. */
async function leadDe(objeto: string, empresaId: string, f: FilaRegistro): Promise<string | null> {
  if (objeto === "candidatos") return f.id;
  // Si el lead ya se convirtió, la cita es de su contacto: el agendamiento igual le cuenta al anuncio que lo trajo.
  if (objeto === "eventos") return f.quienObjeto === "candidatos" ? String(f.quienId) : f.quienObjeto === "contactos" ? leadDelContacto(empresaId, String(f.quienId)) : null;
  const db = await bd();
  const [c] = await db.select({ id: candidatos.id }).from(candidatos).where(and(eq(candidatos.empresaId, empresaId), eq(candidatos.oportunidadConvertidaId, f.id))).limit(1);
  return c?.id ?? null;
}

/** Vuelve a mandar lo que Meta no recibió y ya le toca. Con `empresaId`, solo lo de esa empresa. */
export async function reintentarPendientes(o: { empresaId?: string; http?: Fetch; ahora?: Date; limite?: number; topeMs?: number } = {}): Promise<{ enviados: number; fallidos: number }> {
  const db = await bd();
  const ahora = o.ahora ?? new Date();
  const fin = Date.now() + (o.topeMs ?? 20_000);
  const cuenta = { enviados: 0, fallidos: 0 };
  const debidos = await db
    .select({ id: metaEnvios.id })
    .from(metaEnvios)
    .where(and(isNotNull(metaEnvios.proximoIntentoEn), lte(metaEnvios.proximoIntentoEn, ahora), o.empresaId ? eq(metaEnvios.empresaId, o.empresaId) : undefined))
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
    // Pudo pedir que no lo contacten, o la empresa pudo apagar el envío, mientras esperaba en la cola.
    if (!conexion || !c || !(await puedeIrAMeta(c, conexion.incluirRegistrados))) {
      await dejar(null);
      continue;
    }
    if (ahora.getTime() - momento.getTime() >= SIETE_DIAS_MS) {
      await dejar("Pasaron 7 días: Meta ya no lo acepta.");
      continue;
    }
    const valor = f.valor == null ? null : Number(f.valor);
    const r = await enviarEventos({ pixelId: conexion.pixelId, token: conexion.token, eventos: [armar(c, f.evento, f.eventId, momento, { valor, moneda: valor === null ? undefined : await monedaDe(f.empresaId), ahora })], http: o.http });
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
