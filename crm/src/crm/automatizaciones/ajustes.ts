import { diasParaLlamar } from "../conexiones/habiles";
import { fechaLocal, ZONA_HORARIA } from "../fechas";

/** Lo que el CRM hace solo, por empresa. Se guarda en `configuracion.automatizaciones`. */
export interface Automatizaciones {
  /** Tras cerrar una venta, una tarea para pedirle referidos a quien compró. */
  referidos: { activo: boolean; dias: number };
  /** Cada día hábil, pasar leads fríos a tareas de llamada. Exige que alguien declare que autorizaron el contacto. */
  reactivar: { activo: boolean; dias: number; porDia: number; autorizadoPor?: string; autorizadoEn?: string; camila?: boolean; whatsapp?: number };
  /** Cada mañana, a cada persona lo que tiene para hoy. `correo`: además de dentro del CRM. */
  resumen: { activo: boolean; correo: boolean };
  /** El último día en que corrió lo diario: con él no se repite. */
  ultimoDia?: string;
}

export const HORA_DIARIA = 7;
export const DIAS_SIN_CONTACTO = [30, 90, 180, 365] as const;
/** Las veces que Camila intenta llamar antes de dejarlo (backend/api/captacion.py, MAX_INTENTOS). */
export const INTENTOS_CAMILA = 3;
export const MAX_DIAS_REFERIDOS = 90;
export const MAX_POR_DIA = 80;

const objeto = (v: unknown): Record<string, unknown> => (v && typeof v === "object" ? (v as Record<string, unknown>) : {});
const texto = (v: unknown) => (typeof v === "string" && v ? v : undefined);
const entre = (v: unknown, min: number, max: number, defecto: number) => {
  const n = Math.trunc(Number(v));
  return Number.isFinite(n) && n >= min ? Math.min(n, max) : defecto;
};

export function leerAjustes(crudo: unknown): Automatizaciones {
  const todo = objeto(crudo);
  const ref = objeto(todo.referidos);
  const rea = objeto(todo.reactivar);
  const res = objeto(todo.resumen);
  const autorizadoPor = texto(rea.autorizadoPor);
  const autorizadoEn = texto(rea.autorizadoEn);
  const ultimoDia = texto(todo.ultimoDia);
  return {
    referidos: { activo: ref.activo !== false, dias: entre(ref.dias, 1, MAX_DIAS_REFERIDOS, 7) },
    reactivar: {
      activo: rea.activo === true && Boolean(autorizadoPor && autorizadoEn),
      dias: DIAS_SIN_CONTACTO.find((d) => d === Number(rea.dias)) ?? 90,
      porDia: entre(rea.porDia, 1, MAX_POR_DIA, 10),
      ...(autorizadoPor ? { autorizadoPor } : {}),
      ...(autorizadoEn ? { autorizadoEn } : {}),
      // Que Camila los llame sola en vez de dejarlos como tareas. Solo la empresa de Machea (camila-llama.ts).
      ...(rea.camila === true ? { camila: true } : {}),
      // Escribirle por WhatsApp a quien no conteste, desde ese intento de llamada (1 a INTENTOS_CAMILA).
      ...(rea.camila === true && Number(rea.whatsapp) >= 1 ? { whatsapp: Math.min(Math.trunc(Number(rea.whatsapp)), INTENTOS_CAMILA) } : {}),
    },
    resumen: { activo: res.activo !== false, correo: res.correo === true },
    ...(ultimoDia ? { ultimoDia } : {}),
  };
}

/** El día de hoy si ya toca correr lo diario (día hábil desde las 7 a. m. en Colombia), o null. */
export function diaDeCorrer(ahora: Date): string | null {
  const hoy = fechaLocal(ahora);
  const hora = Number(new Intl.DateTimeFormat("en-GB", { timeZone: ZONA_HORARIA, hour: "2-digit", hour12: false }).format(ahora));
  return hora >= HORA_DIARIA && diasParaLlamar(hoy, 1)[0] === hoy ? hoy : null;
}
