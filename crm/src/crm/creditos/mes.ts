import { fechaLocal } from "../fechas";

/** El mes de `?mes=2026-11`, a mediodía del 1 para no caer en otro por la zona. Uno raro o del futuro: el actual. */
export function mesPedido(valor: string | string[] | undefined, ahora: Date = new Date()): Date {
  if (typeof valor !== "string" || !/^20\d{2}-(0[1-9]|1[0-2])$/.test(valor) || valor >= fechaLocal(ahora).slice(0, 7)) return ahora;
  return new Date(`${valor}-01T17:00:00Z`);
}
