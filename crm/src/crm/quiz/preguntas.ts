import { z } from "zod";
import type { RespuestaForm } from "../formularios/validar";

/**
 * Las preguntas del formulario de match (el quiz de /experiencia, frontend/public/experiencia/js/data.js) y lo que
 * una empresa puede cambiar de ellas desde CRM › Formularios › Match.
 *
 * El modelo de recomendación necesita seis respuestas (zona, tipo, ingresos, personas, habitaciones y edad): esas no
 * se ocultan, y sus opciones no se quitan ni cambian de valor (`v` viaja al modelo tal cual); solo cambian los textos
 * que ve la persona. `entorno_deseado` es opcional para el modelo: se puede ocultar o recortar. Las preguntas extra
 * se guardan con el lead y no puntúan. Decisión de Santiago (2026-12-01).
 *
 * Copia de los textos de data.js: si allí cambia un `v`, cambia aquí (la prueba de preguntas.test.ts no lo ve).
 */

export interface OpcionMatch {
  v: string;
  label: string;
}

export interface PreguntaMatch {
  id: string;
  titulo: string;
  ayuda: string;
  protegida: boolean;
  /** Vacío en las que no son de opciones (zona va en un mapa, edad en una barra). */
  opciones: OpcionMatch[];
}

const op = (v: string, label = v): OpcionMatch => ({ v, label });

export const PREGUNTAS_MATCH: readonly PreguntaMatch[] = [
  { id: "zona", titulo: "¿Dónde te gustaría vivir?", ayuda: "Busca tu barrio, un lugar cercano, o tócalo en el mapa.", protegida: true, opciones: [] },
  { id: "tipo", titulo: "¿Qué tipo de vivienda buscas?", ayuda: "Esto define a qué proyectos y subsidios puedes acceder.", protegida: true, opciones: [op("VIS"), op("No VIS")] },
  {
    id: "ingresos",
    titulo: "¿Cuánto suman los ingresos de tu hogar?",
    ayuda: "Suma los ingresos mensuales de todas las personas que aportan en tu hogar.",
    protegida: true,
    opciones: [op("≤2 SMMLV", "Hasta 2 SMMLV"), op("2–4 SMMLV", "2 a 4 SMMLV"), op("4–8 SMMLV", "4 a 8 SMMLV"), op("8+ SMMLV", "Más de 8 SMMLV")],
  },
  { id: "personas", titulo: "¿Cuántas personas tienes a cargo?", ayuda: "Cuenta a quienes dependen económicamente de ti.", protegida: true, opciones: ["0", "1", "2", "3", "4+"].map((v) => op(v)) },
  { id: "habitaciones", titulo: "¿Cuántas habitaciones necesitas?", ayuda: "Así ajustamos el tamaño de tu hogar.", protegida: true, opciones: [op("1"), op("2"), op("3+")] },
  {
    id: "entorno_deseado",
    titulo: "¿Buscas algo en particular del entorno?",
    ayuda: "Opcional — elige todas las que apliquen.",
    protegida: false,
    opciones: [
      op("lobby", "Lobby"), op("piscina", "Piscina"), op("zona de lavanderia", "Zona de lavandería"), op("zona bbq", "Zona BBQ"),
      op("zona pet", "Zona pet"), op("zona kid", "Zona kids"), op("locales comerciales", "Locales comerciales"),
      op("zona fitness", "Zona fitness"), op("salon social", "Salón social"), op("spa mascotas", "Spa mascotas"),
      op("zona cool", "Zona cool"), op("zona cine", "Zona cine"), op("coworking", "Coworking"), op("sala vip", "Sala VIP"),
      op("zona cafe", "Zona café"), op("gymnasio", "Gimnasio"), op("parqueadero", "Parqueadero"), op("zona verde", "Zona verde"),
      op("parque", "Parque"), op("sala de juegos", "Sala de juegos"), op("pista de trote", "Pista de trote"),
      op("voleibol playa", "Voleibol playa"), op("cancha e padel", "Cancha de pádel"), op("taller de bicicletas", "Taller de bicicletas"),
      op("sauna", "Sauna"), op("cancha multiple", "Cancha múltiple"),
    ],
  },
  { id: "edad", titulo: "¿Cuántos años tienes?", ayuda: "Algunos proyectos tienen condiciones especiales según tu edad.", protegida: true, opciones: [] },
];

export const PROTEGIDAS: ReadonlySet<string> = new Set(PREGUNTAS_MATCH.filter((p) => p.protegida).map((p) => p.id));
const RECORTABLE = "entorno_deseado";
const MAX_EXTRAS = 5;
const porId = new Map(PREGUNTAS_MATCH.map((p) => [p.id, p]));

// --- Lo que guarda la empresa ---------------------------------------------------------------------------------------
const texto = (max: number) => z.string().trim().max(max);

const esquemaAjuste = z
  .object({
    titulo: texto(120).optional(),
    ayuda: texto(200).optional(),
    etiquetas: z.record(z.string(), texto(60)).optional(),
    quitar: z.array(z.string()).max(40).optional(),
  })
  .strict();

const esquemaExtra = z
  .object({
    id: z.string().regex(/^extra_[a-z0-9_]{1,30}$/, "Id de pregunta extra no válido."),
    titulo: texto(120).min(1, "Toda pregunta extra necesita un texto."),
    ayuda: texto(200).default(""),
    opciones: z.array(texto(60).min(1)).min(2, "Una pregunta extra necesita al menos 2 opciones.").max(8, "Máximo 8 opciones por pregunta."),
  })
  .strict();

const esquemaAjustes = z
  .object({
    ajustes: z.record(z.string(), esquemaAjuste).default({}),
    ocultas: z.array(z.string()).max(10).default([]),
    extras: z.array(esquemaExtra).max(MAX_EXTRAS, `Máximo ${MAX_EXTRAS} preguntas extra.`).default([]),
  })
  .strict();

export type AjustePregunta = z.infer<typeof esquemaAjuste>;
export type PreguntaExtra = z.infer<typeof esquemaExtra>;
export type AjustesMatch = z.infer<typeof esquemaAjustes>;

export const AJUSTES_VACIOS: AjustesMatch = { ajustes: {}, ocultas: [], extras: [] };

/** Quita lo vacío (un título en blanco vuelve al de siempre) y revisa lo que el modelo no deja tocar. */
function revisarAjuste(id: string, a: AjustePregunta): { error: string } | { valor: AjustePregunta } {
  const p = porId.get(id);
  if (!p) return { error: `No existe la pregunta «${id}».` };
  const valores = new Set(p.opciones.map((o) => o.v));
  const etiquetas = Object.fromEntries(Object.entries(a.etiquetas ?? {}).filter(([, l]) => l));
  if (Object.keys(etiquetas).some((v) => !valores.has(v))) return { error: `«${p.titulo}» no tiene esa opción.` };
  const quitar = [...new Set(a.quitar ?? [])];
  if (quitar.length && id !== RECORTABLE) return { error: `A «${p.titulo}» no se le pueden quitar opciones: el match la necesita completa.` };
  if (quitar.some((v) => !valores.has(v))) return { error: `«${p.titulo}» no tiene esa opción.` };
  if (quitar.length >= valores.size) return { error: `«${p.titulo}» necesita al menos una opción.` };
  return {
    valor: {
      ...(a.titulo ? { titulo: a.titulo } : {}),
      ...(a.ayuda !== undefined && a.ayuda !== p.ayuda ? { ayuda: a.ayuda } : {}),
      ...(Object.keys(etiquetas).length ? { etiquetas } : {}),
      ...(quitar.length ? { quitar } : {}),
    },
  };
}

/** Valida lo que manda el editor (o lo que haya en la base) y lo deja limpio. */
export function normalizarAjustes(entrada: unknown): { ok: true; valor: AjustesMatch } | { ok: false; error: string } {
  const r = esquemaAjustes.safeParse(entrada ?? AJUSTES_VACIOS);
  if (!r.success) return { ok: false, error: r.error.issues[0]?.message ?? "Los cambios no son válidos." };
  const ajustes: Record<string, AjustePregunta> = {};
  for (const [id, a] of Object.entries(r.data.ajustes)) {
    const revisado = revisarAjuste(id, a);
    if ("error" in revisado) return { ok: false, error: revisado.error };
    if (Object.keys(revisado.valor).length) ajustes[id] = revisado.valor;
  }
  const ocultas = [...new Set(r.data.ocultas)];
  const protegida = ocultas.find((id) => !porId.has(id) || PROTEGIDAS.has(id));
  if (protegida) return { ok: false, error: `«${porId.get(protegida)?.titulo ?? protegida}» no se puedes ocultar: el match la necesita.` };
  const ids = r.data.extras.map((e) => e.id);
  if (new Set(ids).size !== ids.length) return { ok: false, error: "Hay dos preguntas extra con el mismo id." };
  return { ok: true, valor: { ajustes, ocultas, extras: r.data.extras } };
}

/** Lo guardado en la base, sin confiar en ello: si no es válido, las preguntas de siempre. */
export function ajustesGuardados(valor: unknown): AjustesMatch {
  const r = normalizarAjustes(valor);
  return r.ok ? r.valor : AJUSTES_VACIOS;
}

// --- Lo que recibe el quiz (GDF_CRM.preguntas, leído por data.js) -----------------------------------------------------
export interface PreguntasParaElQuiz {
  ajustes: Record<string, { title?: string; sub?: string; etiquetas?: Record<string, string>; quitar?: string[] }>;
  ocultas: string[];
  extras: { id: string; title: string; sub: string; options: OpcionMatch[] }[];
}

export function paraElQuiz(a: AjustesMatch): PreguntasParaElQuiz {
  return {
    ajustes: Object.fromEntries(
      Object.entries(a.ajustes).map(([id, x]) => [
        id,
        { ...(x.titulo ? { title: x.titulo } : {}), ...(x.ayuda !== undefined ? { sub: x.ayuda } : {}), ...(x.etiquetas ? { etiquetas: x.etiquetas } : {}), ...(x.quitar ? { quitar: x.quitar } : {}) },
      ]),
    ),
    ocultas: a.ocultas,
    extras: a.extras.map((e) => ({ id: e.id, title: e.titulo, sub: e.ayuda, options: e.opciones.map((o) => ({ v: o, label: o })) })),
  };
}

// --- Las respuestas, para la ficha del lead en el CRM ---------------------------------------------------------------
const MAX_VALOR = 300;

function etiquetaDe(p: PreguntaMatch, a: AjustesMatch, v: string): string | null {
  const propia = a.ajustes[p.id]?.etiquetas?.[v];
  if (propia) return propia;
  if (!p.opciones.length) return v;
  return p.opciones.find((o) => o.v === v)?.label ?? null;
}

/**
 * Lo que contestó la persona, como lo muestra la ficha del lead: con los textos que puso la empresa. Solo las preguntas
 * conocidas y las extras de esta empresa, y solo opciones que existen: el navegador puede mandar cualquier cosa.
 */
export function respuestasLegibles(respuestas: Record<string, unknown>, a: AjustesMatch): RespuestaForm[] {
  const salida: RespuestaForm[] = [];
  for (const p of PREGUNTAS_MATCH) {
    const crudo = Object.hasOwn(respuestas, p.id) ? respuestas[p.id] : undefined;
    const lista = (Array.isArray(crudo) ? crudo : [crudo]).filter((x) => typeof x === "string" || typeof x === "number").map(String);
    const etiquetas = lista.map((v) => etiquetaDe(p, a, v.slice(0, 80))).filter((x): x is string => Boolean(x));
    if (etiquetas.length) salida.push({ clave: p.id, etiqueta: a.ajustes[p.id]?.titulo ?? p.titulo, valor: etiquetas.join(", ").slice(0, MAX_VALOR) });
  }
  for (const e of a.extras) {
    const v = Object.hasOwn(respuestas, e.id) ? respuestas[e.id] : undefined;
    if (typeof v === "string" && e.opciones.includes(v)) salida.push({ clave: e.id, etiqueta: e.titulo, valor: v });
  }
  return salida;
}
