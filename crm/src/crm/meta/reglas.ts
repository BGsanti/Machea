import { and, asc, eq, isNull } from "drizzle-orm";
import { bd } from "@/db/cliente";
import { metaReglas } from "@/db/esquema";
import { estadosCandidato, etapasOportunidad, valoraciones } from "../opciones";
import type { FilaRegistro } from "../tipos";

/**
 * Qué paso del lead manda qué evento a Meta. Hay unas de fábrica (REGLAS_BASE) que la empresa puede apagar o ponerles valor, y las
 * que ella crea. En `meta_reglas` solo se guarda lo que cambió: una empresa que no tocó nada no tiene filas.
 */
export type Disparador = "lead_nuevo" | "lead_estado" | "lead_valoracion" | "cita" | "oportunidad_etapa";
export type ValorTipo = "ninguno" | "fijo" | "importe";

export interface Regla {
  id: string;
  /** De fábrica: no se borra ni se le cambia el nombre, solo se apaga o se le pone valor. */
  clave: string | null;
  evento: string;
  disparador: Disparador;
  condicion: string | null;
  valorTipo: ValorTipo;
  valorFijo: number | null;
  activa: boolean;
}

const de = (clave: string, evento: string, disparador: Disparador, condicion: string | null = null, valorTipo: ValorTipo = "ninguno"): Regla => ({ id: clave, clave, evento, disparador, condicion, valorTipo, valorFijo: null, activa: true });
export const REGLAS_BASE: Regla[] = [
  de("lead", "Lead", "lead_nuevo"),
  de("calificado", "LeadCalificado", "lead_estado", "calificado"),
  de("caliente", "LeadCaliente", "lead_valoracion", "caliente"),
  de("cita", "Schedule", "cita"),
  de("venta", "Purchase", "oportunidad_etapa", "cerrada_ganada", "importe"),
];

const opcion = (o: { valor: string; etiqueta: string }) => ({ valor: o.valor, etiqueta: o.etiqueta });
/** Los pasos que la empresa puede elegir al crear un evento. `lead_nuevo` no está: ese es siempre «Lead». */
export const PASOS: { disparador: Exclude<Disparador, "lead_nuevo">; etiqueta: string; condiciones: { valor: string; etiqueta: string }[] }[] = [
  { disparador: "lead_estado", etiqueta: "El lead cambia de estado", condiciones: estadosCandidato.filter((e) => e.valor !== "nuevo").map(opcion) },
  { disparador: "lead_valoracion", etiqueta: "El lead cambia de valoración", condiciones: valoraciones.map(opcion) },
  { disparador: "cita", etiqueta: "Se agenda una visita o cita", condiciones: [] },
  { disparador: "oportunidad_etapa", etiqueta: "La oportunidad pasa a una etapa", condiciones: etapasOportunidad.map(opcion) },
];

/** Eventos estándar que tienen sentido aquí. Con uno estándar Meta ya sabe optimizar; uno propio sirve igual, pero aprende de cero. */
export const EVENTOS_SUGERIDOS = ["Contact", "CompleteRegistration", "SubmitApplication", "InitiateCheckout", "Schedule", "Purchase"] as const;
/** Los del navegador o los que ya tienen su regla fija. */
const RESERVADOS = new Set(["lead", "pageview", "viewcontent"]);
export const MAX_REGLAS = 20;

export function describirPaso(r: Pick<Regla, "disparador" | "condicion">): string {
  if (r.disparador === "lead_nuevo") return "Llega un lead por un formulario";
  if (r.disparador === "cita") return "Se agenda una visita o cita";
  const nombre = PASOS.find((p) => p.disparador === r.disparador)?.condiciones.find((c) => c.valor === r.condicion)?.etiqueta ?? r.condicion;
  if (r.disparador === "lead_estado") return `El lead pasa a «${nombre}»`;
  if (r.disparador === "lead_valoracion") return `El lead queda «${nombre}»`;
  return `La oportunidad pasa a «${nombre}»`;
}

export interface EntradaRegla {
  evento: string;
  disparador: string;
  condicion: string;
  valorTipo: string;
  valorFijo: string;
}

/** «1.500.000», «$ 1500000» → 1500000. Vacío o algo que no es un valor positivo → null. */
export function leerValor(t: string): number | null {
  const n = Number(t.replace(/[^\d,]/g, "").replace(",", "."));
  return Number.isFinite(n) && n > 0 && n < 1e13 ? n : null;
}

export function validarRegla(e: EntradaRegla): { ok: true; regla: Omit<Regla, "id" | "clave" | "activa"> } | { ok: false; error: string } {
  const evento = e.evento.trim();
  if (!/^[A-Za-z][A-Za-z0-9_]{1,39}$/.test(evento)) return { ok: false, error: "El nombre del evento va sin espacios ni tildes: solo letras, números y _ (por ejemplo VisitaRealizada)." };
  if (RESERVADOS.has(evento.toLowerCase())) return { ok: false, error: `«${evento}» ya lo manda Machea solo. Elige otro nombre.` };
  const paso = PASOS.find((p) => p.disparador === e.disparador);
  if (!paso) return { ok: false, error: "Elige en qué momento se manda." };
  const condicion = paso.condiciones.length ? e.condicion : null;
  if (condicion !== null && !paso.condiciones.some((c) => c.valor === condicion)) return { ok: false, error: "Elige a qué estado o etapa tiene que pasar." };
  const valor = validarValor(e.valorTipo, e.valorFijo, paso.disparador);
  if (!valor.ok) return valor;
  return { ok: true, regla: { evento, disparador: paso.disparador, condicion, valorTipo: valor.valorTipo, valorFijo: valor.valorFijo } };
}

export function validarValor(tipo: string, fijo: string, disparador: Disparador): { ok: true; valorTipo: ValorTipo; valorFijo: number | null } | { ok: false; error: string } {
  if (tipo === "importe") {
    if (disparador !== "oportunidad_etapa") return { ok: false, error: "El valor de la venta solo existe en las oportunidades. Usa un valor fijo." };
    return { ok: true, valorTipo: "importe", valorFijo: null };
  }
  if (tipo !== "fijo") return { ok: true, valorTipo: "ninguno", valorFijo: null };
  const n = leerValor(fijo);
  return n === null ? { ok: false, error: "Escribe cuánto vale para ti, en números." } : { ok: true, valorTipo: "fijo", valorFijo: n };
}

/** Lo guardado encima de lo de fábrica. */
export function combinar(filas: (typeof metaReglas.$inferSelect)[]): Regla[] {
  const guardada = (f: (typeof filas)[number]) => ({ valorTipo: f.valorTipo, valorFijo: f.valorFijo == null ? null : Number(f.valorFijo), activa: f.activa });
  return [
    ...REGLAS_BASE.map((b) => {
      const f = filas.find((x) => x.clave === b.clave);
      return f && b.disparador !== "lead_nuevo" ? { ...b, ...guardada(f) } : b;
    }),
    ...filas.filter((f) => !f.clave).map((f) => ({ id: f.id, clave: null, evento: f.evento, disparador: f.disparador as Disparador, condicion: f.condicion, ...guardada(f) })),
  ];
}

export async function reglasDe(empresaId: string): Promise<Regla[]> {
  const db = await bd();
  return combinar(await db.select().from(metaReglas).where(eq(metaReglas.empresaId, empresaId)).orderBy(asc(metaReglas.creadoEn)));
}

export type Resultado = { ok: true } | { ok: false; error: string };

export async function crearRegla(empresaId: string, e: EntradaRegla): Promise<Resultado> {
  const v = validarRegla(e);
  if (!v.ok) return v;
  const todas = await reglasDe(empresaId);
  if (todas.filter((r) => !r.clave).length >= MAX_REGLAS) return { ok: false, error: `Ya tienes ${MAX_REGLAS} eventos propios. Borra alguno que no uses.` };
  if (todas.some((r) => r.evento === v.regla.evento && r.disparador === v.regla.disparador && r.condicion === v.regla.condicion)) return { ok: false, error: "Ya tienes ese mismo evento para ese momento." };
  const db = await bd();
  await db.insert(metaReglas).values({ empresaId, ...v.regla });
  return { ok: true };
}

/** Prende, apaga o le cambia el valor a una regla. `id` es la clave de una de fábrica o el id de una propia. */
export async function cambiarRegla(empresaId: string, id: string, c: { activa?: boolean; valorTipo?: ValorTipo; valorFijo?: number | null }): Promise<Resultado> {
  const db = await bd();
  const cambio = { ...c, actualizadoEn: new Date() };
  const base = REGLAS_BASE.find((r) => r.clave === id);
  if (base) {
    if (base.disparador === "lead_nuevo") return { ok: false, error: "«Lead» siempre va: es el punto de partida de todo lo demás." };
    await db
      .insert(metaReglas)
      .values({ empresaId, clave: base.clave, evento: base.evento, disparador: base.disparador, condicion: base.condicion, valorTipo: base.valorTipo, ...c })
      .onConflictDoUpdate({ target: [metaReglas.empresaId, metaReglas.clave], set: cambio });
    return { ok: true };
  }
  const r = await db.update(metaReglas).set(cambio).where(propia(empresaId, id)).returning({ id: metaReglas.id });
  return r.length ? { ok: true } : { ok: false, error: "Ese evento ya no existe." };
}

export async function borrarRegla(empresaId: string, id: string): Promise<void> {
  const db = await bd();
  await db.delete(metaReglas).where(propia(empresaId, id));
}
const propia = (empresaId: string, id: string) => and(eq(metaReglas.empresaId, empresaId), eq(metaReglas.id, id), isNull(metaReglas.clave));

// --- De un cambio en el CRM a los pasos que ocurrieron ---------------------------------------------------------------------------

export interface Paso {
  disparador: Disparador;
  condicion: string | null;
  /** Solo en oportunidades: su importe y cuál es (el mismo lead puede comprar dos veces). */
  importe?: number | null;
  referencia?: string;
}

export function pasosDe(objeto: string, nuevo: FilaRegistro, anterior: FilaRegistro | null): Paso[] {
  const cambio = (campo: string) => (typeof nuevo[campo] === "string" && nuevo[campo] !== anterior?.[campo] ? (nuevo[campo] as string) : null);
  const pasos: Paso[] = [];
  if (objeto === "candidatos") {
    const estado = cambio("estado");
    const valoracion = cambio("valoracion");
    // Una demo pedida nace «caliente» por regla de Machea: nadie la valoró todavía, no es una señal.
    if (!anterior && nuevo.origen === "demo_web") return pasos;
    if (estado && estado !== "nuevo") pasos.push({ disparador: "lead_estado", condicion: estado });
    if (valoracion) pasos.push({ disparador: "lead_valoracion", condicion: valoracion });
    // Al convertirse nace su oportunidad, pero solo aquí se sabe que es de este lead.
    const oportunidad = cambio("oportunidadConvertidaId");
    if (oportunidad) pasos.push({ disparador: "oportunidad_etapa", condicion: "calificar", referencia: oportunidad });
  } else if (objeto === "eventos") {
    if (!anterior && typeof nuevo.quienId === "string") pasos.push({ disparador: "cita", condicion: null });
  } else if (objeto === "oportunidades") {
    const etapa = cambio("etapa");
    if (etapa) pasos.push({ disparador: "oportunidad_etapa", condicion: etapa, importe: Number(nuevo.importe) || null, referencia: nuevo.id });
  }
  return pasos;
}

/** Los eventos que tocan en este paso, cada uno con su valor. Una regla apagada no manda nada. */
export function eventosDelPaso(reglas: Regla[], p: Paso): { evento: string; valor: number | null }[] {
  return reglas
    .filter((r) => r.activa && r.disparador === p.disparador && r.condicion === p.condicion)
    .map((r) => ({ evento: r.evento, valor: r.valorTipo === "fijo" ? r.valorFijo : r.valorTipo === "importe" ? (p.importe ?? null) : null }));
}
