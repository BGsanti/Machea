/**
 * El «estado de alta» de una empresa: lo que falta para que su agente de voz y su WhatsApp estén funcionando.
 * Cada empresa tiene su propio número, su propio WhatsApp y sus propios agentes; varios pasos los hace Machea y dos
 * necesitan a la persona dueña (verificar su número, conectar su WhatsApp con su cuenta de Meta).
 *
 * Vive dentro de `configuracion.onboarding.alta` (JSON), así no hace falta una migración. Todo aquí es puro (sin base de
 * datos ni React) para poder probarlo.
 */

export const PASOS = ["agentes", "numero", "whatsapp", "plantillas"] as const;
export type PasoAlta = (typeof PASOS)[number];

/**
 * pendiente: lo hace Machea y todavía no termina. cliente: le toca a la empresa. revision: la empresa ya hizo su parte y
 * Machea lo está comprobando. listo: funcionando. error: algo falló y Machea lo está resolviendo.
 */
export const ESTADOS = ["pendiente", "cliente", "revision", "listo", "error"] as const;
export type EstadoPaso = (typeof ESTADOS)[number];

export interface RegistroPaso {
  estado: EstadoPaso;
  /** Cuándo cambió por última vez (ISO). */
  en: string;
  /** Un dato corto para mostrar (por ejemplo, por qué falló). */
  nota?: string;
  /** Lo que la empresa escribió en ese paso (su número de teléfono). */
  valor?: string;
}

export type Alta = Partial<Record<PasoAlta, RegistroPaso>>;

export interface DefinicionPaso {
  titulo: string;
  /** Quién hace el paso. */
  quien: "machea" | "cliente";
  /** Qué es, en una frase. */
  texto: string;
  /** Qué debe hacer la empresa cuando le toca. */
  queHacer?: string;
  icono: string;
}

export const DEFINICION: Record<PasoAlta, DefinicionPaso> = {
  agentes: {
    titulo: "Tus agentes de voz y de WhatsApp",
    quien: "machea",
    texto: "Creamos tu agente de voz y tu agente de texto con el nombre y el tono de tu empresa.",
    icono: "Bot",
  },
  numero: {
    titulo: "Tu número de llamadas",
    quien: "cliente",
    texto: "Las llamadas a tus leads salen con el número de tu empresa, no con uno desconocido.",
    queHacer: "Escribe el celular o la línea de tu empresa. Te llamaremos para verificarlo: contesta y teclea el código que te digan.",
    icono: "PhoneCall",
  },
  whatsapp: {
    titulo: "Tu WhatsApp",
    quien: "cliente",
    texto: "Tu agente escribe a los leads desde el WhatsApp de tu empresa.",
    queHacer:
      "Lo conectamos contigo en una llamada de unos 15 minutos. Ten a la mano tu cuenta de Facebook con acceso al negocio en Meta y el celular de ese WhatsApp. Cuando termine, márcalo aquí.",
    icono: "MessageCircle",
  },
  plantillas: {
    titulo: "Mensajes de WhatsApp aprobados",
    quien: "machea",
    texto: "Meta aprueba cada mensaje con el que tu agente puede escribir primero. Toma de unas horas a unos días.",
    icono: "FileText",
  },
};

export function esPaso(x: unknown): x is PasoAlta {
  return typeof x === "string" && (PASOS as readonly string[]).includes(x);
}

export function esEstado(x: unknown): x is EstadoPaso {
  return typeof x === "string" && (ESTADOS as readonly string[]).includes(x);
}

/** Lo que se guarda al terminar la bienvenida: los pasos de la empresa parten de aquí. */
export function altaInicial(ahora: Date, agentes: "pedidos" | "fallaron"): Alta {
  const en = ahora.toISOString();
  return {
    agentes: agentes === "pedidos" ? { estado: "pendiente", en } : { estado: "error", en, nota: "No se pudieron pedir." },
    numero: { estado: "cliente", en },
    whatsapp: { estado: "cliente", en },
    plantillas: { estado: "pendiente", en },
  };
}

/** Lee el estado de alta guardado, descartando lo que no tenga forma válida. */
export function leerAlta(onboarding: unknown): Alta {
  const crudo = onboarding && typeof onboarding === "object" ? (onboarding as Record<string, unknown>).alta : null;
  if (!crudo || typeof crudo !== "object") return {};
  const alta: Alta = {};
  for (const paso of PASOS) {
    const r = (crudo as Record<string, unknown>)[paso];
    if (!r || typeof r !== "object") continue;
    const { estado, en, nota, valor } = r as Record<string, unknown>;
    if (!esEstado(estado) || typeof en !== "string") continue;
    alta[paso] = { estado, en, ...(typeof nota === "string" ? { nota } : {}), ...(typeof valor === "string" ? { valor } : {}) };
  }
  return alta;
}

export interface ResumenAlta {
  total: number;
  listos: number;
  porcentaje: number;
  completa: boolean;
  /** El paso que sigue para la empresa: el primero que le toca a ella; si no hay, el primero sin terminar. */
  siguiente: PasoAlta | null;
}

export function resumenAlta(alta: Alta): ResumenAlta {
  const total = PASOS.length;
  const listos = PASOS.filter((p) => alta[p]?.estado === "listo").length;
  const deLaEmpresa = PASOS.find((p) => alta[p]?.estado === "cliente");
  const sinTerminar = PASOS.find((p) => alta[p] && alta[p]!.estado !== "listo");
  return {
    total,
    listos,
    porcentaje: Math.round((listos / total) * 100),
    completa: Object.keys(alta).length > 0 && listos === total,
    siguiente: deLaEmpresa ?? sinTerminar ?? null,
  };
}

/** Cambia un paso (lo usa Machea). No toca los otros. */
export function conPaso(alta: Alta, paso: PasoAlta, estado: EstadoPaso, ahora: Date, nota?: string): Alta {
  const antes = alta[paso];
  const nuevo: RegistroPaso = { estado, en: ahora.toISOString() };
  if (nota) nuevo.nota = nota.slice(0, 200);
  if (antes?.valor) nuevo.valor = antes.valor;
  return { ...alta, [paso]: nuevo };
}

/**
 * La empresa avisa que hizo su parte. Solo vale en los pasos que le tocan a ella y mientras le toquen (o hayan fallado):
 * así no puede «marcar como listo» un paso de Machea ni deshacer uno ya terminado. Pasa a «revision», nunca a «listo».
 */
export function conParteDeLaEmpresa(alta: Alta, paso: PasoAlta, ahora: Date, valor?: string): Alta | null {
  if (DEFINICION[paso].quien !== "cliente") return null;
  const actual = alta[paso]?.estado;
  if (actual !== "cliente" && actual !== "error") return null;
  const nuevo: RegistroPaso = { estado: "revision", en: ahora.toISOString() };
  if (valor) nuevo.valor = valor;
  return { ...alta, [paso]: nuevo };
}

/** Cuánto se espera antes de volver a pedir los agentes: Dapta tarda unos minutos en mostrar uno recién creado. */
export const ESPERA_REINTENTO_MS = 10 * 60_000;

/** Vuelve a pedir los agentes cuando fallaron. null si no han fallado o si todavía es muy pronto para repetir. */
export function conReintentoDeAgentes(alta: Alta, ahora: Date): Alta | null {
  const r = alta.agentes;
  if (r?.estado !== "error" || !puedeReintentar(r, ahora)) return null;
  return conPaso(alta, "agentes", "pendiente", ahora);
}

export function puedeReintentar(r: RegistroPaso, ahora: Date): boolean {
  return !(ahora.getTime() - Date.parse(r.en) < ESPERA_REINTENTO_MS);
}

/**
 * Un número de Colombia: celular (10 dígitos que empiezan por 3) o fijo (10 dígitos que empiezan por 60). Acepta
 * espacios, guiones, paréntesis y el +57 delante. Devuelve +57 y los 10 dígitos, o null si no sirve.
 */
export function normalizarNumeroCo(texto: string): string | null {
  let d = texto.replace(/[\s\-().]/g, "");
  if (d.startsWith("+")) d = d.slice(1);
  if (d.startsWith("57") && d.length === 12) d = d.slice(2);
  if (!/^\d{10}$/.test(d)) return null;
  if (!(d.startsWith("3") || d.startsWith("60"))) return null;
  return `+57${d}`;
}

/** El número como lo lee una persona: +57 300 123 4567. */
export function formatoNumeroCo(e164: string): string {
  const m = /^\+57(\d{3})(\d{3})(\d{4})$/.exec(e164);
  return m ? `+57 ${m[1]} ${m[2]} ${m[3]}` : e164;
}
