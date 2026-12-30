import { aTexto, tapar } from "./privacidad";
import { bovedaVacia, type Boveda, type Enlace, type Propuesta, type Vista } from "./tipos";

/**
 * Las charlas con Machi. La abierta vive en la pestaña; las anteriores quedan en este navegador hasta 30 días, sin teléfonos ni
 * correos, y se borran al cerrar sesión. No van a la base de datos.
 */
export type EstadoPropuesta = "pendiente" | "guardando" | "hecha" | "descartada" | "vencida";
export interface PropuestaVista extends Propuesta {
  estado: EstadoPropuesta;
}
export interface Mensaje {
  id: string;
  de: "persona" | "machi";
  texto: string;
  enlaces?: Enlace[];
  propuestas?: PropuestaVista[];
  vista?: Vista;
  fallo?: boolean;
  /** Lo que consultó y cuánto se demoró. */
  pasos?: string[];
  segundos?: number;
  /** Se ve una sola vez: nunca se guarda ni se le cuenta a la IA. */
  copiar?: { etiqueta: string; valor: string };
}
export interface Charla {
  id: string;
  actualizada: number;
  mensajes: Mensaje[];
  boveda: Boveda;
}

export const nuevoId = () => Math.random().toString(36).slice(2);
export const charlaVacia = (): Charla => ({ id: nuevoId(), actualizada: 0, mensajes: [], boveda: bovedaVacia() });

const MAX_CHARLAS = 30;
const MAX_MENSAJES = 40;
const DIAS = 30;
const clave = (uid: string) => `machi:charlas:${uid}`;
const claveActual = (uid: string) => `machi:actual:${uid}`;

export function tituloDeCharla(c: Charla): string {
  const m = c.mensajes.find((x) => x.de === "persona");
  const t = m ? aTexto(m.texto, c.boveda).replace(/\s+/g, " ").trim() : "";
  return t.length > 70 ? `${t.slice(0, 69).trimEnd()}…` : t || "Charla";
}

/** La charla como queda guardada: sin datos de contacto, sin vistas previas y sin nada que todavía se pueda confirmar. */
export function paraGuardar(c: Charla): Charla {
  const b = structuredClone(c.boveda);
  const quitar = (t: string) => tapar(t, b).replace(/\[[TCN]\d{1,3}\]/g, "(dato en su ficha)");
  const mensajes = c.mensajes.slice(-MAX_MENSAJES).map(
    (m): Mensaje => ({
      id: m.id,
      de: m.de,
      texto: quitar(m.texto),
      ...(m.enlaces ? { enlaces: m.enlaces } : {}),
      ...(m.fallo ? { fallo: true } : {}),
      ...(m.propuestas ? { propuestas: m.propuestas.map((p) => ({ id: p.id, herramienta: p.herramienta, args: {}, titulo: p.titulo, icono: p.icono, lineas: [], estado: p.estado === "hecha" || p.estado === "descartada" ? p.estado : "vencida" })) } : {}),
    }),
  );
  return { id: c.id, actualizada: c.actualizada, mensajes, boveda: { ...b, datos: {} } };
}

export const vigentes = (l: Charla[], ahora = Date.now()) =>
  l
    .filter((c) => c.mensajes.length > 0 && ahora - c.actualizada < DIAS * 86_400_000)
    .sort((a, b) => b.actualizada - a.actualizada)
    .slice(0, MAX_CHARLAS);

const leer = <T>(a: () => Storage, k: string): T | null => {
  try {
    return JSON.parse(a().getItem(k) ?? "null") as T | null;
  } catch {
    return null;
  }
};
const escribir = (a: () => Storage, k: string, v: unknown) => {
  try {
    a().setItem(k, JSON.stringify(v));
  } catch {
    // Sin espacio o sin permiso: la charla sigue, solo no queda guardada.
  }
};

export const leerCharlas = (uid: string): Charla[] => {
  const l = leer<Charla[]>(() => localStorage, clave(uid));
  return Array.isArray(l) ? vigentes(l) : [];
};
export function guardarCharla(uid: string, c: Charla): Charla[] {
  const l = vigentes([paraGuardar(c), ...leerCharlas(uid).filter((x) => x.id !== c.id)]);
  escribir(() => localStorage, clave(uid), l);
  return l;
}
export function quitarCharla(uid: string, id: string): Charla[] {
  const l = leerCharlas(uid).filter((x) => x.id !== id);
  escribir(() => localStorage, clave(uid), l);
  return l;
}

export function leerActual(uid: string): { charla: Charla; abierto: boolean } | null {
  const g = leer<{ charla: Charla; abierto: boolean }>(() => sessionStorage, claveActual(uid));
  if (!g?.charla?.mensajes) return null;
  // Lo que se estaba guardando al recargar no se sabe si quedó: se puede volver a confirmar y el servidor no lo hace dos veces.
  for (const m of g.charla.mensajes) for (const p of m.propuestas ?? []) if (p.estado === "guardando") p.estado = "pendiente";
  return g;
}
export const guardarActual = (uid: string, charla: Charla, abierto: boolean) =>
  escribir(() => sessionStorage, claveActual(uid), { charla: { ...charla, mensajes: charla.mensajes.slice(-MAX_MENSAJES).map(({ copiar: _, ...m }) => m) }, abierto });

/** Al cerrar sesión no queda nada de Machi en el navegador. */
export function olvidarCharlas() {
  for (const a of [() => localStorage, () => sessionStorage]) {
    try {
      const s = a();
      for (const k of Object.keys(s)) if (k.startsWith("machi:")) s.removeItem(k);
    } catch {}
  }
}

/** «Hoy», «Ayer», «Esta semana» y «Antes», en ese orden y sin grupos vacíos. */
export function porFecha(l: Charla[], ahora = new Date()): { grupo: string; charlas: Charla[] }[] {
  const hoy = new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate()).getTime();
  const de = (t: number) => (t >= hoy ? "Hoy" : t >= hoy - 86_400_000 ? "Ayer" : t >= hoy - 6 * 86_400_000 ? "Esta semana" : "Antes");
  return ["Hoy", "Ayer", "Esta semana", "Antes"].map((grupo) => ({ grupo, charlas: l.filter((c) => de(c.actualizada) === grupo) })).filter((g) => g.charlas.length);
}

/** Lo que se le cuenta a Machi de los turnos anteriores, con lo que pasó con cada propuesta. */
export const historialDe = (m: Mensaje[]) =>
  m
    .filter((x) => !x.fallo)
    .slice(-10)
    .map((x) => {
      const que = { hecha: "la persona confirmó y ya quedó hecho", descartada: "la persona la descartó", vencida: "no se confirmó", pendiente: "sin confirmar", guardando: "sin confirmar" };
      const notas = (x.propuestas ?? []).map((p) => `(Propuse «${p.titulo}»: ${que[p.estado]}.)`);
      return { de: x.de, texto: [x.texto, ...notas].join("\n").slice(0, 4000) };
    });
