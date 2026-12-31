import { and, asc, count, desc, eq, isNotNull, isNull, sql } from "drizzle-orm";
import { bd } from "@/db/cliente";
import { canales, candidatos, clicsCanal, configuracion, toquesLead } from "@/db/esquema";
import { fechaLocal } from "../fechas";
import type { Atribucion } from "../meta/tipos";
import { clasificar, claveDeOrigen, hostDe, type Clasificacion } from "./clasificar";
import { CANALES_CONOCIDOS, canalConocido, esCodigoCanal } from "./tipos";

/**
 * Los canales de cada empresa y las llegadas de cada lead. La decisión de «de dónde vino» es de clasificar.ts; aquí se busca
 * el canal de la empresa, se guarda la llegada (toques_lead) y se le pone al lead su primer canal conocido.
 */
export type Canal = typeof canales.$inferSelect;

/** Por dónde entró al CRM (no confundir con el canal, que es de dónde vino la persona). */
export const ENTRADAS = {
  formulario: "Formulario de Machea",
  match: "Formulario de match",
  sitio: "Formulario de su sitio",
  webhook: "Webhook",
  portal: "Aviso de un portal",
  facebook: "Formulario de Facebook",
  demo: "Demo pedida en la web",
  machea: "Machea",
} as const;
export type Entrada = keyof typeof ENTRADAS;

/** Los que aparecen de entrada: los demás se crean solos cuando llega el primer lead por ellos. */
const BASE = ["meta_ads", "google_ads", "metrocuadrado", "fincaraiz", "ciencuadras", "facebook_instagram", "google", "whatsapp", "llamada", "correo", "referidos", "sala_ventas"];

export async function asegurarCanalesBase(empresaId: string): Promise<void> {
  const db = await bd();
  const nuevos = await db
    .insert(canales)
    .values(CANALES_CONOCIDOS.filter((c) => BASE.includes(c.clave)).map((c) => ({ empresaId, nombre: c.nombre, tipo: c.tipo, clave: c.clave })))
    .onConflictDoNothing()
    .returning({ id: canales.id });
  // La primera vez de la empresa: a los leads de antes se les pone el canal que ya se podía saber.
  if (nuevos.length) await ubicarLeadsDeAntes(empresaId);
}

/** Leads anteriores a Canales: por lo que trajo su visita o por el origen que alguien les puso. Lo dudoso queda sin canal. */
async function ubicarLeadsDeAntes(empresaId: string): Promise<void> {
  const db = await bd();
  const pendientes = and(eq(candidatos.empresaId, empresaId), isNull(candidatos.canalId));
  const conVisita = await db.select({ id: candidatos.id, atribucion: candidatos.atribucion, creadoEn: candidatos.creadoEn }).from(candidatos).where(and(pendientes, isNotNull(candidatos.atribucion))).orderBy(desc(candidatos.creadoEn)).limit(1000);
  for (const l of conVisita) await registrarToque(empresaId, l.id, { entrada: "sitio", atribucion: l.atribucion as Atribucion, cuando: l.creadoEn });
  const origenes = await db.selectDistinct({ origen: candidatos.origen }).from(candidatos).where(pendientes);
  for (const { origen } of origenes) {
    const sabido = origen ? claveDeOrigen(origen) : null;
    const canalId = sabido ? await asegurarCanal(empresaId, sabido.clave) : null;
    if (sabido && canalId) await db.update(candidatos).set({ canalId, canalMotivo: sabido.motivo }).where(and(pendientes, eq(candidatos.origen, origen!)));
  }
}

/** El canal del catálogo en esta empresa; si es la primera vez que llega alguien por ahí, se crea. */
export async function asegurarCanal(empresaId: string, clave: string): Promise<string | null> {
  const conocido = canalConocido(clave);
  if (!conocido) return null;
  const db = await bd();
  const buscar = () => db.select({ id: canales.id }).from(canales).where(and(eq(canales.empresaId, empresaId), eq(canales.clave, clave))).limit(1);
  const [ya] = await buscar();
  if (ya) return ya.id;
  await db.insert(canales).values({ empresaId, nombre: conocido.nombre, tipo: conocido.tipo, clave }).onConflictDoNothing();
  return (await buscar())[0]?.id ?? null;
}

/** Una empresa con más canales que estos los está creando por error (una columna equivocada al importar). */
export const MAX_CANALES = 100;

/** El canal que alguien escribió («Fincaraíz», «fb», «Valla calle 80»): uno del catálogo o uno propio, creado si hace falta. */
export async function canalPorNombre(empresaId: string, texto: string): Promise<string | null> {
  const t = texto.trim().slice(0, 80);
  const llano = (v: string) => v.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  if (!t) return null;
  const conocido = CANALES_CONOCIDOS.find((c) => llano(c.nombre) === llano(t) || c.fuentes?.some((f) => llano(f) === llano(t)));
  if (conocido) return asegurarCanal(empresaId, conocido.clave);
  const todos = await listarCanales(empresaId);
  const igual = todos.find((c) => llano(c.nombre) === llano(t));
  if (igual) return igual.id;
  if (todos.length >= MAX_CANALES) return null;
  const db = await bd();
  const [nuevo] = await db.insert(canales).values({ empresaId, nombre: t }).returning({ id: canales.id });
  return nuevo?.id ?? null;
}

/** Lo que separa a una empresa de otra en el navegador de quien visita (canales/visita.ts): su dirección pública, si tiene. */
export async function claveDeVisita(empresaId: string): Promise<string> {
  const db = await bd();
  const [c] = await db.select({ slug: configuracion.catalogoSlug }).from(configuracion).where(eq(configuracion.empresaId, empresaId));
  return c?.slug ?? empresaId.slice(0, 8);
}

export interface DatosToque {
  entrada: Entrada;
  atribucion?: Atribucion | null;
  /** Ya se sabe el canal (un aviso de Metrocuadrado): no hay nada que clasificar. */
  canal?: { clave: string; motivo: string } | null;
  /** Cuándo llegó, si no es ahora. */
  cuando?: Date;
}

async function resolver(empresaId: string, c: Clasificacion): Promise<{ canalId: string | null; motivo: string }> {
  if (c.codigo) {
    const db = await bd();
    const [propio] = await db.select({ id: canales.id, nombre: canales.nombre }).from(canales).where(and(eq(canales.empresaId, empresaId), eq(canales.codigo, c.codigo))).limit(1);
    if (propio) return { canalId: propio.id, motivo: `Llegó con el enlace de «${propio.nombre}» (código ${c.codigo}).` };
  }
  return { canalId: c.clave ? await asegurarCanal(empresaId, c.clave) : null, motivo: c.motivo };
}

/**
 * Anota una llegada del lead. NUNCA lanza: no saber de dónde vino alguien no puede impedir que su lead se guarde.
 * El canal del lead es el PRIMERO que se conoció; las llegadas siguientes quedan en su historial.
 */
export async function registrarToque(empresaId: string, candidatoId: string, d: DatosToque): Promise<void> {
  try {
    const db = await bd();
    const a = d.atribucion ?? {};
    // Llegar desde una página de Machea, o desde el mismo sitio donde está el formulario, no dice de dónde vino.
    const propios = ["machea.co", "localhost", hostDe(a.pagina)].filter((x): x is string => Boolean(x));
    const c = clasificar(a, propios);
    let r = await resolver(empresaId, c);
    // El código de su propio enlace manda; si no lo hay, manda lo que ya se sabía de la entrada.
    if (d.canal && !(c.codigo && r.canalId)) r = { canalId: await asegurarCanal(empresaId, d.canal.clave), motivo: d.canal.motivo };
    await db.insert(toquesLead).values({
      empresaId,
      candidatoId,
      canalId: r.canalId,
      entrada: d.entrada,
      motivo: r.motivo,
      campana: c.campana,
      conjunto: c.conjunto,
      anuncio: c.anuncio,
      campanaExternaId: c.campanaId,
      conjuntoExternoId: c.conjuntoId,
      anuncioExternoId: c.anuncioId,
      atribucion: Object.keys(a).length ? (a as Record<string, string>) : null,
      ...(d.cuando ? { creadoEn: d.cuando } : {}),
    });
    const deEste = and(eq(candidatos.id, candidatoId), eq(candidatos.empresaId, empresaId));
    if (r.canalId) {
      await db.update(candidatos).set({ canalId: r.canalId, canalMotivo: r.motivo, campana: c.campana, conjunto: c.conjunto, anuncio: c.anuncio }).where(and(deEste, isNull(candidatos.canalId)));
    } else {
      await db.update(candidatos).set({ canalMotivo: r.motivo }).where(and(deEste, isNull(candidatos.canalId), isNull(candidatos.canalMotivo)));
    }
  } catch (e) {
    console.error("[canales] no se pudo guardar de dónde vino el lead:", e instanceof Error ? e.message : e);
  }
}

export interface ToqueVisible {
  id: string;
  canal: string | null;
  tipo: string | null;
  /** Qué canal conocido es (`meta_ads`, `metrocuadrado`), para su icono. */
  clave: string | null;
  entrada: string;
  motivo: string;
  campana: string | null;
  conjunto: string | null;
  anuncio: string | null;
  creadoEn: Date;
}

/** Las llegadas de un lead, de la primera a la última. Quien llama ya comprobó que puede ver el lead. */
export async function toquesDe(empresaId: string, candidatoId: string): Promise<ToqueVisible[]> {
  const db = await bd();
  return db
    .select({ id: toquesLead.id, canal: canales.nombre, tipo: canales.tipo, clave: canales.clave, entrada: toquesLead.entrada, motivo: toquesLead.motivo, campana: toquesLead.campana, conjunto: toquesLead.conjunto, anuncio: toquesLead.anuncio, creadoEn: toquesLead.creadoEn })
    .from(toquesLead)
    .leftJoin(canales, eq(canales.id, toquesLead.canalId))
    .where(and(eq(toquesLead.empresaId, empresaId), eq(toquesLead.candidatoId, candidatoId)))
    .orderBy(asc(toquesLead.creadoEn))
    .limit(50);
}

export async function listarCanales(empresaId: string): Promise<Canal[]> {
  const db = await bd();
  return db.select().from(canales).where(eq(canales.empresaId, empresaId)).orderBy(desc(canales.activo), asc(canales.nombre));
}

/** Cuántos leads han llegado por cada canal, desde siempre. */
export async function leadsPorCanal(empresaId: string): Promise<Map<string, number>> {
  const db = await bd();
  const filas = await db.select({ id: candidatos.canalId, n: count() }).from(candidatos).where(and(eq(candidatos.empresaId, empresaId), isNotNull(candidatos.canalId))).groupBy(candidatos.canalId);
  return new Map(filas.map((f) => [f.id!, f.n]));
}

/** El canal de un enlace corto (/r/<codigo>) y el catálogo público de su empresa. Lo usa una página sin sesión. */
export async function canalPublico(codigo: string): Promise<{ id: string; empresaId: string; codigo: string; whatsapp: string | null; mensaje: string | null; slug: string | null } | null> {
  if (!esCodigoCanal(codigo)) return null;
  const db = await bd();
  const [c] = await db
    .select({ id: canales.id, empresaId: canales.empresaId, codigo: canales.codigo, whatsapp: canales.whatsapp, mensaje: canales.mensaje, slug: configuracion.catalogoSlug })
    .from(canales)
    .leftJoin(configuracion, eq(configuracion.empresaId, canales.empresaId))
    .where(and(eq(canales.codigo, codigo), eq(canales.activo, true)))
    .limit(1);
  return c ?? null;
}

const ROBOT = /bot|crawl|spider|slurp|facebookexternalhit|facebot|whatsapp\/|telegram|preview|headless|curl|wget|python|monitor/i;
/** Las vistas previas de WhatsApp y Facebook y los buscadores abren los enlaces: eso no es un clic. */
export const esRobot = (agente: string | null) => !agente || ROBOT.test(agente);

export async function contarClic(empresaId: string, canalId: string): Promise<void> {
  const db = await bd();
  await db
    .insert(clicsCanal)
    .values({ empresaId, canalId, dia: fechaLocal(), total: 1 })
    .onConflictDoUpdate({ target: [clicsCanal.canalId, clicsCanal.dia], set: { total: sql`${clicsCanal.total} + 1` } });
}
