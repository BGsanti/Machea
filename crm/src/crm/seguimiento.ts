import { sePuedeLlamar } from "./conexiones/habiles";
import { aHoraLocal, desdeHoraLocal, fechaLocal, sumarDias } from "./fechas";
import type { Campo } from "./tipos";

/**
 * El seguimiento de un lead: qué sigue con él y cuándo. Aquí están las palabras y las reglas, sin base de datos; quien consulta
 * y guarda es src/crm/servidor/seguimiento-datos.ts. «Lo que sigue» es su próxima cita o su tarea abierta más cercana: si no
 * tiene ninguna, nadie se va a acordar de él, y eso es lo que hay que ver de un vistazo.
 */

export interface PasoLead {
  cita: { id: string; inicio: string; asunto: string; minutos: number } | null;
  tarea: { id: string; asunto: string; vence: string | null } | null;
}

export type Tono = "atrasado" | "hoy" | "cita" | "despues" | "nada";

export interface PasoEnPalabras {
  tono: Tono;
  /** Qué hay que hacer: «Cita», «Volver a llamar». */
  que: string;
  /** Cuándo: «Hoy, 3:00 p. m.», «Mañana», «Atrasado 2 días». */
  cuando: string;
}

/** Los estados en que ya no hay nada que seguir. */
const CERRADOS = ["no_calificado"];

const diasEntre = (a: string, b: string) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 864e5);
const parte = (fecha: string, o: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("es-CO", { ...o, timeZone: "UTC" }).format(new Date(`${fecha}T12:00:00Z`)).replace(/[\u00a0\u202f]/g, " ").replace(/\.$/, "");

/** Un día como se dice hablando: «Hoy», «Mañana», «Vie 2 ene». */
export function diaEnPalabras(fecha: string, hoy: string): string {
  const d = diasEntre(hoy, fecha);
  if (d === 0) return "Hoy";
  if (d === 1) return "Mañana";
  if (d === -1) return "Ayer";
  const semana = parte(fecha, { weekday: "short" });
  return `${semana[0]!.toUpperCase()}${semana.slice(1)} ${parte(fecha, { day: "numeric" })} ${parte(fecha, { month: "short" })}`;
}

/** «15:30» → «3:30 p. m.». */
export function horaCorta(hhmm: string): string {
  const h = Number(hhmm.slice(0, 2));
  return `${h % 12 || 12}:${hhmm.slice(3, 5)} ${h < 12 ? "a. m." : "p. m."}`;
}

/** Lo que sigue con un lead, en palabras. Gana lo más urgente: una tarea atrasada va antes que la cita de la otra semana. */
export function pasoEnPalabras(paso: PasoLead | undefined, estado: string, ahora: Date): PasoEnPalabras | null {
  const hoy = fechaLocal(ahora);
  const t = paso?.tarea;
  const c = paso?.cita;
  if (t?.vence && t.vence < hoy) {
    const d = diasEntre(t.vence, hoy);
    return { tono: "atrasado", que: t.asunto, cuando: `Atrasado ${d} ${d === 1 ? "día" : "días"}` };
  }
  const local = c ? aHoraLocal(new Date(c.inicio)) : null;
  if (c && local && (!t?.vence || local.slice(0, 10) <= t.vence)) {
    const dia = local.slice(0, 10);
    return { tono: dia <= hoy ? "hoy" : "cita", que: "Cita", cuando: `${diaEnPalabras(dia, hoy)}, ${horaCorta(local.slice(11))}` };
  }
  if (t) return { tono: t.vence === hoy ? "hoy" : "despues", que: t.asunto, cuando: t.vence ? diaEnPalabras(t.vence, hoy) : "Sin fecha" };
  return CERRADOS.includes(estado) ? null : { tono: "nada", que: "Sin próximo paso", cuando: "" };
}

/** Para cuándo se deja el siguiente paso, con un clic. */
export const PLAZOS_PASO = [
  { dias: 0, etiqueta: "Hoy" },
  { dias: 1, etiqueta: "Mañana" },
  { dias: 3, etiqueta: "En 3 días" },
  { dias: 7, etiqueta: "En una semana" },
] as const;

// ---------------------------------------------------------------------------
// Filtros de leads que no son una columna de la tabla
// ---------------------------------------------------------------------------

/** El valor de un filtro que significa «no tiene»: sin asesor, sin canal. */
export const NINGUNO = "ninguno";

export const FILTROS_DE_SEGUIMIENTO: Campo[] = [
  {
    nombre: "siguiente",
    etiqueta: "Próximo paso",
    tipo: "lista",
    opciones: [
      { valor: "hoy", etiqueta: "Para hoy o atrasado" },
      { valor: "atrasado", etiqueta: "Atrasado" },
      { valor: "cita", etiqueta: "Con cita" },
      { valor: "despues", etiqueta: "Programado para después" },
      { valor: "nada", etiqueta: "Sin próximo paso" },
    ],
  },
  {
    nombre: "llego",
    etiqueta: "Llegó",
    tipo: "lista",
    opciones: [
      { valor: "hoy", etiqueta: "Hoy" },
      { valor: "7", etiqueta: "Últimos 7 días" },
      { valor: "30", etiqueta: "Últimos 30 días" },
      { valor: "antes", etiqueta: "Hace más de 30 días" },
    ],
  },
];

/** Los filtros que van a la vista en la lista de leads, en este orden. */
export const FILTROS_RAPIDOS = [
  { campo: "siguiente", etiqueta: "Próximo paso" },
  { campo: "estado", etiqueta: "Estado" },
  { campo: "valoracion", etiqueta: "Temperatura" },
  { campo: "canalId", etiqueta: "Canal" },
  { campo: "propietarioId", etiqueta: "Asesor" },
  { campo: "llego", etiqueta: "Llegó" },
] as const;

// ---------------------------------------------------------------------------
// Citas
// ---------------------------------------------------------------------------

export const DURACIONES = [15, 25, 30, 45, 60, 90] as const;

/** Qué clase de cita es. Se escribe sola en el asunto: «Demo con Ana Ruiz». */
export const tiposDeCita = (deEmpresas: boolean) => (deEmpresas ? ["Demo", "Llamada", "Reunión"] : ["Visita", "Llamada", "Videollamada"]);
/** Una demo de Machea dura 25 minutos; una visita, una hora. */
export const duracionDe = (tipo: string) => (tipo === "Demo" ? 25 : tipo === "Llamada" ? 15 : tipo === "Videollamada" ? 30 : 60);

/** Las horas que se ofrecen: de 8 a. m. a 6 p. m., cada media hora. */
export const HORAS: readonly string[] = Array.from({ length: 21 }, (_, i) => `${String(8 + Math.floor(i / 2)).padStart(2, "0")}:${i % 2 ? "30" : "00"}`);

export interface Ocupado {
  /** «AAAA-MM-DDTHH:mm», en la zona del negocio. */
  inicio: string;
  fin: string;
}

/** ¿Una cita que empieza a esa hora se cruzaría con otra? Las fechas locales con este formato se comparan como texto. */
export function seCruza(ocupadas: readonly Ocupado[], inicio: string, minutos: number): boolean {
  const desde = desdeHoraLocal(inicio);
  if (!desde) return false;
  const fin = aHoraLocal(new Date(desde.getTime() + minutos * 60_000));
  return ocupadas.some((o) => o.inicio < fin && o.fin > inicio);
}

/** Los próximos días para elegir con un clic, sin domingos. */
export function diasCercanos(hoy: string, cuantos = 6): string[] {
  const dias: string[] = [];
  for (let d = hoy; dias.length < cuantos; d = sumarDias(d, 1)) if (sePuedeLlamar(d)) dias.push(d);
  return dias;
}

/** El nombre completo en las dos columnas de la base. Con una sola palabra va en «apellidos», que es la obligatoria. */
export function partirNombre(completo: string): { nombre: string | null; apellidos: string } {
  const p = completo.trim().split(/\s+/).filter(Boolean);
  if (p.length < 2) return { nombre: null, apellidos: p[0] ?? "" };
  // «Ana María Ruiz Gómez»: dos nombres y dos apellidos. Con tres palabras lo normal es un nombre y dos apellidos.
  const corte = p.length >= 4 ? 2 : 1;
  return { nombre: p.slice(0, corte).join(" "), apellidos: p.slice(corte).join(" ") };
}

export interface CitaParaCompartir {
  asunto: string;
  inicio: string;
  fin: string;
  lugar?: string | null;
}

/** El enlace que abre Google Calendar con la cita ya escrita. No se envía nada hasta que la persona lo abre y la guarda. */
export function enlaceGoogleCalendar(c: CitaParaCompartir): string {
  const f = (iso: string) => new Date(iso).toISOString().replace(/[-:]|\.\d{3}/g, "");
  const p = new URLSearchParams({ action: "TEMPLATE", text: c.asunto, dates: `${f(c.inicio)}/${f(c.fin)}` });
  if (c.lugar) p.set("location", c.lugar);
  return `https://calendar.google.com/calendar/render?${p}`;
}

/** El mensaje para confirmarle la cita por WhatsApp. La persona lo revisa y lo envía. */
export function mensajeDeConfirmacion(nombre: string, tipo: string, inicio: string, lugar?: string | null): string {
  const local = aHoraLocal(new Date(inicio));
  const dia = new Intl.DateTimeFormat("es-CO", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${local.slice(0, 10)}T12:00:00Z`));
  const articulo = ["Demo", "Visita", "Llamada", "Reunión", "Videollamada", "Cita"].includes(tipo) ? `la ${tipo.toLowerCase()}` : "la cita";
  return `Hola ${nombre.split(" ")[0]}, te confirmo ${articulo} para el ${dia} a las ${horaCorta(local.slice(11))}${lugar ? `, en ${lugar}.` : ""} ¿Te queda bien?`;
}
