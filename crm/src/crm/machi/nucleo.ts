import { z } from "zod";
import type { Usuario } from "@/db/contexto";
import { ErrorHerramienta, type Herramienta } from "../mcp/herramientas";
import { sinAcentos } from "../servidor/texto";
import { listaUsuarios } from "../servidor/consultas";
import { personasAsignables } from "../servidor/equipo-consultas";
import { obtener } from "../servidor/repositorio";
import type { FilaRegistro } from "../tipos";
import { Cosa } from "./privacidad";
import type { Enlace, Propuesta, Vista } from "./tipos";

/** Las piezas con las que se arma cada acción de Machi. */

/** De qué trata cada acción. A la IA le van siempre las de «base»; las demás, solo si la pregunta las necesita (seleccion.ts). */
export const GRUPOS = ["leads", "agenda", "equipo", "formularios", "canales", "conexiones", "cuenta", "prospeccion", "agentes", "llamadas", "reportes", "automatizaciones", "proyectos"] as const;
export type Grupo = (typeof GRUPOS)[number];

export type Tarjeta = Partial<Omit<Propuesta, "id" | "herramienta" | "lineas">> & { lineas: Propuesta["lineas"] };

export interface HerramientaMachi extends Herramienta {
  grupo: Grupo | "base";
  icono?: string;
  /** Solo para la empresa de Machea. */
  soloMachea?: boolean;
  /** No se puede deshacer. */
  peligro?: boolean;
  /** Lo que la persona tiene que declarar para confirmar. */
  casilla?: string;
  /** Lo que se dice al terminar, si la acción no trae su propio mensaje. */
  hecho?: string;
  /** La tarjeta para confirmar, con los datos de verdad del CRM. Revisa antes que se pueda hacer. */
  preparar?: (a: never, u: Usuario) => Promise<Tarjeta>;
}

/** Lo que devuelve una acción que cambió algo. */
export interface Hecho {
  mensaje?: string;
  /** Lo que se creó: queda en la charla para poder seguir hablando de eso. */
  nuevo?: Cosa;
  enlace?: Enlace;
  /** Algo que solo se ve ahora, como el enlace de una invitación. */
  copiar?: { etiqueta: string; valor: string };
}

/** Lo que devuelve una consulta que además muestra algo al lado de la charla. */
export class ConVista {
  constructor(
    readonly datos: unknown,
    readonly vista: Vista,
    /** La respuesta ya lista: si no pidieron nada más, no hace falta otra vuelta con la IA para decirlo. */
    readonly dice?: string,
  ) {}
}

export function definir<E extends z.ZodObject>(
  h: Omit<HerramientaMachi, "entrada" | "hacer" | "preparar"> & {
    entrada: E;
    hacer: (a: z.infer<E>, u: Usuario) => Promise<unknown>;
    preparar?: (a: z.infer<E>, u: Usuario) => Promise<Tarjeta>;
  },
): HerramientaMachi {
  return h as unknown as HerramientaMachi;
}

export const corto = (max: number) => z.string().trim().min(1).max(max);
export const lead = z.uuid().describe("El lead.");
export const fecha = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Usa AAAA-MM-DD.");
export const momento = z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, "Usa AAAA-MM-DDTHH:MM, hora de Colombia.");
/** Algo que se puede decir con su ficha o por su nombre. */
export const ref = (que: string, letra: string) => corto(200).describe(`${que}: su ficha (${letra}1) o su nombre.`);
/** Algo que solo se puede decir con su ficha: hay que consultarlo antes. */
export const ficha = (que: string, letra: string, de: string) => z.uuid().describe(`${que}: su ficha, por ejemplo ${letra}1. Sale de ${de}.`);

/** Un error que además le muestra a la IA de dónde escoger. */
export class ErrorConOpciones extends ErrorHerramienta {
  constructor(
    m: string,
    readonly opciones: Cosa[],
  ) {
    super(m);
  }
}

/** La que nombró la persona: por id, por nombre exacto o por parte del nombre si solo hay una. */
export function elegir<T extends { id: string; nombre: string }>(lista: T[], pedida: string, que: string, aCosa: (x: T) => Cosa): T {
  const q = sinAcentos(pedida);
  const una = lista.find((x) => x.id === pedida);
  if (una) return una;
  const exactas = lista.filter((x) => sinAcentos(x.nombre) === q);
  if (exactas.length === 1) return exactas[0]!;
  const palabras = q.split(/\s+/).filter(Boolean);
  const parecidas = exactas.length ? exactas : lista.filter((x) => palabras.every((p) => sinAcentos(x.nombre).includes(p)));
  if (parecidas.length === 1) return parecidas[0]!;
  if (!lista.length) throw new ErrorHerramienta(`No hay ${que} todavía.`);
  throw new ErrorConOpciones(parecidas.length ? "Hay varias que se llaman así. Pregúntale a la persona cuál." : `No encontré ${que} con ese nombre. Estas son las que hay; si no es clara, pregunta.`, (parecidas.length ? parecidas : lista).slice(0, 12).map(aCosa));
}

/** El lead, solo si esta persona lo puede ver. */
export async function leadDe(id: string): Promise<{ id: string; nombre: string; noContactar: boolean; fila: FilaRegistro }> {
  const f = await obtener("candidatos", id);
  if (!f) throw new ErrorHerramienta("No encontré ese lead, o no es tuyo.");
  return { id: f.id, nombre: nombreDe(f), noContactar: f.noContactar === true, fila: f };
}
export const nombreDe = (f: object) => {
  const { nombre, apellidos } = f as { nombre?: unknown; apellidos?: unknown };
  return [nombre, apellidos].filter((x) => x && x !== "(sin apellido)").join(" ") || "Sin nombre";
};

/** Varios nombres en un renglón: los primeros y cuántos más. */
export const varios = (nombres: string[], max = 6) => nombres.slice(0, max).join(", ") + (nombres.length > max ? ` y ${nombres.length - max} más` : "");

/** Alguien del equipo que sigue activo. «yo» es quien pregunta. */
export async function personaDe(pedida: string, u: Usuario, todas = false): Promise<{ id: string; nombre: string; rol: string }> {
  if (/^(yo|a mí|a mi|mí|mi)$/i.test(pedida.trim())) return { id: u.id, nombre: u.nombre, rol: u.rol };
  const gente = todas ? (await listaUsuarios()).map((x) => ({ id: x.id, nombre: x.nombre, rol: x.rol })) : await personasAsignables();
  return elegir(gente, pedida, "a nadie del equipo", (x) => new Cosa("P", x.id, x.nombre));
}

/** El resultado de una acción de las pantallas: si no se pudo, su mensaje. */
export async function exigir<R extends { ok: boolean; mensaje?: string }>(p: Promise<R>): Promise<R> {
  const r = await p;
  if (!r.ok) throw new ErrorHerramienta(r.mensaje ?? "No se pudo hacer.");
  return r;
}

export const lineas = (...x: [string, unknown][]): Propuesta["lineas"] => x.flatMap(([etiqueta, v]) => (v === undefined || v === null || v === "" ? [] : [{ etiqueta, valor: String(v) }]));

export function formData(datos: Record<string, unknown>): FormData {
  const f = new FormData();
  for (const [k, v] of Object.entries(datos)) if (v !== undefined && v !== null) f.set(k, String(v));
  return f;
}
export const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;
export { ErrorHerramienta };
