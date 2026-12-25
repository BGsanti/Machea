/**
 * Calificar un lead: la decisión más importante del día y la que tiene que ser más fácil. Aquí están las palabras, los
 * motivos y la sugerencia; quien guarda es src/crm/servidor/calificacion-datos.ts y los botones viven en
 * src/crm/ui/calificar/, para que se llame y se vea igual en la lista, el panel, el tablero, la ficha y «Calificar leads».
 */

export type Decision = "si" | "no" | "seguimiento" | "no_contesto";

export const DECISIONES: readonly Decision[] = ["si", "no", "seguimiento", "no_contesto"];

/** El estado en que queda el lead. «No contestó» no lo mueve si ya se había avanzado con él. */
export function estadoTras(decision: Decision, actual: string): string {
  if (decision === "si") return "calificado";
  if (decision === "no") return "no_calificado";
  if (decision === "seguimiento") return "en_seguimiento";
  return actual === "nuevo" ? "contactado" : actual;
}

/** Estados en los que todavía hay que decidir. */
export const POR_DECIDIR: readonly string[] = ["nuevo", "contactado", "en_seguimiento"];

export interface Motivo {
  valor: string;
  etiqueta: string;
  icono: string;
}

/** Por qué no califica. Con un clic queda anotado y después se ve qué canal trae los que no sirven. */
export const MOTIVOS: readonly Motivo[] = [
  { valor: "presupuesto", etiqueta: "No le alcanza", icono: "Wallet" },
  { valor: "no_encaja", etiqueta: "Busca otra cosa", icono: "MapPin" },
  { valor: "solo_preguntaba", etiqueta: "Solo preguntaba", icono: "MessageSquare" },
  { valor: "ya_compro", etiqueta: "Ya compró en otro lado", icono: "House" },
  { valor: "no_responde", etiqueta: "Nunca respondió", icono: "PhoneOff" },
  { valor: "datos_malos", etiqueta: "Datos equivocados", icono: "TriangleAlert" },
];

/** Lo mismo cuando quien vende es Machea: sus leads son empresas. */
export const MOTIVOS_EMPRESA: readonly Motivo[] = [
  { valor: "presupuesto", etiqueta: "No tiene presupuesto", icono: "Wallet" },
  { valor: "no_encaja", etiqueta: "No es nuestro cliente", icono: "Building2" },
  { valor: "solo_preguntaba", etiqueta: "Solo preguntaba", icono: "MessageSquare" },
  { valor: "ya_compro", etiqueta: "Ya usa otra solución", icono: "House" },
  { valor: "no_responde", etiqueta: "Nunca respondió", icono: "PhoneOff" },
  { valor: "datos_malos", etiqueta: "Datos equivocados", icono: "TriangleAlert" },
];

export function etiquetaMotivo(valor: string | null | undefined, empresa = false): string | null {
  return (empresa ? MOTIVOS_EMPRESA : MOTIVOS).find((m) => m.valor === valor)?.etiqueta ?? null;
}

/** Cuándo se retoma un lead que aún no se sabe. */
export const PLAZOS = [
  { dias: 1, etiqueta: "Mañana" },
  { dias: 3, etiqueta: "En 3 días" },
  { dias: 7, etiqueta: "En una semana" },
  { dias: 30, etiqueta: "En un mes" },
] as const;

export const esPlazo = (dias: unknown): dias is number => PLAZOS.some((p) => p.dias === dias);

/** Las filas de «Calificar leads». */
export const COLAS = [
  { id: "todos", etiqueta: "Todos" },
  { id: "calientes", etiqueta: "Calientes" },
  { id: "nuevos", etiqueta: "Nuevos" },
  { id: "seguimiento", etiqueta: "En seguimiento" },
] as const;
export type Cola = (typeof COLAS)[number]["id"];

export const colaDe = (valor: unknown): Cola => COLAS.find((c) => c.id === valor)?.id ?? "todos";

export interface Sugerencia {
  hacia: "si" | "no";
  razones: string[];
}

/** Intentos sin respuesta desde los que se sugiere dejar de insistir. */
const INTENTOS_DE_MAS = 4;

/**
 * Hacia dónde apuntan los datos, con sus razones a la vista. Es solo una pista: la decisión siempre es de una persona (y es
 * la que se le cuenta a Meta). Sin señales claras no se sugiere nada.
 */
export function sugerirDecision(l: { valoracion: string | null; cita: boolean; intentosSinRespuesta?: number }): Sugerencia | null {
  const aFavor = [l.valoracion === "caliente" ? "está caliente" : null, l.cita ? "ya tiene cita" : null].filter((x) => x !== null);
  if (aFavor.length) return { hacia: "si", razones: aFavor };
  const enContra = [
    l.valoracion === "frio" ? "está frío" : null,
    (l.intentosSinRespuesta ?? 0) >= INTENTOS_DE_MAS ? `${l.intentosSinRespuesta} intentos sin respuesta` : null,
  ].filter((x) => x !== null);
  return enContra.length ? { hacia: "no", razones: enContra } : null;
}

export const textoSugerencia = (s: Sugerencia) => `${s.hacia === "si" ? "Parece que sí" : "Parece que no"}: ${s.razones.join(" y ")}`;

/** «hace 5 min», «hace 3 h», «ayer», «hace 4 días», «12 nov». `ahora` llega del servidor para que ambos lados escriban lo mismo. */
export function haceCuanto(fecha: Date | string, ahora: Date | string): string {
  const f = new Date(fecha);
  const min = Math.floor((new Date(ahora).getTime() - f.getTime()) / 60_000);
  if (Number.isNaN(min)) return "";
  if (min < 1) return "ahora";
  if (min < 60) return `hace ${min} min`;
  if (min < 24 * 60) return `hace ${Math.floor(min / 60)} h`;
  const dias = Math.floor(min / (24 * 60));
  if (dias === 1) return "hace 1 día";
  if (dias < 30) return `hace ${dias} días`;
  if (dias < 365) return `hace ${Math.floor(dias / 30)} mes${dias < 60 ? "" : "es"}`;
  return "hace más de un año";
}
