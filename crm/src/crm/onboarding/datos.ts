/**
 * La bienvenida de cada empresa nueva: qué se le pregunta, qué opciones tiene y cómo se valida lo que contesta.
 * Es lo que después alimenta a su agente (qué CRM usa, qué le duele) sin tener que volver a preguntárselo.
 * Todo aquí es puro (sin base de datos ni React) para poder probarlo.
 */

export interface Sistema {
  id: string;
  etiqueta: string;
  /** Clave en rutas-marca.ts cuando hay ícono oficial; si no, se dibuja la inicial con `color`. */
  marca?: string;
  color: string;
  /** Cómo se conectaría con Machea. Es lo que se le dice al equipo, no una promesa al cliente. */
  conexion: "csv" | "api" | "ninguna";
}

export const SISTEMAS: Sistema[] = [
  { id: "ninguno", etiqueta: "Recién estoy empezando", color: "#ff6259", conexion: "ninguna" },
  { id: "hoja", etiqueta: "Excel o Google Sheets", marca: "googlesheets", color: "#34a853", conexion: "csv" },
  { id: "whatsapp", etiqueta: "WhatsApp o un cuaderno", marca: "whatsapp", color: "#25d366", conexion: "ninguna" },
  { id: "wasi", etiqueta: "Wasi", color: "#f97316", conexion: "csv" },
  { id: "domus", etiqueta: "Domus", color: "#0891b2", conexion: "csv" },
  { id: "simi", etiqueta: "Simi", color: "#4f46e5", conexion: "csv" },
  { id: "hubspot", etiqueta: "HubSpot", marca: "hubspot", color: "#ff7a59", conexion: "api" },
  { id: "zoho", etiqueta: "Zoho CRM", marca: "zoho", color: "#e42527", conexion: "api" },
  { id: "salesforce", etiqueta: "Salesforce", color: "#00a1e0", conexion: "api" },
  { id: "pipedrive", etiqueta: "Pipedrive", color: "#25292c", conexion: "api" },
  { id: "kommo", etiqueta: "Kommo", color: "#0a6cff", conexion: "api" },
  { id: "bitrix24", etiqueta: "Bitrix24", color: "#2fc6f6", conexion: "api" },
  { id: "monday", etiqueta: "Monday", color: "#f6465d", conexion: "api" },
  { id: "dynamics", etiqueta: "Dynamics 365", color: "#0078d4", conexion: "api" },
  { id: "sinco", etiqueta: "SINCO", color: "#1f6feb", conexion: "api" },
  { id: "sperant", etiqueta: "Sperant", color: "#7c3aed", conexion: "api" },
  { id: "evolta", etiqueta: "Evolta", color: "#0ea5a4", conexion: "api" },
  { id: "otro", etiqueta: "Otro sistema", color: "#64748b", conexion: "api" },
];

export interface Dolor {
  id: string;
  etiqueta: string;
  icono: string;
}

export const DOLORES: Dolor[] = [
  { id: "tarde", etiqueta: "Mis leads llegan y nadie los llama a tiempo", icono: "Clock" },
  { id: "pauta", etiqueta: "Pago pauta y no sé qué leads sirven", icono: "Target" },
  { id: "frios", etiqueta: "Mis asesores pierden el día con leads fríos", icono: "Users" },
  { id: "costo", etiqueta: "No sé cuánto me cuesta cada cita o cada venta", icono: "ChartNoAxesCombined" },
];

/** Lo que hace falta saber para conectar su publicidad y su WhatsApp sin una llamada de más. */
export const PAUTA = [
  { id: "si", etiqueta: "Sí, la manejamos nosotros" },
  { id: "agencia", etiqueta: "Sí, con una agencia" },
  { id: "no", etiqueta: "Todavía no" },
] as const;
export const BUSINESS_MANAGER = [
  { id: "si", etiqueta: "Sí" },
  { id: "no", etiqueta: "No" },
  { id: "no_se", etiqueta: "No sé" },
] as const;
export const PORTALES = [
  { id: "fincaraiz", etiqueta: "Finca Raíz" },
  { id: "metrocuadrado", etiqueta: "Metrocuadrado" },
  { id: "ciencuadras", etiqueta: "Ciencuadras" },
  { id: "mercadolibre", etiqueta: "Mercado Libre" },
  { id: "proppit", etiqueta: "Proppit" },
  { id: "otro", etiqueta: "Otro" },
] as const;
export const ASESORES = [
  { id: "1", etiqueta: "Solo yo" },
  { id: "2-5", etiqueta: "2 a 5" },
  { id: "6-15", etiqueta: "6 a 15" },
  { id: "16+", etiqueta: "16 o más" },
] as const;

const elegida = (lista: readonly { id: string }[], v: unknown): string | null => lista.find((x) => x.id === v)?.id ?? null;
const etiquetaDe = (lista: readonly { id: string; etiqueta: string }[], v: string | null) => lista.find((x) => x.id === v)?.etiqueta ?? "sin responder";

/** Si la empresa ya dijo que no tiene (o no sabe si tiene) Business Manager: hay que crearlo antes de conectar su WhatsApp. */
export function faltaBusinessManager(onboarding: unknown): boolean {
  const v = onboarding && typeof onboarding === "object" ? (onboarding as Record<string, unknown>).businessManager : null;
  return v === "no" || v === "no_se";
}

/** Colores sugeridos cuando la empresa no tiene sitio: el primero es el coral de Machea. */
export const COLORES_SUGERIDOS = ["#ff6259", "#2563eb", "#0d9488", "#7c3aed", "#ea580c", "#0f172a"];

export const MAX_DOLORES = 2;
const RE_HEX = /^#[0-9a-fA-F]{6}$/;

export interface RespuestasBienvenida {
  nombre: string;
  sitio?: string;
  /** Dónde vende. Va en el guion de su agente. */
  ciudad?: string;
  primario?: string;
  acento?: string | null;
  sistema: string;
  /** Si eligió «Otro sistema»: cuál. */
  sistemaOtro?: string;
  dolores: string[];
  /** Si invierte en Facebook o Instagram, y si tiene Business Manager. */
  pauta?: string;
  businessManager?: string;
  portales?: string[];
  asesores?: string;
}

export interface BienvenidaValida {
  nombre: string;
  sitio: string | null;
  ciudad: string | null;
  colores: { primario: string; secundario: string; acento: string };
  sistema: string;
  sistemaOtro: string | null;
  dolores: string[];
  pauta: string | null;
  businessManager: string | null;
  portales: string[];
  asesores: string | null;
}

/** Una línea para el equipo de Machea: cómo llega esta empresa a la instalación. */
export function resumenInstalacion(d: BienvenidaValida): string {
  const portales = d.portales.map((p) => etiquetaDe(PORTALES, p)).join(", ") || "ninguno";
  return `Pauta en Meta: ${etiquetaDe(PAUTA, d.pauta)} · Business Manager: ${etiquetaDe(BUSINESS_MANAGER, d.businessManager)} · Portales: ${portales} · Asesores: ${etiquetaDe(ASESORES, d.asesores)}`;
}

const limpiar = (t: unknown, largo: number) =>
  typeof t === "string" ? t.replace(/<[^>]*>/g, " ").replace(/[\u0000-\u001f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, largo) : "";

/** Normaliza el sitio a «https://dominio»; devuelve null si no parece un dominio. */
export function normalizarSitio(t: unknown): string | null {
  const bruto = limpiar(t, 200);
  if (!bruto) return null;
  const conEsquema = /^https?:\/\//i.test(bruto) ? bruto : `https://${bruto}`;
  try {
    const u = new URL(conEsquema);
    if (!u.hostname.includes(".") || /\s/.test(u.hostname)) return null;
    return `${u.protocol}//${u.hostname}`;
  } catch {
    return null;
  }
}

/** Valida lo que llega del navegador. Devuelve los datos limpios o el primer error en español. */
export function validarBienvenida(r: RespuestasBienvenida): { ok: true; datos: BienvenidaValida } | { ok: false; error: string } {
  const nombre = limpiar(r.nombre, 80);
  if (nombre.length < 2) return { ok: false, error: "Escribe el nombre de tu empresa." };
  const primario = RE_HEX.test(r.primario ?? "") ? (r.primario as string).toLowerCase() : "#ff6259";
  const acento = RE_HEX.test(r.acento ?? "") ? (r.acento as string).toLowerCase() : primario;
  if (!SISTEMAS.some((s) => s.id === r.sistema)) return { ok: false, error: "Elige dónde llevas tus leads hoy." };
  const dolores = [...new Set((r.dolores ?? []).filter((d) => DOLORES.some((x) => x.id === d)))].slice(0, MAX_DOLORES);
  const sistemaOtro = r.sistema === "otro" ? limpiar(r.sistemaOtro, 60) || null : null;
  return {
    ok: true,
    datos: {
      nombre,
      sitio: r.sitio ? normalizarSitio(r.sitio) : null,
      ciudad: limpiar(r.ciudad, 40) || null,
      colores: { primario, secundario: acento, acento },
      sistema: r.sistema,
      sistemaOtro,
      dolores,
      pauta: elegida(PAUTA, r.pauta),
      businessManager: elegida(BUSINESS_MANAGER, r.businessManager),
      portales: PORTALES.map((p) => p.id as string).filter((p) => Array.isArray(r.portales) && r.portales.includes(p)),
      asesores: elegida(ASESORES, r.asesores),
    },
  };
}

/** Un color más oscuro o más claro, para degradados con el color de marca. `factor` negativo oscurece. */
export function matiz(hex: string, factor: number): string {
  const n = parseInt(hex.slice(1), 16);
  const canal = (v: number) => Math.max(0, Math.min(255, Math.round(factor < 0 ? v * (1 + factor) : v + (255 - v) * factor)));
  const r = canal((n >> 16) & 255);
  const g = canal((n >> 8) & 255);
  const b = canal(n & 255);
  return `#${[r, g, b].map((c) => c.toString(16).padStart(2, "0")).join("")}`;
}
