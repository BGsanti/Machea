import Papa from "papaparse";
import { COLUMNAS, type ClaveColumna, type Mapeo } from "./columnas";
import { esBogota, localidadOficial, motivoFueraDelMatch, normalizar, segmentoDe } from "./modelo";

export { COLUMNAS };
export type { ClaveColumna, DefColumna, Mapeo } from "./columnas";

/**
 * Del archivo que sube la empresa (CSV, Excel .xlsx o JSON) a la lista de proyectos de su catálogo. Todo es puro
 * (sin base de datos) para poder probarlo: `leerArchivo` → tabla, `proyectosDelArchivo` → proyectos y errores.
 *
 * El archivo viene de afuera, así que se lee con topes: tamaño, filas, columnas y, en Excel, el tamaño descomprimido
 * (un .xlsx es un zip y uno pequeño puede inflarse a gigas). Del Excel solo se leen valores: nada se ejecuta.
 */

export const LIMITES = { bytes: 5 * 1024 * 1024, filas: 1000, columnas: 60, excelDescomprimido: 60 * 1024 * 1024 };

export class ErrorArchivo extends Error {
  constructor(mensaje: string) {
    super(mensaje);
    this.name = "ErrorArchivo";
  }
}

export interface Tabla {
  columnas: string[];
  filas: string[][];
}

// ---------------------------------------------------------------------------
// Leer el archivo
// ---------------------------------------------------------------------------

const EXTENSIONES = ["csv", "txt", "tsv", "xlsx", "xlsm", "json"];

export async function leerArchivo(nombre: string, datos: Uint8Array): Promise<Tabla> {
  if (datos.byteLength === 0) throw new ErrorArchivo("El archivo está vacío.");
  if (datos.byteLength > LIMITES.bytes) throw new ErrorArchivo("El archivo pesa más de 5 MB. Súbalo en partes o quítele las columnas que no se usan.");
  const extension = (nombre.split(".").pop() ?? "").toLowerCase();
  const empieza = (...bytes: number[]) => bytes.every((b, i) => datos[i] === b);

  if (empieza(0xd0, 0xcf, 0x11, 0xe0)) {
    throw new ErrorArchivo("Este Excel es del formato antiguo (.xls). Ábralo en Excel y guárdelo como .xlsx o como CSV.");
  }
  if (!EXTENSIONES.includes(extension)) throw new ErrorArchivo("No reconocemos este archivo. Suba un CSV, un Excel (.xlsx) o un JSON.");

  const tabla = empieza(0x50, 0x4b, 0x03, 0x04) ? await leerExcel(datos) : extension === "json" ? leerJson(aTexto(datos)) : leerCsv(aTexto(datos));
  if (tabla.columnas.length === 0 || tabla.filas.length === 0) throw new ErrorArchivo("No encontramos proyectos en el archivo: la primera fila deben ser los títulos y debajo, un proyecto por fila.");
  if (tabla.filas.length > LIMITES.filas) throw new ErrorArchivo(`El archivo tiene ${tabla.filas.length} filas: el máximo es ${LIMITES.filas} proyectos por archivo.`);
  if (tabla.columnas.length > LIMITES.columnas) throw new ErrorArchivo(`El archivo tiene ${tabla.columnas.length} columnas: el máximo es ${LIMITES.columnas}.`);
  return tabla;
}

/** UTF-8 si lo es; si no, Windows-1252, que es como guarda los CSV el Excel en español. */
function aTexto(datos: Uint8Array): string {
  let texto: string;
  try {
    texto = new TextDecoder("utf-8", { fatal: true }).decode(datos);
  } catch {
    texto = new TextDecoder("windows-1252").decode(datos);
  }
  return texto.replace(/^﻿/, "");
}

/** Quita las filas vacías y deja cada fila del ancho de los títulos. */
function ordenar(crudas: unknown[][]): Tabla {
  const filas = crudas.map((f) => f.map(celdaATexto)).filter((f) => f.some((c) => c !== ""));
  const [titulos = [], ...resto] = filas;
  const ancho = titulos.length;
  return { columnas: titulos, filas: resto.map((f) => Array.from({ length: ancho }, (_, i) => f[i] ?? "")) };
}

function celdaATexto(valor: unknown): string {
  if (valor === null || valor === undefined) return "";
  if (valor instanceof Date) return Number.isNaN(valor.getTime()) ? "" : valor.toISOString().slice(0, 10);
  if (typeof valor === "boolean") return valor ? "sí" : "no";
  if (Array.isArray(valor)) return valor.map(celdaATexto).filter(Boolean).join(";");
  if (typeof valor === "object") return "";
  return String(valor).trim();
}

function leerCsv(texto: string): Tabla {
  const r = Papa.parse<string[]>(texto, { skipEmptyLines: "greedy" });
  if (r.errors.some((e) => e.type === "Quotes")) throw new ErrorArchivo("El CSV tiene comillas sin cerrar. Ábralo en Excel y vuelva a guardarlo como CSV.");
  return ordenar(r.data);
}

function leerJson(texto: string): Tabla {
  let datos: unknown;
  try {
    datos = JSON.parse(texto);
  } catch {
    throw new ErrorArchivo("El JSON no es válido.");
  }
  const lista = Array.isArray(datos) ? datos : datos && typeof datos === "object" ? (datos as Record<string, unknown>).proyectos : null;
  if (!Array.isArray(lista) || !lista.every((p) => p && typeof p === "object" && !Array.isArray(p))) {
    throw new ErrorArchivo("El JSON debe ser una lista de proyectos, o un objeto con la lista en «proyectos».");
  }
  const columnas: string[] = [];
  for (const p of lista as Record<string, unknown>[]) for (const k of Object.keys(p)) if (!columnas.includes(k) && columnas.length < LIMITES.columnas + 1) columnas.push(k);
  return ordenar([columnas, ...(lista as Record<string, unknown>[]).map((p) => columnas.map((k) => p[k]))]);
}

async function leerExcel(datos: Uint8Array): Promise<Tabla> {
  const descomprimido = tamanoDescomprimido(datos);
  if (descomprimido === null || descomprimido > LIMITES.excelDescomprimido) {
    throw new ErrorArchivo("No pudimos abrir este Excel. Guárdelo de nuevo como .xlsx o como CSV.");
  }
  const { readSheet } = await import("read-excel-file/node");
  try {
    return ordenar((await readSheet(Buffer.from(datos))) as unknown[][]);
  } catch {
    throw new ErrorArchivo("No pudimos leer este Excel. Guárdelo de nuevo como .xlsx o como CSV.");
  }
}

/**
 * Cuánto ocuparía el zip ya descomprimido, sumando lo que declara su directorio central, sin descomprimir nada.
 * null si no es un zip que entendamos (o es ZIP64, que una hoja de proyectos no necesita).
 */
export function tamanoDescomprimido(zip: Uint8Array): number | null {
  const v = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  let fin = -1;
  for (let i = zip.byteLength - 22; i >= Math.max(0, zip.byteLength - 22 - 0xffff); i--) {
    if (v.getUint32(i, true) === 0x06054b50) {
      fin = i;
      break;
    }
  }
  if (fin < 0) return null;
  const entradas = v.getUint16(fin + 10, true);
  let p = v.getUint32(fin + 16, true);
  if (entradas === 0xffff || p === 0xffffffff) return null;
  let total = 0;
  for (let n = 0; n < entradas; n++) {
    if (p + 46 > zip.byteLength || v.getUint32(p, true) !== 0x02014b50) return null;
    const tamano = v.getUint32(p + 24, true);
    if (tamano === 0xffffffff) return null;
    total += tamano;
    p += 46 + v.getUint16(p + 28, true) + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
  }
  return total;
}

// ---------------------------------------------------------------------------
// De la tabla a proyectos
// ---------------------------------------------------------------------------

/** Normaliza un título de columna: «Área (m²)» → «area m2». */
const normalizarTitulo = (t: string) => normalizar(t.normalize("NFKD"));

/** A qué columna del archivo va cada dato: primero por nombre exacto (o sinónimo), luego por el que lo contenga. */
export function mapeoAutomatico(columnas: string[]): Mapeo {
  const titulos = columnas.map(normalizarTitulo);
  const usados = new Set<number>();
  const mapeo = Object.fromEntries(COLUMNAS.map((c) => [c.clave, null])) as Mapeo;
  const asignar = (criterio: (titulo: string, sinonimo: string) => boolean) => {
    for (const c of COLUMNAS) {
      if (mapeo[c.clave] !== null) continue;
      const i = titulos.findIndex((t, idx) => !usados.has(idx) && [c.clave.replace(/_/g, " "), ...c.sinonimos].some((s) => criterio(t, s)));
      if (i >= 0) {
        mapeo[c.clave] = i;
        usados.add(i);
      }
    }
  };
  asignar((t, s) => t === s);
  asignar((t, s) => s.length >= 4 && ` ${t} `.includes(` ${s} `));
  return mapeo;
}

/** Un número como lo escribe la gente: «$ 254.100.000», «45,5», «254 millones», «$654M». null si no hay o es negativo. */
export function numeroDe(valor: unknown): number | null {
  const texto = String(valor ?? "").trim().toLowerCase();
  if (!texto || texto.startsWith("-")) return null;
  const millones = /mill|\d\s*m{1,2}$/.test(texto);
  let cifra = texto.replace(/[^0-9.,]/g, "");
  if (!/\d/.test(cifra)) return null;
  const punto = cifra.lastIndexOf(".");
  const coma = cifra.lastIndexOf(",");
  if (punto >= 0 && coma >= 0) {
    const decimal = punto > coma ? "." : ",";
    cifra = cifra.split(decimal === "." ? "," : ".").join("").replace(decimal, ".");
  } else if (punto >= 0 || coma >= 0) {
    const sep = punto >= 0 ? "." : ",";
    const partes = cifra.split(sep);
    const miles = partes.length > 2 || partes[1]!.length === 3;
    cifra = miles ? partes.join("") : partes.join(".");
  }
  const n = Number(cifra);
  if (!Number.isFinite(n) || n < 0) return null;
  return millones ? Math.round(n * 1_000_000) : n;
}

/** Habitaciones que ofrece: «2;3», «2 y 3», «1 a 3» (rango), sin repetir y en orden. */
export function habitacionesDe(valor: unknown): number[] {
  const texto = normalizar(valor);
  const encontradas = new Set<number>();
  for (const [, a, b] of texto.matchAll(/(\d+) (?:a|al|hasta) (\d+)/g)) {
    for (let n = Number(a); n <= Number(b) && n - Number(a) < 8; n++) encontradas.add(n);
  }
  for (const [n] of texto.matchAll(/\d+/g)) encontradas.add(Number(n));
  return [...encontradas].filter((n) => n >= 1 && n <= 10).sort((x, y) => x - y);
}

export interface ProyectoImportado {
  nombre: string;
  ciudad: string | null;
  localidad: string | null;
  barrio: string | null;
  direccion: string | null;
  precioDesde: number | null;
  tipoVivienda: string | null;
  habitaciones: number[];
  banos: number | null;
  areaDesde: number | null;
  amenidades: string[];
  operacion: "venta" | "arriendo";
  descripcion: string | null;
  sitioWeb: string | null;
}

export interface FilaLeida {
  proyecto?: ProyectoImportado;
  errores: string[];
  avisos: string[];
  fueraDelMatch: string | null;
}

const corto = (s: string, max: number) => (s.length > max ? s.slice(0, max) : s);

export function filaAProyecto(fila: string[], mapeo: Mapeo): FilaLeida {
  const dato = (c: ClaveColumna) => {
    const i = mapeo[c];
    return i === null ? "" : (fila[i] ?? "").trim();
  };
  const errores: string[] = [];
  const avisos: string[] = [];
  const nulo = (s: string, max: number) => (s ? corto(s, max) : null);

  const nombre = dato("nombre");
  if (!nombre) errores.push("Falta el nombre del proyecto.");
  else if (nombre.length > 120) errores.push("El nombre tiene más de 120 letras.");

  const ciudadCruda = dato("ciudad");
  const ciudad = esBogota(ciudadCruda) ? "Bogotá" : nulo(ciudadCruda, 80);
  const localidadCruda = dato("localidad");
  const localidad = localidadOficial(localidadCruda);
  if (localidadCruda && !localidad && ciudad === "Bogotá") avisos.push(`No reconocemos la localidad «${corto(localidadCruda, 40)}».`);

  const precioCrudo = dato("precio_desde");
  const precioDesde = numeroDe(precioCrudo);
  if (precioCrudo && precioDesde === null) avisos.push(`No entendimos el precio «${corto(precioCrudo, 40)}».`);

  const segmentoCrudo = dato("segmento");
  const tipoVivienda = segmentoDe(segmentoCrudo);
  if (segmentoCrudo && !tipoVivienda) avisos.push(`El segmento «${corto(segmentoCrudo, 20)}» no es VIS, VIP ni No VIS.`);

  const urlCruda = dato("url");
  let sitioWeb: string | null = null;
  if (urlCruda) {
    try {
      const u = new URL(urlCruda);
      if (u.protocol === "https:" || u.protocol === "http:") sitioWeb = corto(u.toString(), 500);
    } catch {
      // no es una URL
    }
    if (!sitioWeb) avisos.push("La URL no es una página web (debe empezar por https://): no se guardó.");
  }

  const banos = numeroDe(dato("banos"));
  const area = numeroDe(dato("area_desde"));
  const amenidades: string[] = [];
  for (const a of dato("amenidades").split(/[;,|/\n]/)) {
    const limpia = corto(a.trim(), 60);
    if (limpia && !amenidades.some((x) => normalizar(x) === normalizar(limpia)) && amenidades.length < 40) amenidades.push(limpia);
  }

  if (errores.length) return { errores, avisos, fueraDelMatch: null };
  const proyecto: ProyectoImportado = {
    nombre,
    ciudad,
    localidad,
    barrio: nulo(dato("barrio"), 80),
    direccion: nulo(dato("direccion"), 160),
    precioDesde,
    tipoVivienda,
    habitaciones: habitacionesDe(dato("habitaciones")),
    banos: banos === null ? null : Math.round(banos),
    areaDesde: area === null ? null : Math.round(area),
    amenidades,
    operacion: /^(arr|alq)/.test(normalizar(dato("operacion"))) ? "arriendo" : "venta",
    descripcion: nulo(dato("descripcion"), 2000),
    sitioWeb,
  };
  return { proyecto, errores, avisos, fueraDelMatch: motivoFueraDelMatch(proyecto) };
}

export interface ResultadoArchivo {
  mapeo: Mapeo;
  /** `fila` es el número de fila en el archivo (los títulos son la 1). */
  proyectos: { fila: number; proyecto: ProyectoImportado; fueraDelMatch: string | null; avisos: string[] }[];
  errores: { fila: number; mensaje: string }[];
}

export function proyectosDelArchivo(tabla: Tabla, mapeo: Mapeo = mapeoAutomatico(tabla.columnas)): ResultadoArchivo {
  const resultado: ResultadoArchivo = { mapeo, proyectos: [], errores: [] };
  if (mapeo.nombre === null) {
    resultado.errores.push({ fila: 1, mensaje: "No encontramos la columna del nombre del proyecto. Elíjala en el paso de columnas." });
    return resultado;
  }
  const vistos = new Map<string, number>();
  tabla.filas.forEach((fila, i) => {
    const numero = i + 2;
    const r = filaAProyecto(fila, mapeo);
    if (!r.proyecto) {
      for (const mensaje of r.errores) resultado.errores.push({ fila: numero, mensaje });
      return;
    }
    const clave = normalizar(r.proyecto.nombre);
    const antes = vistos.get(clave);
    if (antes) {
      resultado.errores.push({ fila: numero, mensaje: `«${r.proyecto.nombre}» está repetido: ya viene en la fila ${antes}.` });
      return;
    }
    vistos.set(clave, numero);
    resultado.proyectos.push({ fila: numero, proyecto: r.proyecto, fueraDelMatch: r.fueraDelMatch, avisos: r.avisos });
  });
  return resultado;
}

/** La plantilla para descargar: todas las columnas y una fila de ejemplo que entra al match. Con BOM, para que Excel lea las tildes. */
export function plantillaCsv(): string {
  return "﻿" + Papa.unparse([COLUMNAS.map((c) => c.clave), COLUMNAS.map((c) => c.ejemplo)]) + "\r\n";
}
