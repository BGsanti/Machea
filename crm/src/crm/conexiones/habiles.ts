import { diaSemana, sumarDias } from "../fechas";

/**
 * Los días en que se puede llamar a alguien en Colombia (Ley 2300 de 2023): de lunes a sábado, nunca domingos ni festivos. Las
 * mismas reglas de backend/api/horario.py. Las horas (L–V 7 a. m. a 7 p. m., sábados 8 a. m. a 3 p. m.) las respeta quien llama.
 */
function pascua(ano: number): string {
  const a = ano % 19, b = Math.floor(ano / 100), c = ano % 100;
  const d = Math.floor(b / 4), e = b % 4;
  const g = Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const l = (32 + 2 * e + 2 * Math.floor(c / 4) - h - (c % 4)) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const n = h + l - 7 * m + 114;
  return `${ano}-${String(Math.floor(n / 31)).padStart(2, "0")}-${String((n % 31) + 1).padStart(2, "0")}`;
}

/** Ley Emiliani: el festivo pasa al lunes siguiente (el mismo día si ya es lunes). */
const lunes = (f: string) => sumarDias(f, (8 - diaSemana(f)) % 7);

const porAno = new Map<number, Set<string>>();
export function festivos(ano: number): Set<string> {
  let s = porAno.get(ano);
  if (!s) {
    const p = pascua(ano);
    s = new Set([
      ...["01-01", "05-01", "07-20", "08-07", "12-08", "12-25"].map((d) => `${ano}-${d}`),
      sumarDias(p, -3),
      sumarDias(p, -2),
      ...["01-06", "03-19", "06-29", "08-15", "10-12", "11-01", "11-11"].map((d) => lunes(`${ano}-${d}`)),
      ...[39, 60, 68].map((d) => lunes(sumarDias(p, d))),
    ]);
    porAno.set(ano, s);
  }
  return s;
}

export const sePuedeLlamar = (fecha: string) => diaSemana(fecha) !== 0 && !festivos(Number(fecha.slice(0, 4))).has(fecha);

/** Los próximos `n` días en que se puede llamar, contando desde `desde` (incluido). */
export function diasParaLlamar(desde: string, n: number): string[] {
  const dias: string[] = [];
  for (let f = desde; dias.length < n; f = sumarDias(f, 1)) if (sePuedeLlamar(f)) dias.push(f);
  return dias;
}
