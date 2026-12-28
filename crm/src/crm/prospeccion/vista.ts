import type { ProspectoVista } from "./datos";
import { sinTildes } from "./limpieza";
import { ESTADOS, pasoDisponible, pasoInicial, PASOS, type Medios } from "./secuencia";

/** Lo que la pantalla deduce de cada empresa y cómo se filtra la lista. Sin base de datos ni React. */

export const mediosDeVista = (p: ProspectoVista): Medios & { linkedin: boolean } => ({
  correo: p.correos.length > 0 || p.personas.some((x) => x.correo),
  llamada: p.telefonos.length > 0 || p.personas.some((x) => x.telefono),
  linkedin: p.personas.some((x) => x.linkedin),
});
export const abierta = (p: ProspectoVista) => !p.noContactar && ["sin_empezar", "en_secuencia", "respondio"].includes(p.estado);
/** Lo que alguien del equipo tiene para hoy. Lo que está en la cola de Camila lo hace ella. */
export const tocaHoy = (p: ProspectoVista, hoy: string) => abierta(p) && !p.conCamila && p.proximoEn !== null && p.proximoEn <= hoy;

/** Lo que sigue con esta empresa, en palabras. Si aún no se ha repartido, por dónde conviene empezar. */
export function siguientePaso(p: ProspectoVista): { canal: string; titulo: string } | null {
  if (!abierta(p)) return null;
  if (p.estado === "respondio") return { canal: p.canales.find((c) => c !== "visita") ?? "llamada", titulo: "Contestarle" };
  const medios = mediosDeVista(p);
  const i = p.estado === "sin_empezar" && p.proximoEn === null ? (pasoInicial(medios) ?? 0) : pasoDisponible(p.paso, medios);
  return i === null ? null : PASOS[i]!;
}

/** Nadie le ha escrito ni la ha llamado, y tampoco está en la cola de Camila. */
export const porContactar = (p: ProspectoVista) => p.estado === "sin_empezar" && !p.noContactar && !p.conCamila;

export type CanalLanzable = "llamada" | "linkedin" | "correo";
/** ¿Se le puede empezar a hablar por este canal? Camila solo llama al teléfono de la empresa. */
export function sePuedeLanzar(p: ProspectoVista, canal: CanalLanzable, conCamila = canal === "llamada"): boolean {
  if (p.noContactar || p.conCamila || !["sin_empezar", "en_secuencia", "sin_respuesta"].includes(p.estado)) return false;
  return canal === "llamada" && conCamila ? p.telefonos.length > 0 : mediosDeVista(p)[canal];
}

export interface Filtros {
  q: string;
  vista: string;
  estado: string;
  prioridad: string;
  tipo: string;
  ciudad: string;
  datos: string;
  quien: string;
  fuente: string;
  orden: string;
}
export const SIN_FILTROS: Filtros = { q: "", vista: "", estado: "", prioridad: "", tipo: "", ciudad: "", datos: "", quien: "", fuente: "", orden: "" };

/** Las vistas rápidas: a quién hay que hablarle y por dónde. */
export const VISTAS: { id: string; titulo: string; va: (p: ProspectoVista, hoy: string) => boolean }[] = [
  { id: "", titulo: "Todas", va: () => true },
  { id: "por_contactar", titulo: "Por contactar", va: porContactar },
  ...(["linkedin", "correo", "llamada"] as const).map((c) => ({ id: c, titulo: { linkedin: "Sigue LinkedIn", correo: "Sigue correo", llamada: "Sigue llamada" }[c], va: (p: ProspectoVista) => p.estado !== "respondio" && siguientePaso(p)?.canal === c })),
  { id: "camila", titulo: "Con Camila", va: (p) => p.conCamila },
  { id: "hoy", titulo: "Para hoy", va: tocaHoy },
  { id: "respondio", titulo: "Respondieron", va: (p) => p.estado === "respondio" && !p.noContactar },
];

export const DATOS: Record<string, { titulo: string; va: (p: ProspectoVista) => boolean }> = {
  persona_linkedin: { titulo: "LinkedIn de una persona", va: (p) => p.personas.some((x) => x.linkedin) },
  persona_correo: { titulo: "Correo de una persona", va: (p) => p.personas.some((x) => x.correo) },
  correo: { titulo: "Algún correo", va: (p) => mediosDeVista(p).correo },
  celular: { titulo: "Celular de la empresa", va: (p) => p.telefonos.some((t) => t.startsWith("3")) },
  fijo: { titulo: "Solo teléfono fijo", va: (p) => p.telefonos.length > 0 && !p.telefonos.some((t) => t.startsWith("3")) },
  sin_persona: { titulo: "Sin persona identificada", va: (p) => p.personas.length === 0 },
};

export const ORDENES: Record<string, { titulo: string; compara: (a: ProspectoVista, b: ProspectoVista) => number }> = {
  fecha: { titulo: "Próxima fecha", compara: (a, b) => (a.proximoEn ?? "9").localeCompare(b.proximoEn ?? "9") },
  reciente: { titulo: "Último contacto", compara: (a, b) => (b.ultimoContactoEn ?? "").localeCompare(a.ultimoContactoEn ?? "") },
  nombre: { titulo: "Nombre", compara: (a, b) => a.nombre.localeCompare(b.nombre, "es") },
};

/** «Bogotá / Medellín» cuenta en las dos ciudades. */
export const ciudadesDe = (p: Pick<ProspectoVista, "ciudad">) => (p.ciudad ?? "").split(/[/,;]| y /).map((c) => c.trim()).filter(Boolean);
export const fuentesDe = (p: Pick<ProspectoVista, "fuente">) => (p.fuente ?? "").split(" + ").map((c) => c.trim()).filter(Boolean);

/** Las opciones de un filtro con cuántas empresas tiene cada una, de más a menos. */
export function contar(prospectos: ProspectoVista[], de: (p: ProspectoVista) => string[]): { valor: string; n: number }[] {
  const n = new Map<string, number>();
  for (const p of prospectos) for (const v of new Set(de(p))) n.set(v, (n.get(v) ?? 0) + 1);
  return [...n].map(([valor, n]) => ({ valor, n })).sort((a, b) => b.n - a.n || a.valor.localeCompare(b.valor, "es"));
}

export function filtrar(prospectos: ProspectoVista[], f: Filtros, hoy: string): ProspectoVista[] {
  const palabras = sinTildes(f.q.trim()).split(/\s+/).filter(Boolean);
  const vista = VISTAS.find((v) => v.id === f.vista) ?? VISTAS[0]!;
  const lista = prospectos.filter((p) => {
    if (palabras.length) {
      const texto = sinTildes([p.nombre, p.ciudad, p.proyecto, ...p.personas.flatMap((x) => [x.nombre, x.cargo]), ...p.correos, ...p.telefonos].join(" "));
      if (!palabras.every((x) => texto.includes(x))) return false;
    }
    return (
      vista.va(p, hoy) &&
      (!f.estado || (f.estado === "no_contactar" ? p.noContactar : p.estado === f.estado && !p.noContactar)) &&
      (!f.prioridad || p.prioridad === f.prioridad) &&
      (!f.tipo || p.tipo === f.tipo) &&
      (!f.ciudad || ciudadesDe(p).includes(f.ciudad)) &&
      (!f.fuente || fuentesDe(p).includes(f.fuente)) &&
      (!f.datos || (DATOS[f.datos]?.va(p) ?? true)) &&
      (!f.quien || (f.quien === "nadie" ? !p.propietarioId : p.propietarioId === f.quien))
    );
  });
  const orden = ORDENES[f.orden];
  return orden ? lista.sort(orden.compara) : lista;
}

export const OPCIONES_ESTADO = [...Object.entries(ESTADOS), ["no_contactar", "No contactar"]] as [string, string][];
