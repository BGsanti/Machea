/**
 * Los créditos de Machea: una sola unidad para todo lo que gasta un cliente. Sin base de datos ni React.
 *
 * Un crédito nuestro vale lo mismo que uno de Dapta (1.000 = 1 dólar de COSTO, no de precio): así lo que marca el contador se puede
 * comparar con la factura. Tarifas de Dapta: docs.dapta.ai/my-account/how-credits-work-in-dapta (consultadas el 28-dic-2026).
 *
 * Si una tarifa cambia, se AGREGA otra con su fecha: lo gastado antes no cambia de valor.
 */
export interface Tarifa {
  /** Desde qué día rige, AAAA-MM-DD en la zona del negocio. */
  desde: string;
  /** Por minuto iniciado de una llamada contestada. */
  minuto: number;
  buzon: number;
  sinRespuesta: number;
  /** Un WhatsApp de seguimiento: 1 del flujo de Dapta + unos 12,5 que cobra Meta por la plantilla (estimado). */
  whatsapp: number;
  automatizacion: number;
}

export const TARIFAS: Tarifa[] = [{ desde: "2000-01-01", minuto: 333, buzon: 75, sinRespuesta: 45, whatsapp: 14, automatizacion: 1 }];

export function tarifaDe(dia: string, tarifas: Tarifa[] = TARIFAS): Tarifa {
  return tarifas.reduce((mejor, t) => (t.desde <= dia && t.desde >= mejor.desde ? t : mejor), tarifas[0]!);
}

export const TIPOS = {
  llamada: { etiqueta: "Llamadas contestadas", unidad: "min", icono: "Phone", color: "#f0524b" },
  sin_contacto: { etiqueta: "Buzón y sin respuesta", unidad: "llamadas", icono: "PhoneOff", color: "#f59e0b" },
  whatsapp: { etiqueta: "WhatsApp de seguimiento", unidad: "mensajes", icono: "MessageSquare", color: "#10b981" },
  ia: { etiqueta: "Asistente con IA", unidad: "respuestas", icono: "Sparkles", color: "#8b5cf6" },
  automatizacion: { etiqueta: "Automatizaciones", unidad: "ejecuciones", icono: "Zap", color: "#0ea5e9" },
} as const;
export type Tipo = keyof typeof TIPOS;
export const ORDEN_TIPOS = Object.keys(TIPOS) as Tipo[];

/**
 * Los planes que se venden en la página y sus créditos al mes. Aprobados el 28-dic-2026: el costo típico de la IA es de
 * unos 354 créditos por lead (modelo de precios de octubre), por los leads de cada plan, redondeado hacia arriba.
 * `milAdicionales`: pesos, con IVA, por cada 1.000 créditos por encima del tope (aprobado el 29-dic-2026). Es más de lo que
 * valen dentro del plan. También están en frontend/public/precios.html. No se venden leads sueltos: quien necesita más, sube de plan.
 * Ningún cliente tiene plan ni tope hasta que Machea se lo asigna en Consumo → Clientes.
 */
export const PLANES = {
  prueba: { etiqueta: "Prueba gratis", creditos: 15_000, leads: 30, milAdicionales: null },
  arranque: { etiqueta: "Arranque", creditos: 60_000, leads: 150, milAdicionales: 14_000 },
  crecimiento: { etiqueta: "Crecimiento", creditos: 150_000, leads: 400, milAdicionales: 12_000 },
  escala: { etiqueta: "Escala", creditos: 400_000, leads: 1_000, milAdicionales: 10_500 },
} as const;
export type PlanId = keyof typeof PLANES;
export const esPlan = (v: unknown): v is PlanId => typeof v === "string" && Object.hasOwn(PLANES, v);

export const topeDe = (e: { plan: string | null; creditosMes: number | null }): number | null => e.creditosMes ?? (esPlan(e.plan) ? PLANES[e.plan].creditos : null);

/** Pesos, con IVA, por los créditos adicionales de un plan. Null si el plan no los cobra (prueba) o no hay plan con precio. */
export function valorExcedente(plan: string | null, excedente: number): number | null {
  const precio = esPlan(plan) ? PLANES[plan].milAdicionales : null;
  return precio === null ? null : Math.round((excedente / 1000) * precio);
}

export type Nivel = "sin_tope" | "bien" | "atento" | "agotado";
export interface Saldo {
  usados: number;
  tope: number | null;
  quedan: number | null;
  /** Créditos por encima del tope: lo que se cobra aparte. 0 si no ha llegado o no tiene tope. */
  excedente: number;
  /** Porcentaje usado, sin recortar en 100. */
  pct: number | null;
  nivel: Nivel;
  /** A este ritmo, en cuánto cerraría el mes. Null los tres primeros días: con tan poco no se puede decir. */
  proyeccion: number | null;
}

/**
 * Avisa al 80 % y al 100 %. Decidido el 28-dic-2026: al pasar el tope no se corta nada; lo adicional se cobra aparte (en la
 * prueba gratis no se cobra). `excedente` es lo que va por encima del tope.
 */
export function evaluarSaldo(usados: number, tope: number | null, dia: number, diasDelMes: number): Saldo {
  const pct = tope === null ? null : tope > 0 ? Math.floor((usados / tope) * 100) : 100;
  return {
    usados,
    tope,
    quedan: tope === null ? null : Math.max(0, tope - usados),
    excedente: tope === null ? 0 : Math.max(0, usados - tope),
    pct,
    nivel: pct === null ? "sin_tope" : pct >= 100 ? "agotado" : pct >= 80 ? "atento" : "bien",
    proyeccion: dia > 3 && dia < diasDelMes ? Math.round((usados / dia) * diasDelMes) : null,
  };
}

/** Créditos de una respuesta de IA según lo que costó en dólares. Mínimo 1. */
export const creditosDeCosto = (usd: number): number => Math.max(1, Math.ceil(Number((usd * 1000).toFixed(6))));

export const num = (n: number) => new Intl.NumberFormat("es-CO").format(n);
export const pesos = (n: number) => `$${num(n)}`;
