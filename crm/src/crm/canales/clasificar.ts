import type { Atribucion } from "../meta/tipos";
import { CANALES_CONOCIDOS, esCodigoCanal } from "./tipos";

/**
 * De dónde vino una persona, a partir de lo que trajo su visita. Puro. La regla de la casa: se dice lo que se sabe y por qué
 * se sabe; si no hay una señal, el canal queda en null («Sin identificar») y nunca se adivina.
 *
 * Orden, de la señal más segura a la más débil: el código de un canal de la empresa, el identificador de un clic pago, los
 * parámetros de campaña (utm), y el sitio desde donde llegó.
 */
export interface Clasificacion {
  /** El código (?mc=…) que hay que buscar entre los canales de la empresa. Si no existe, vale `clave`. */
  codigo: string | null;
  /** El canal del catálogo (tipos.ts), o null si no se sabe. */
  clave: string | null;
  motivo: string;
  campana: string | null;
  conjunto: string | null;
  anuncio: string | null;
  campanaId: string | null;
  conjuntoId: string | null;
  anuncioId: string | null;
}

export const SIN_SENAL = "Llegó directo: el enlace no traía nada que diga de dónde vino.";

const minus = (v: string | undefined) => (v ?? "").trim().toLowerCase();
const id = (v: string | undefined) => (v && /^\d{5,25}$/.test(v) ? v : null);
const PAGO = /^(paid|pago|pauta|cpc|ppc|cpm|cpa|ads?|paid[_-]?social|paid[_-]?search|social[_-]?paid|display|anuncios?)$/;
const DE_META = new Set(["facebook", "instagram", "fb", "ig", "meta", "msg", "an", "messenger", "facebook_ads", "facebookads", "meta_ads", "instagram_ads", "audience_network", "threads"]);

export function hostDe(url: string | undefined): string | null {
  if (!url) return null;
  try {
    return new URL(url.includes("://") ? url : `https://${url}`).hostname.toLowerCase().replace(/^www\./, "") || null;
  } catch {
    return null;
  }
}
const esDe = (host: string, sitio: string) => host === sitio || host.endsWith(`.${sitio}`);

/** `propios`: los dominios de Machea y de la empresa: venir de ellos no dice nada del origen. */
export function clasificar(a: Atribucion, propios: string[] = []): Clasificacion {
  const fuente = minus(a.utm_source);
  const medio = minus(a.utm_medium);
  const campanaId = id(a.campaign_id);
  const anuncioId = id(a.ad_id);
  const conjuntoId = id(a.adset_id);
  const base = {
    codigo: esCodigoCanal(minus(a.mc)) ? minus(a.mc) : null,
    campana: a.campaign_name ?? a.utm_campaign ?? campanaId,
    // En la plantilla de Machea el conjunto va en utm_term y el anuncio en utm_content, como lo usa casi todo el mundo.
    conjunto: a.adset_name ?? a.utm_term ?? conjuntoId,
    // En un enlace de referido utm_content dice quién lo recomendó (automatizaciones/referidos.ts), no un anuncio.
    anuncio: a.ad_name ?? (fuente === "referido" ? null : a.utm_content) ?? anuncioId,
    campanaId,
    conjuntoId,
    anuncioId,
  };
  const es = (clave: string | null, motivo: string): Clasificacion => ({ ...base, clave, motivo });
  const deCampana = base.campana ? ` de la campaña «${base.campana}»` : "";

  // --- Pauta: hay un clic pago o el enlace dice que es un anuncio.
  const deMeta = DE_META.has(fuente);
  const conAnuncio = Boolean(campanaId || conjuntoId || anuncioId);
  if (a.lead_id && (conAnuncio || a.campaign_name || deMeta || !fuente)) return es("meta_ads", `Llenó un formulario instantáneo de Meta${deCampana}.`);
  if (a.ctwa_clid) return es("meta_ads", `Escribió desde un anuncio de Meta que abre WhatsApp${deCampana}.`);
  if (deMeta && (PAGO.test(medio) || conAnuncio)) return es("meta_ads", `Hizo clic en un anuncio de Meta${deCampana}.`);
  if (a.gclid || a.gbraid || a.wbraid) return es("google_ads", `Trae el clic de un anuncio de Google${deCampana}.`);
  if (/^google([_-]?ads)?$|^adwords$/.test(fuente) && (PAGO.test(medio) || fuente !== "google")) return es("google_ads", `El enlace dice que es un anuncio de Google${deCampana}.`);
  if (/^tiktok([_-]?ads)?$/.test(fuente) && (PAGO.test(medio) || fuente !== "tiktok" || conAnuncio)) return es("tiktok_ads", `El enlace dice que es un anuncio de TikTok${deCampana}.`);
  // Un clic desde Meta con nombre de campaña (sin medio): solo la pauta y los enlaces etiquetados a mano la llevan.
  if (a.fbclid && a.utm_campaign && (!fuente || deMeta)) return es("meta_ads", `Llegó desde Meta con la campaña «${a.utm_campaign}» en el enlace.`);

  // --- El enlace dice la fuente.
  if (fuente) {
    const c = CANALES_CONOCIDOS.find((x) => x.fuentes?.includes(fuente));
    if (c) return es(c.clave, `El enlace dice que viene de ${c.nombre}${deCampana}.`);
    if (/^(e-?mail|correo|newsletter)$/.test(medio)) return es("correo", `El enlace dice que venía en un correo (${fuente})${deCampana}.`);
  }

  // --- El sitio desde donde llegó.
  const host = hostDe(a.referente);
  if (host && !propios.some((p) => esDe(host, p))) {
    const c = CANALES_CONOCIDOS.filter((x) => x.sitios).find((x) => x.sitios!.some((s) => esDe(host, s)));
    // mail.google.com es correo, no el buscador: gana el dominio más largo.
    const exacto = CANALES_CONOCIDOS.find((x) => x.sitios?.includes(host)) ?? c;
    if (exacto) return es(exacto.clave, `Venía navegando desde ${host}.`);
    if (!a.fbclid) return es("otros_sitios", `Venía navegando desde ${host}.`);
  }
  // Facebook le pone fbclid a TODOS los enlaces, pagos o no: solo se puede decir que salió de ahí.
  if (a.fbclid) return es("facebook_instagram", "Salió de Facebook o Instagram, pero el enlace no trae la campaña: agrégale los parámetros de URL a tus anuncios.");
  if (a.ttclid) return es("tiktok", "Salió de TikTok, pero el enlace no trae la campaña.");
  if (fuente) return es("otros_sitios", `El enlace dice que viene de «${a.utm_source}»${deCampana}.`);
  return es(null, SIN_SENAL);
}

/** El código de un canal en el mensaje de WhatsApp o de un formulario: «Hola, quiero información (Ref. a1b2c3d4)». */
export function codigoEnTexto(texto: string | null | undefined): string | null {
  const m = /\bref\.?\s*[:#]?\s*([a-z0-9]{8})\b/i.exec(texto ?? "");
  const c = m?.[1]?.toLowerCase();
  // Una palabra de 8 letras («ref. proyecto») no es un código: los códigos son hexadecimales con al menos un número.
  return c && /^[0-9a-f]{8}$/.test(c) && /\d/.test(c) ? c : null;
}

/** Lo que dice el campo «Origen» de un lead viejo o escrito a mano. Solo cuando equivale de verdad a un canal. */
export function claveDeOrigen(origen: unknown): { clave: string; motivo: string } | null {
  switch (origen) {
    case "camila":
      return { clave: "llamada", motivo: "Lo llamó Camila." };
    case "whatsapp":
      return { clave: "whatsapp", motivo: "Escribió al WhatsApp de Machea." };
    case "referencia_empleado":
    case "referencia_externa":
    case "boca_a_boca":
    case "socio":
      return { clave: "referidos", motivo: "Su origen en el CRM dice que es un referido." };
    case "feria":
      return { clave: "sala_ventas", motivo: "Su origen en el CRM dice que fue una feria." };
    default:
      return null;
  }
}
