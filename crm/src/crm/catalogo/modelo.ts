/**
 * Lo que el modelo de match de Machea (backend/Model) necesita de cada proyecto, dicho en el idioma del CRM.
 *
 * Las 20 localidades y las 25 amenidades son copia de `backend/Model/catalogos.py` (LOCALIDADES_BOGOTA y
 * ZONAS_COMUNES), en el mismo orden: el modelo identifica cada una por su posición. Si cambian allá, cambian aquí.
 */

export const LOCALIDADES_BOGOTA = [
  "Usaquén",
  "Chapinero",
  "Santa Fe",
  "San Cristóbal",
  "Usme",
  "Tunjuelito",
  "Bosa",
  "Kennedy",
  "Fontibón",
  "Engativá",
  "Suba",
  "Barrios Unidos",
  "Teusaquillo",
  "Los Mártires",
  "Antonio Nariño",
  "Puente Aranda",
  "La Candelaria",
  "Rafael Uribe Uribe",
  "Ciudad Bolívar",
  "Sumapaz",
] as const;

export const AMENIDADES_DEL_MODELO = [
  "Lobby",
  "Piscina",
  "Zona de lavandería",
  "Zona BBQ",
  "Zona pet",
  "Zona kids",
  "Locales comerciales",
  "Zona fitness",
  "Salón social",
  "Spa mascotas",
  "Zona cool",
  "Zona cine",
  "Coworking",
  "Sala VIP",
  "Zona café",
  "Gimnasio",
  "Parqueadero",
  "Zona verde",
  "Parque",
  "Sala de juegos",
  "Pista de trote",
  "Voleibol playa",
  "Cancha de pádel",
  "Taller de bicicletas",
  "Sauna",
] as const;

export type Segmento = "vip" | "vis" | "no_vis";

/** Minúsculas, sin tildes ni signos, con espacios simples: para comparar lo que escribe cada empresa. */
export function normalizar(texto: unknown): string {
  return String(texto ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Bogotá con o sin tilde, con o sin «D.C.». */
export function esBogota(ciudad: unknown): boolean {
  return /^bogota( d ?c)?$/.test(normalizar(ciudad));
}

const LOCALIDAD_POR_NOMBRE = new Map<string, string>();
for (const nombre of LOCALIDADES_BOGOTA) {
  LOCALIDAD_POR_NOMBRE.set(normalizar(nombre), nombre);
  // «Los Mártires» y «La Candelaria» también se escriben sin el artículo.
  const sinArticulo = normalizar(nombre).replace(/^(los|la) /, "");
  if (!LOCALIDAD_POR_NOMBRE.has(sinArticulo)) LOCALIDAD_POR_NOMBRE.set(sinArticulo, nombre);
}

/** El nombre oficial de una localidad de Bogotá (por nombre o por su número 1-20), o null si no es una. */
export function localidadOficial(valor: unknown): string | null {
  const texto = normalizar(valor);
  if (!texto) return null;
  if (/^\d+$/.test(texto)) {
    const n = Number(texto);
    return n >= 1 && n <= LOCALIDADES_BOGOTA.length ? LOCALIDADES_BOGOTA[n - 1]! : null;
  }
  return LOCALIDAD_POR_NOMBRE.get(texto) ?? null;
}

/** VIS, VIP o No VIS, en los valores del CRM (`tiposVivienda`), o null si no se entiende. */
export function segmentoDe(valor: unknown): Segmento | null {
  const texto = normalizar(valor).replace(/ /g, "");
  if (texto === "vis") return "vis";
  if (texto === "vip") return "vip";
  if (texto === "novis") return "no_vis";
  return null;
}

const AMENIDAD_POR_NOMBRE = new Map(AMENIDADES_DEL_MODELO.map((a) => [normalizar(a), a]));

/** Las amenidades que el modelo sabe puntuar, escritas como él las escribe y sin repetir. Las demás se ignoran. */
export function amenidadesDelModelo(valores: readonly unknown[]): string[] {
  const salida: string[] = [];
  for (const v of valores) {
    const oficial = AMENIDAD_POR_NOMBRE.get(normalizar(v));
    if (oficial && !salida.includes(oficial)) salida.push(oficial);
  }
  return salida;
}

export interface DatosParaElMatch {
  ciudad: string | null | undefined;
  localidad: string | null | undefined;
  precioDesde: number | null | undefined;
  tipoVivienda: string | null | undefined;
}

/**
 * Por qué un proyecto no entra al match, en palabras para la empresa, o null si entra. Sin estos datos el modelo
 * lo descarta (`catalogo_del_modelo.py`), así que es mejor decirlo al subir el archivo que dejarlo fuera en silencio.
 * El proyecto igual se guarda: sale en el catálogo y tiene su página, solo no se recomienda en el match.
 */
export function motivoFueraDelMatch(p: DatosParaElMatch): string | null {
  if (!esBogota(p.ciudad)) return "Está fuera de Bogotá: el match solo cubre Bogotá.";
  if (!localidadOficial(p.localidad)) return "Falta la localidad de Bogotá (por ejemplo, Suba o Chapinero).";
  if (!p.precioDesde || p.precioDesde <= 0) return "Falta el precio desde.";
  if (!segmentoDe(p.tipoVivienda)) return "Falta el segmento: VIS, VIP o No VIS.";
  return null;
}
