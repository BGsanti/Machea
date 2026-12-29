// Fechas como las diría una persona. Reciben la hora ya en la zona del negocio (AAAA-MM-DDTHH:MM).
const DIA = new Intl.DateTimeFormat("es-CO", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
const HORA = new Intl.DateTimeFormat("es-CO", { hour: "numeric", minute: "2-digit", timeZone: "UTC" });

export const diaEnPalabras = (fecha: string) => DIA.format(new Date(`${fecha.slice(0, 10)}T00:00Z`));
export const horaEnPalabras = (local: string) => HORA.format(new Date(`${local}Z`)).replace(/\s/g, "\u00a0");
export const cuando = (local: string) => `${diaEnPalabras(local)}, ${horaEnPalabras(local)}`;
export function espera(minutos: number): string {
  const m = Math.max(0, Math.round(minutos));
  if (m < 60) return `${m} min`;
  if (m < 48 * 60) return `${Math.floor(m / 60)} h`;
  return `${Math.floor(m / 1440)} días`;
}
