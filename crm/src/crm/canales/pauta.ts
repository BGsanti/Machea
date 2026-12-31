import Papa from "papaparse";

/**
 * La pauta que se trae de Ads Manager en un CSV. Puro: ni base de datos ni red.
 *
 * Solo CSV, a propósito: Excel redondea los ids de Meta (tienen 18 dígitos) y entonces un anuncio ya no cruza con sus leads.
 */

export interface FilaPauta {
  campana: string;
  conjunto: string | null;
  anuncio: string | null;
  campanaId: string | null;
  conjuntoId: string | null;
  anuncioId: string | null;
  desde: string;
  hasta: string;
  gasto: number;
  impresiones: number | null;
  clics: number | null;
  alcance: number | null;
}

export class ErrorPauta extends Error {}

export const LIMITE_FILAS = 5000;
export const LIMITE_BYTES = 2 * 1024 * 1024;

/** Los títulos de columna que usa Ads Manager en español y en inglés, ya sin tildes ni mayúsculas. */
const TITULOS = {
  campana: ["nombre de la campana", "campaign name"],
  conjunto: ["nombre del conjunto de anuncios", "ad set name"],
  anuncio: ["nombre del anuncio", "ad name"],
  campanaId: ["identificador de la campana", "campaign id"],
  conjuntoId: ["identificador del conjunto de anuncios", "ad set id"],
  anuncioId: ["identificador del anuncio", "ad id"],
  gasto: ["importe gastado", "amount spent"],
  impresiones: ["impresiones", "impressions"],
  clics: ["clics en el enlace", "link clicks"],
  alcance: ["alcance", "reach"],
  dia: ["dia", "day"],
  inicio: ["inicio del informe", "reporting starts"],
  fin: ["fin del informe", "reporting ends"],
} as const;
type Columna = keyof typeof TITULOS;

const normalizar = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
/** «Importe gastado (COP)» y «Importe gastado» son la misma columna. */
const sinParentesis = (t: string) => normalizar(t).replace(/\s*\(.*\)$/, "");

/** «38200», «38200.5», «38.200» o «1.234,56». null si no es un número. */
function numero(v: string | undefined): number | null {
  let t = (v ?? "").replace(/[^\d.,-]/g, "");
  if (!t) return null;
  const punto = t.lastIndexOf(".");
  const coma = t.lastIndexOf(",");
  if (punto >= 0 && coma >= 0) t = punto > coma ? t.replace(/,/g, "") : t.replace(/\./g, "").replace(",", ".");
  // Un solo separador seguido de grupos de tres cifras son miles.
  else if (/^-?\d{1,3}([.,]\d{3})+$/.test(t)) t = t.replace(/[.,]/g, "");
  else t = t.replace(",", ".");
  const n = Number(t);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

/** «2026-12-01» (como lo exporta Meta) o «01/12/2026» (si pasó por una hoja de cálculo en español). */
function dia(v: string | undefined): string | null {
  const t = (v ?? "").trim();
  const latina = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(t);
  const iso = latina ? `${latina[3]}-${latina[2]!.padStart(2, "0")}-${latina[1]!.padStart(2, "0")}` : t;
  return /^\d{4}-\d{2}-\d{2}$/.test(iso) && !Number.isNaN(Date.parse(iso)) && new Date(`${iso}T00:00:00Z`).toISOString().startsWith(iso) ? iso : null;
}

/** Un id de Meta son solo cifras. Lo que Excel dejó como «1,2E+17» no cruza con nada: es mejor no tenerlo. */
const idDeMeta = (v: string | undefined) => (/^\d{5,30}$/.test((v ?? "").trim()) ? v!.trim() : null);
const texto = (v: string | undefined) => (v ?? "").trim().slice(0, 200) || null;
const sumar = (a: number | null, b: number | null) => (a === null && b === null ? null : (a ?? 0) + (b ?? 0));

export function leerPauta(csv: string, moneda: string): { filas: FilaPauta[]; descartadas: number } {
  const r = Papa.parse<string[]>(csv.replace(/^\uFEFF/, ""), { skipEmptyLines: "greedy" });
  if (r.errors.some((e) => e.type === "Quotes")) throw new ErrorPauta("El archivo tiene comillas sin cerrar. Vuelve a descargarlo de Ads Manager como CSV.");
  const [titulos, ...datos] = r.data;
  if (!titulos) throw new ErrorPauta("El archivo está vacío.");
  if (datos.length > LIMITE_FILAS) throw new ErrorPauta(`Son más de ${LIMITE_FILAS} filas. Descarga un periodo más corto o sin desglose por día.`);

  const posicion = {} as Record<Columna, number>;
  for (const [columna, nombres] of Object.entries(TITULOS)) posicion[columna as Columna] = titulos.findIndex((t) => (nombres as readonly string[]).includes(sinParentesis(t)));
  if (posicion.campana < 0) throw new ErrorPauta("No está la columna «Nombre de la campaña». En Ads Manager, agrégala antes de descargar.");
  if (posicion.gasto < 0) throw new ErrorPauta("No está la columna «Importe gastado».");
  if (posicion.dia < 0 && (posicion.inicio < 0 || posicion.fin < 0)) throw new ErrorPauta("No están las fechas. El archivo necesita «Día», o «Inicio del informe» y «Fin del informe».");
  const enMoneda = /\(([a-z]{3})\)\s*$/i.exec(titulos[posicion.gasto]!.trim())?.[1]?.toUpperCase();
  if (enMoneda && enMoneda !== moneda.toUpperCase()) throw new ErrorPauta(`El archivo viene en ${enMoneda} y tu CRM está en ${moneda}. No se mezclan monedas.`);

  const juntas = new Map<string, FilaPauta>();
  let descartadas = 0;
  for (const d of datos) {
    const celda = (c: Columna) => (posicion[c] < 0 ? undefined : d[posicion[c]]);
    const campana = texto(celda("campana"));
    const delDia = dia(celda("dia"));
    const desde = delDia ?? dia(celda("inicio"));
    const hasta = delDia ?? dia(celda("fin"));
    const gasto = numero(celda("gasto"));
    // Sin campaña es la fila de totales; sin fecha o sin gasto no se puede ubicar.
    if (!campana || !desde || !hasta || hasta < desde || gasto === null || gasto > 100_000_000_000) {
      descartadas++;
      continue;
    }
    const entero = (c: Columna) => {
      const n = numero(celda(c));
      return n === null || n > 2_000_000_000 ? null : Math.round(n);
    };
    const f: FilaPauta = {
      campana,
      conjunto: texto(celda("conjunto")),
      anuncio: texto(celda("anuncio")),
      campanaId: idDeMeta(celda("campanaId")),
      conjuntoId: idDeMeta(celda("conjuntoId")),
      anuncioId: idDeMeta(celda("anuncioId")),
      desde,
      hasta,
      gasto,
      impresiones: entero("impresiones"),
      clics: entero("clics"),
      alcance: entero("alcance"),
    };
    // Un desglose (por ubicación, edad…) parte el mismo anuncio en varias filas: se suman, menos el alcance, que repetiría personas.
    const llave = JSON.stringify([f.campanaId ?? f.campana, f.conjuntoId ?? f.conjunto, f.anuncioId ?? f.anuncio, desde, hasta]);
    const antes = juntas.get(llave);
    juntas.set(llave, antes ? { ...antes, gasto: antes.gasto + f.gasto, impresiones: sumar(antes.impresiones, f.impresiones), clics: sumar(antes.clics, f.clics), alcance: null } : f);
  }
  if (!juntas.size) throw new ErrorPauta("No encontramos ninguna fila con campaña, fecha y gasto.");
  return { filas: [...juntas.values()], descartadas };
}
