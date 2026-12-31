/** Los enlaces y los parámetros que se copian desde la pantalla Canales. Puro. */

/**
 * Lo que se pega en «Parámetros de URL» del anuncio en Meta. Meta reemplaza cada {{…}} al mostrarlo. Los nombres quedan como
 * estaban cuando se publicó el anuncio; los ids no cambian nunca, por eso van los dos.
 */
export const PARAMETROS_META =
  "utm_source={{site_source_name}}&utm_medium=paid&utm_campaign={{campaign.name}}&utm_term={{adset.name}}&utm_content={{ad.name}}&campaign_id={{campaign.id}}&adset_id={{adset.id}}&ad_id={{ad.id}}&placement={{placement}}";

/** El «Sufijo de URL final» de Google Ads: Google agrega el gclid solo (etiquetado automático). */
export const PARAMETROS_GOOGLE = "utm_source=google&utm_medium=cpc&campaign_id={campaignid}&adset_id={adgroupid}&ad_id={creative}&utm_term={keyword}";
export const PARAMETROS_TIKTOK = "utm_source=tiktok&utm_medium=paid&utm_campaign=__CAMPAIGN_NAME__&utm_term=__AID_NAME__&utm_content=__CID_NAME__&campaign_id=__CAMPAIGN_ID__&adset_id=__AID__&ad_id=__CID__";

/** La dirección completa de una página pública: lo relativo va sobre el sitio de quien mira (machea.co en producción). */
export const direccionPublica = (ruta: string, origen: string) => (/^https?:/.test(ruta) ? ruta : `${origen}${ruta}`);

export function parametrosDe(clave: string | null): string | null {
  return clave === "meta_ads" ? PARAMETROS_META : clave === "google_ads" ? PARAMETROS_GOOGLE : clave === "tiktok_ads" ? PARAMETROS_TIKTOK : null;
}

/** Agrega ?mc=<codigo> a un enlace, sin dañar lo que ya trae. */
export function conCodigo(url: string, codigo: string): string {
  const [sinAncla, ancla] = url.split("#");
  return `${sinAncla}${sinAncla!.includes("?") ? "&" : "?"}mc=${codigo}${ancla ? `#${ancla}` : ""}`;
}

/** El celular en solo dígitos con el 57, o null. */
export function numeroWhatsapp(v: string | null | undefined): string | null {
  let d = (v ?? "").replace(/\D/g, "").replace(/^00/, "");
  if (/^3\d{9}$/.test(d)) d = `57${d}`;
  return /^\d{11,15}$/.test(d) ? d : null;
}

export const MENSAJE_WHATSAPP = "Hola, quiero más información.";

export function urlWhatsapp(numero: string, mensaje: string | null, codigo: string): string {
  return `https://wa.me/${numero}?text=${encodeURIComponent(`${(mensaje || MENSAJE_WHATSAPP).trim()} (Ref. ${codigo})`)}`;
}
