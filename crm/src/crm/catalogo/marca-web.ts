import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import sharp from "sharp";
import type { ColoresMarca } from "./fotos";
import { ErrorImagen, procesarImagen, tipoDeImagen } from "./imagenes";
import { tipografiaPermitida } from "./tipografias";

/**
 * «Traer mi marca»: a partir del sitio web de la empresa, Firecrawl devuelve los colores y el logo. Nada se guarda aquí:
 * se devuelve una SUGERENCIA para que la persona la revise y, si le gusta, la guarde con el botón de siempre.
 *
 * El sitio y el logo vienen de afuera, así que todo se trata como no confiable: solo https a direcciones públicas
 * (nunca la red interna), con tope de tamaño y de tiempo, y el logo se vuelve a codificar (un SVG se convierte en PNG
 * aquí mismo; el SVG nunca se guarda ni se sirve).
 */

export class ErrorMarcaWeb extends Error {
  constructor(mensaje: string) {
    super(mensaje);
    this.name = "ErrorMarcaWeb";
  }
}

const LIMITE_LOGO_BYTES = 5 * 1024 * 1024;
const LADO_LOGO = 800;
const MAX_REDIRECCIONES = 3;
const ESPERA_DESCARGA_MS = 10_000;
const ESPERA_FIRECRAWL_MS = 60_000;
const CONSULTAS_POR_HORA = 10;

// ---------------------------------------------------------------------------
// Sitio web y direcciones permitidas
// ---------------------------------------------------------------------------

/** «amarilo.com.co» o «https://www.amarilo.com.co/proyectos» → «https://www.amarilo.com.co/». Lanza ErrorMarcaWeb si no sirve. */
export function normalizarSitio(texto: string): string {
  const crudo = texto.trim();
  if (!crudo || crudo.length > 300) throw new ErrorMarcaWeb("Escriba la dirección del sitio web, por ejemplo miempresa.com.");
  let url: URL;
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(crudo) ? crudo : `https://${crudo}`);
  } catch {
    throw new ErrorMarcaWeb("Esa dirección no parece válida. Escríbala como miempresa.com.");
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") throw new ErrorMarcaWeb("Solo se aceptan direcciones web (https).");
  if (url.username || url.password) throw new ErrorMarcaWeb("La dirección no debe llevar usuario ni clave.");
  const host = url.hostname.toLowerCase();
  if (!host.includes(".") || host.endsWith(".local") || host.endsWith(".internal") || isIP(host.replace(/^\[|\]$/g, ""))) {
    throw new ErrorMarcaWeb("Escriba el sitio con su nombre de dominio, por ejemplo miempresa.com.");
  }
  return `https://${host}/`;
}

/** true si la IP es de la propia máquina, de una red privada o de otro rango que no es internet público. */
export function esIpPrivada(ip: string): boolean {
  const limpia = ip.toLowerCase().replace(/^\[|\]$/g, "");
  const mapeada = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(limpia);
  if (mapeada) return esIpPrivada(mapeada[1]!);
  if (isIP(limpia) === 4) {
    const [a, b] = limpia.split(".").map(Number) as [number, number];
    return a === 0 || a === 10 || a === 127 || a >= 224 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127);
  }
  if (isIP(limpia) === 6) return limpia === "::" || limpia === "::1" || /^f[cd]/.test(limpia) || /^fe[89ab]/.test(limpia);
  return true; // lo que no es una IP reconocible, no se acepta
}

async function hostEsPublico(host: string): Promise<boolean> {
  try {
    const direcciones = await lookup(host, { all: true });
    return direcciones.length > 0 && direcciones.every((d) => !esIpPrivada(d.address));
  } catch {
    return false;
  }
}

/** Descarga una imagen pública siguiendo pocas redirecciones, revisando cada salto, con tope de tamaño y de tiempo. */
async function descargarImagen(direccion: string): Promise<Uint8Array> {
  let actual = direccion;
  for (let salto = 0; salto <= MAX_REDIRECCIONES; salto++) {
    let url: URL;
    try {
      url = new URL(actual);
    } catch {
      throw new ErrorMarcaWeb("La dirección del logo no es válida.");
    }
    if (url.protocol !== "https:" || url.username || url.password || !(await hostEsPublico(url.hostname))) {
      throw new ErrorMarcaWeb("El logo del sitio no está en una dirección que podamos descargar.");
    }
    const respuesta = await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(ESPERA_DESCARGA_MS), headers: { accept: "image/*" } });
    if (respuesta.status >= 300 && respuesta.status < 400) {
      const siguiente = respuesta.headers.get("location");
      if (!siguiente) break;
      actual = new URL(siguiente, url).href;
      continue;
    }
    if (!respuesta.ok || !respuesta.body) throw new ErrorMarcaWeb("No pudimos descargar el logo del sitio.");
    if (Number(respuesta.headers.get("content-length") ?? 0) > LIMITE_LOGO_BYTES) throw new ErrorMarcaWeb("El logo del sitio pesa demasiado.");
    const partes: Uint8Array[] = [];
    let total = 0;
    for await (const parte of respuesta.body as unknown as AsyncIterable<Uint8Array>) {
      total += parte.byteLength;
      if (total > LIMITE_LOGO_BYTES) throw new ErrorMarcaWeb("El logo del sitio pesa demasiado.");
      partes.push(parte);
    }
    return new Uint8Array(Buffer.concat(partes));
  }
  throw new ErrorMarcaWeb("El logo del sitio redirige demasiadas veces.");
}

// ---------------------------------------------------------------------------
// Logo: SVG → PNG → WEBP pequeño
// ---------------------------------------------------------------------------

/** Un SVG puede traer scripts o pedir archivos: solo se acepta uno «plano» (formas y rellenos). */
const SVG_NO_PERMITIDO = /<!entity|<!doctype[^>]*\[|<script|<foreignobject|<image|<use[^>]+href\s*=\s*["'](?!#)|file:|javascript:/i;

/** Deja el logo listo para el panel: un SVG plano se rasteriza a PNG; JPG/PNG/WEBP pasan; lo demás se descarta (null). */
export async function logoListo(bytes: Uint8Array): Promise<{ datos: Uint8Array; tipo: "image/webp" } | null> {
  let imagen = bytes;
  if (!tipoDeImagen(bytes)) {
    const texto = Buffer.from(bytes.subarray(0, Math.min(bytes.byteLength, LIMITE_LOGO_BYTES))).toString("utf8");
    if (!/<svg[\s>]/i.test(texto) || SVG_NO_PERMITIDO.test(texto)) return null;
    try {
      const png = await sharp(Buffer.from(bytes), { density: 300, limitInputPixels: 50_000_000 })
        .resize({ width: LADO_LOGO, height: LADO_LOGO, fit: "inside" })
        .png()
        .toBuffer();
      imagen = new Uint8Array(png);
    } catch {
      return null;
    }
  }
  try {
    const lista = await procesarImagen(imagen, { maxLado: LADO_LOGO });
    return { datos: lista.datos, tipo: lista.tipo };
  } catch (e) {
    if (e instanceof ErrorImagen) return null;
    throw e;
  }
}

// ---------------------------------------------------------------------------
// Colores
// ---------------------------------------------------------------------------

/** «#abc», «#aabbcc», «#aabbccdd» o «rgb(1,2,3)» → «#aabbcc»; cualquier otra cosa, null. */
export function aHex(valor: unknown): string | null {
  if (typeof valor !== "string") return null;
  const v = valor.trim().toLowerCase();
  const corto = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/.exec(v);
  if (corto) return `#${corto[1]}${corto[1]}${corto[2]}${corto[2]}${corto[3]}${corto[3]}`;
  const largo = /^#([0-9a-f]{6})(?:[0-9a-f]{2})?$/.exec(v);
  if (largo) return `#${largo[1]}`;
  const rgb = /^rgba?\(\s*(\d{1,3})\s*[, ]\s*(\d{1,3})\s*[, ]\s*(\d{1,3})/.exec(v);
  if (rgb) {
    const [r, g, b] = [rgb[1], rgb[2], rgb[3]].map(Number) as [number, number, number];
    if (r <= 255 && g <= 255 && b <= 255) return `#${[r, g, b].map((c) => c.toString(16).padStart(2, "0")).join("")}`;
  }
  return null;
}

export interface SugerenciaDeColores {
  colores: ColoresMarca;
  /** Lo que no se pudo sacar del sitio y quedó con el color de siempre. */
  avisos: string[];
}

/** Los 3 colores de la marca a partir del JSON `branding` de Firecrawl. Lo que falte o repita queda con el color por defecto. */
export function coloresDeBranding(branding: unknown, porDefecto: ColoresMarca): SugerenciaDeColores {
  const c = ((branding as { colors?: Record<string, unknown> } | null)?.colors ?? {}) as Record<string, unknown>;
  const avisos: string[] = [];
  const primario = aHex(c.primary) ?? aHex(c.accent);
  const secundario = aHex(c.secondary) ?? aHex(c.textPrimary);
  const acento = aHex(c.accent);
  if (!primario) avisos.push("No encontramos el color principal; dejamos el de Machea.");
  if (!secundario) avisos.push("No encontramos un color secundario; dejamos el de Machea.");
  const acentoUtil = acento && acento !== primario ? acento : null;
  if (!acentoUtil) avisos.push("El sitio no tiene un color de acento distinto al principal; dejamos el de Machea.");
  return { colores: { primario: primario ?? porDefecto.primario, secundario: secundario ?? porDefecto.secundario, acento: acentoUtil ?? porDefecto.acento }, avisos };
}

/** Todos los colores que Firecrawl vio en el sitio (fondo, texto, enlaces…), sin repetir: opciones extra para la persona. */
export function paletaDeBranding(branding: unknown): string[] {
  const c = ((branding as { colors?: Record<string, unknown> } | null)?.colors ?? {}) as Record<string, unknown>;
  return [...new Set(Object.values(c).map(aHex).filter((h): h is string => h !== null))];
}

/**
 * La tipografía del sitio, si es una de la lista permitida (tipografias.ts). Firecrawl da varias pistas; se prueba la
 * principal, la de los títulos, las del listado y la primera de cada pila, y gana la primera que esté en la lista.
 * Una fuente propia o de pago (que Google Fonts no tiene) no sirve: devuelve null y la empresa elige una.
 */
export function fuenteDeBranding(branding: unknown): string | null {
  const b = (branding ?? {}) as {
    typography?: { fontFamilies?: Record<string, unknown>; fontStacks?: Record<string, unknown> };
    fonts?: { family?: unknown }[];
  };
  const pilas = Object.values(b.typography?.fontStacks ?? {}).map((p) => (Array.isArray(p) ? p[0] : null));
  const pistas = [b.typography?.fontFamilies?.primary, b.typography?.fontFamilies?.heading, ...(Array.isArray(b.fonts) ? b.fonts.map((f) => f?.family) : []), ...pilas];
  for (const pista of pistas) {
    const permitida = tipografiaPermitida(pista);
    if (permitida) return permitida;
  }
  return null;
}

// ---------------------------------------------------------------------------
// Tope de consultas (cada una cuesta créditos de Firecrawl)
// ---------------------------------------------------------------------------

const consultas = new Map<string, number[]>();

/** true si la empresa aún puede consultar (máximo `CONSULTAS_POR_HORA` por hora); y la cuenta. En memoria del servidor. */
export function permitirConsulta(empresaId: string, ahora = Date.now()): boolean {
  const recientes = (consultas.get(empresaId) ?? []).filter((t) => ahora - t < 3_600_000);
  if (recientes.length >= CONSULTAS_POR_HORA) {
    consultas.set(empresaId, recientes);
    return false;
  }
  consultas.set(empresaId, [...recientes, ahora]);
  return true;
}

// ---------------------------------------------------------------------------
// Firecrawl
// ---------------------------------------------------------------------------

export interface MarcaDelSitio {
  sitio: string;
  colores: ColoresMarca;
  /** Los demás colores del sitio, por si el correcto no quedó en los tres elegidos. */
  paleta: string[];
  /** La tipografía del sitio si es una de la lista permitida; null si es propia o no se encontró. */
  fuente: string | null;
  logo: { base64: string; tipo: "image/webp" } | null;
  avisos: string[];
}

export async function marcaDelSitio(sitioEscrito: string, porDefecto: ColoresMarca): Promise<MarcaDelSitio> {
  const sitio = normalizarSitio(sitioEscrito);
  const llave = process.env.FIRECRAWL_API_KEY;
  if (!llave) throw new ErrorMarcaWeb("Esta función todavía no está activada en este servidor.");
  if (!(await hostEsPublico(new URL(sitio).hostname))) throw new ErrorMarcaWeb("No pudimos encontrar ese sitio. Revise la dirección.");

  let respuesta: Response;
  try {
    respuesta = await fetch("https://api.firecrawl.dev/v2/scrape", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${llave}` },
      body: JSON.stringify({ url: sitio, formats: ["branding"] }),
      signal: AbortSignal.timeout(ESPERA_FIRECRAWL_MS),
    });
  } catch {
    throw new ErrorMarcaWeb("El sitio tardó demasiado o no respondió. Inténtelo de nuevo en un momento.");
  }
  if (!respuesta.ok) {
    console.error("[crm] Firecrawl respondió", respuesta.status);
    throw new ErrorMarcaWeb(respuesta.status === 402 || respuesta.status === 429 ? "El servicio está ocupado. Inténtelo más tarde." : "No pudimos leer ese sitio.");
  }
  const cuerpo = (await respuesta.json().catch(() => null)) as { data?: { branding?: unknown }; branding?: unknown } | null;
  const branding = (cuerpo?.data?.branding ?? cuerpo?.branding) as { images?: { logo?: unknown }; logo?: unknown } | undefined;
  if (!branding || typeof branding !== "object") throw new ErrorMarcaWeb("No encontramos la marca en ese sitio.");

  const { colores, avisos } = coloresDeBranding(branding, porDefecto);
  const direccionLogo = [branding.images?.logo, branding.logo].find((v): v is string => typeof v === "string" && v.length > 0);
  let logo: MarcaDelSitio["logo"] = null;
  if (direccionLogo) {
    try {
      const listo = await logoListo(await descargarImagen(direccionLogo));
      if (listo) logo = { base64: Buffer.from(listo.datos).toString("base64"), tipo: listo.tipo };
    } catch (e) {
      if (!(e instanceof ErrorMarcaWeb)) throw e;
    }
  }
  if (!logo) avisos.push("No pudimos traer el logo del sitio; súbalo usted.");
  return { sitio, colores, paleta: paletaDeBranding(branding), fuente: fuenteDeBranding(branding), logo, avisos };
}
