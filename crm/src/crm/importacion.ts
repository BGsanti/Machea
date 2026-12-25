import Papa from "papaparse";
import { esFechaValida, fechaLocal } from "./fechas";
import { partirNombre } from "./formularios/validar";
import type { Campo } from "./tipos";

/**
 * Lo que hace falta para importar una lista sin sorpresas: leer el archivo como venga (Excel en español guarda los CSV en
 * Windows-1252 y con punto y coma), asociar las columnas por su nombre habitual y completar lo que la lista no trae.
 * Funciones puras: las usan la ventana de importar y la acción del servidor.
 */

export const LIMITES_IMPORTACION = { bytes: 8 * 1024 * 1024, filas: 5000, porLote: 200 };

export type Archivo = { columnas: string[]; filas: Record<string, string>[] } | { error: string };

const AVISO_VACIO = "El archivo no tiene filas: la primera debe ser la de los títulos y debajo va una persona por fila.";
const demasiadas = (n: number) => `El archivo tiene ${n} filas y el máximo es ${LIMITES_IMPORTACION.filas}. Divídelo en partes.`;

/** Las celdas de una hoja de Excel (leídas en el navegador) con la misma forma que un CSV. */
export function deHojaDeExcel(hoja: readonly (readonly unknown[])[]): Archivo {
  const [titulos, ...resto] = hoja.filter((f) => f.some((c) => c !== null && c !== ""));
  const comoTexto = (v: unknown) => (v === null || v === undefined ? "" : v instanceof Date ? v.toISOString().slice(0, 10) : typeof v === "boolean" ? (v ? "Sí" : "No") : String(v).trim());
  const columnas = (titulos ?? []).map(comoTexto);
  if (!columnas.some(Boolean) || !resto.length) return { error: AVISO_VACIO };
  if (resto.length > LIMITES_IMPORTACION.filas) return { error: demasiadas(resto.length) };
  return { columnas: [...new Set(columnas.filter(Boolean))], filas: resto.map((f) => Object.fromEntries(columnas.flatMap((c, i) => (c ? [[c, comoTexto(f[i])]] : [])))) };
}

/** «15/03/2024», «2024-03-15 10:20» o «15-03-2024» → la fecha a mediodía en Colombia. Null si no es una fecha pasada. */
export function fechaDeLista(texto: string): Date | null {
  const t = texto.trim();
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(t);
  const nuestra = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})/.exec(t);
  const [a, m, d] = iso ? [iso[1], iso[2], iso[3]] : nuestra ? [nuestra[3], nuestra[2], nuestra[1]] : [];
  if (!a || !m || !d) return null;
  const corta = `${a}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`;
  if (!esFechaValida(corta) || corta > fechaLocal() || corta < "1995-01-01") return null;
  const cuando = new Date(`${corta}T12:00:00-05:00`);
  return cuando > new Date() ? new Date() : cuando;
}

export function leerListaCsv(datos: Uint8Array): Archivo {
  if (datos.byteLength > LIMITES_IMPORTACION.bytes) return { error: "El archivo pesa más de 8 MB. Divídelo en partes." };
  const empieza = (...b: number[]) => b.every((x, i) => datos[i] === x);
  if (empieza(0x50, 0x4b) || empieza(0xd0, 0xcf)) return { error: "Este es un Excel antiguo (.xls). Ábrelo y usa «Guardar como» → Excel (.xlsx) o CSV." };
  let texto: string;
  if (empieza(0xff, 0xfe)) texto = new TextDecoder("utf-16le").decode(datos);
  else if (empieza(0xfe, 0xff)) texto = new TextDecoder("utf-16be").decode(datos);
  else {
    try {
      texto = new TextDecoder("utf-8", { fatal: true }).decode(datos);
    } catch {
      texto = new TextDecoder("windows-1252").decode(datos);
    }
  }
  if (texto.includes("\u0000")) return { error: "No pudimos leer este archivo: no parece un CSV." };
  if (!texto.trim()) return { error: "El archivo está vacío." };
  const r = Papa.parse<Record<string, string>>(texto.replace(/^\uFEFF/, ""), { header: true, skipEmptyLines: "greedy", transformHeader: (h) => h.trim() });
  const columnas = (r.meta.fields ?? []).filter(Boolean);
  if (r.errors.some((e) => e.type === "Quotes")) return { error: "El archivo tiene unas comillas sin cerrar. Ábrelo en Excel, guárdalo otra vez como CSV y súbelo de nuevo." };
  if (!columnas.length || !r.data.length) return { error: AVISO_VACIO };
  if (r.data.length > LIMITES_IMPORTACION.filas) {
    return { error: demasiadas(r.data.length) };
  }
  return { columnas, filas: r.data };
}

const normalizar = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");

/** Cómo suelen llamar a cada columna las listas de una inmobiliaria o las que exporta Meta. */
const OTROS_NOMBRES: Record<string, string[]> = {
  nombre: ["nombres", "nombrecompleto", "fullname", "firstname", "name", "cliente"],
  apellidos: ["apellido", "lastname"],
  telefono: ["celular", "movil", "whatsapp", "tel", "phone", "phonenumber", "numerodetelefono", "numerodecelular", "telefonocelular"],
  email: ["correo", "mail", "correoelectronico", "emailaddress"],
  interes: ["proyecto", "inmueble", "proyectodeinteres"],
  canalId: ["canal", "fuente", "medio", "portal", "canaldeorigen"],
  compania: ["empresa"],
  ciudad: ["municipio", "city"],
  noContactar: ["nollamar", "donotcall", "dnc", "dnd", "optout"],
};
const NOMBRES_LLEGADA = ["fechadecreacion", "fechacreacion", "createdate", "createdat", "createdtime", "creado", "fechaderegistro", "fecharegistro", "fechadeingreso", "fechaingreso", "fecha", "dateadded", "addtime"];
/** La columna con la fecha en que llegó cada persona, si la lista la trae. */
export const columnaDeLlegada = (columnas: string[]): string => {
  const porNombre = new Map(columnas.map((c) => [normalizar(c), c]));
  return NOMBRES_LLEGADA.map((n) => porNombre.get(n)).find(Boolean) ?? "";
};

export function asociarColumnas(campos: Campo[], columnas: string[]): Record<string, string> {
  const mapa: Record<string, string> = {};
  const usadas = new Set<string>();
  const asociar = (campo: Campo, nombres: string[]) => {
    const columna = columnas.find((c) => !usadas.has(c) && nombres.includes(normalizar(c)));
    if (!columna || mapa[campo.nombre]) return;
    mapa[campo.nombre] = columna;
    usadas.add(columna);
  };
  // Primero los nombres exactos; después los parecidos, para que no le quiten su columna a otro campo.
  for (const c of campos) asociar(c, [normalizar(c.etiqueta), normalizar(c.nombre)]);
  for (const c of campos) asociar(c, OTROS_NOMBRES[c.nombre] ?? []);
  return mapa;
}

/** ¿La persona se puede importar con una sola columna de nombre? Entonces los apellidos salen de ella. */
const separaNombre = (campos: Campo[]) => campos.some((c) => c.nombre === "nombre") && campos.some((c) => c.nombre === "apellidos");

/** Lo que de verdad hay que asociar: ni lo que tiene un valor por defecto ni los apellidos si viene el nombre. */
export function faltanPorAsociar(campos: Campo[], mapa: Record<string, string>): Campo[] {
  return campos.filter((c) => c.requerido && !mapa[c.nombre] && c.porDefecto === undefined && !(c.nombre === "apellidos" && separaNombre(campos) && mapa.nombre));
}

/** Completa una fila: valores por defecto y nombre completo en una sola columna. No cambia la original. */
export function completarFila(campos: Campo[], fila: Record<string, string>): Record<string, string> {
  const salida = { ...fila };
  for (const c of campos) if (c.porDefecto !== undefined && !salida[c.nombre]?.trim()) salida[c.nombre] = String(c.porDefecto);
  if (separaNombre(campos) && salida.nombre?.trim() && !salida.apellidos?.trim()) Object.assign(salida, partirNombre(salida.nombre.trim()));
  return salida;
}

/** Excel convierte los celulares largos en «3,00E+09»: esos dígitos ya se perdieron y no se deben guardar. */
export const telefonoDeExcelDanado = (v: string) => /^\d+(?:[.,]\d+)?e\+?\d+$/i.test(v.trim());
