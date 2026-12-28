import { sePuedeLlamar } from "../conexiones/habiles";
import { diaSemana, sumarDias } from "../fechas";

/**
 * Las reglas de la prospección, sin base de datos ni pantalla: en qué orden se contacta a una empresa, qué día toca y qué pasa
 * con cada respuesta. LinkedIn → seguimiento → correo → llamada. Si la empresa responde, todo se detiene.
 */

export type Canal = "linkedin" | "correo" | "llamada" | "whatsapp" | "visita";
export type Estado = "sin_empezar" | "en_secuencia" | "respondio" | "demo" | "sin_respuesta" | "no_interesa";
export type Resultado = "enviado" | "no_contesto" | "respondio" | "demo" | "no_interesa" | "no_contactar" | "nota";
export type Prioridad = "A" | "B" | "C";

export const CANALES: Record<Canal, string> = { linkedin: "LinkedIn", correo: "Correo", llamada: "Llamada", whatsapp: "WhatsApp", visita: "Visita" };
export const ESTADOS: Record<Estado, string> = {
  sin_empezar: "Sin empezar",
  en_secuencia: "En secuencia",
  respondio: "Respondió",
  demo: "Demo agendada",
  sin_respuesta: "Sin respuesta",
  no_interesa: "No le interesa",
};
export const RESULTADOS: Record<Resultado, string> = {
  enviado: "Enviado",
  no_contesto: "No contestó",
  respondio: "Respondió",
  demo: "Agendó demo",
  no_interesa: "No le interesa",
  no_contactar: "Pidió que no lo contacten",
  nota: "Nota",
};
export const tieneClave = <T extends object>(o: T, v: unknown): v is keyof T => typeof v === "string" && Object.hasOwn(o, v);

export interface Paso {
  canal: "linkedin" | "correo" | "llamada";
  titulo: string;
  /** Días desde el paso anterior. */
  espera: number;
}

export const PASOS: Paso[] = [
  { canal: "linkedin", titulo: "Primer mensaje", espera: 0 },
  { canal: "linkedin", titulo: "Seguimiento", espera: 3 },
  { canal: "correo", titulo: "Correo", espera: 3 },
  { canal: "llamada", titulo: "Llamada", espera: 3 },
  { canal: "llamada", titulo: "Segunda llamada", espera: 2 },
];

/** Lunes a viernes, sin festivos ni el 31 de diciembre. */
export const esDiaDeContacto = (f: string) => sePuedeLlamar(f) && diaSemana(f) !== 6 && !f.endsWith("-12-31");

/** Ese día, o el primero en que se puede contactar después. */
export function diaHabil(fecha: string): string {
  let f = fecha;
  while (!esDiaDeContacto(f)) f = sumarDias(f, 1);
  return f;
}

/** Con qué se puede contactar a la empresa. LinkedIn siempre: si no hay perfil guardado, se busca. */
export interface Medios {
  correo: boolean;
  llamada: boolean;
}

/** Quién lleva cada canal: el id de una persona del equipo o, en las llamadas, «camila». */
export type Responsables = Partial<Record<Paso["canal"], string>>;
export const CAMILA = "camila";
/** El paso de la primera llamada: ahí entra una empresa a la cola de Camila. */
export const PASO_LLAMADA = PASOS.findIndex((p) => p.canal === "llamada");

/** Por dónde empezar: por LinkedIn si sabemos con quién hablar; si no, por correo; si no, llamando. Null: falta buscarle un contacto. */
export function pasoInicial(m: Medios & { linkedin: boolean }): number | null {
  const canal = m.linkedin ? "linkedin" : m.correo ? "correo" : m.llamada ? "llamada" : null;
  return canal && PASOS.findIndex((p) => p.canal === canal);
}

/** El primer paso posible desde `desde`, o null si ya no queda ninguno. */
export function pasoDisponible(desde: number, medios: Medios): number | null {
  for (let i = Math.max(0, desde); i < PASOS.length; i++) {
    const c = PASOS[i]!.canal;
    if (c === "linkedin" || medios[c]) return i;
  }
  return null;
}

export interface Situacion {
  estado: Estado;
  paso: number;
  proximoEn: string | null;
  noContactar: boolean;
}

/** Cómo queda la empresa después de un contacto. */
export function avanzar(s: Situacion, canal: Canal, resultado: Resultado, medios: Medios, hoy: string): Situacion {
  switch (resultado) {
    case "nota":
      return s;
    case "no_contactar":
      return { ...s, estado: "no_interesa", proximoEn: null, noContactar: true };
    case "no_interesa":
      return { ...s, estado: "no_interesa", proximoEn: null };
    case "demo":
      return { ...s, estado: "demo", proximoEn: null };
    case "respondio":
      // Hay que contestarle: queda para hoy hasta que se agende o se cierre.
      return { ...s, estado: "respondio", proximoEn: diaHabil(hoy) };
  }
  // Ya había respondido: escribirle otra vez no la devuelve a la secuencia, solo mueve cuándo volver a mirar.
  if (s.estado === "respondio" || s.estado === "demo") return { ...s, proximoEn: s.estado === "demo" ? null : diaHabil(sumarDias(hoy, 2)) };
  const actual = pasoDisponible(s.paso, medios);
  // Se contactó por un canal que estaba más adelante: la secuencia salta hasta ahí en vez de pedirlo otra vez.
  const hecho = PASOS.findIndex((p, i) => i >= (actual ?? PASOS.length) && p.canal === canal);
  const siguiente = pasoDisponible((hecho === -1 ? (actual ?? PASOS.length) - 1 : hecho) + 1, medios);
  if (siguiente === null) return { ...s, estado: "sin_respuesta", paso: PASOS.length, proximoEn: null };
  return { ...s, estado: "en_secuencia", paso: siguiente, proximoEn: diaHabil(sumarDias(hoy, PASOS[siguiente]!.espera)) };
}

/** Reparte `n` empresas en días hábiles, `porDia` cada día, empezando en `desde`. */
export function repartirDias(n: number, porDia: number, desde: string): string[] {
  const dias: string[] = [];
  let dia = diaHabil(desde);
  for (let i = 0; i < n; i++) {
    if (i > 0 && i % porDia === 0) dia = diaHabil(sumarDias(dia, 1));
    dias.push(dia);
  }
  return dias;
}

/** WhatsApp nunca en frío: solo si ya respondió o si ya nos vimos. */
export const puedeWhatsapp = (p: { estado: string; visitada: boolean }) => p.estado === "respondio" || p.estado === "demo" || p.visitada;
