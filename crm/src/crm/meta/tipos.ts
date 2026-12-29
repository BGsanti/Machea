/**
 * Lo que se guarda de cada llegada para saber de dónde vino (src/crm/canales/) y para que Meta la una con su anuncio
 * (src/crm/meta/). Lo mandan los formularios de Machea y el script del sitio (src/crm/canales/rastreo.ts), o un webhook.
 */
export const CAMPOS_ATRIBUCION = [
  "utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term",
  // El código de un canal de la empresa (?mc=…).
  "mc",
  // Los ids y nombres que Meta pone solos con los parámetros dinámicos del anuncio, o que manda un formulario instantáneo.
  "campaign_id", "adset_id", "ad_id", "campaign_name", "adset_name", "ad_name", "placement", "lead_id",
  // Los identificadores del clic: Meta, Meta hacia WhatsApp, Google y TikTok.
  "fbclid", "ctwa_clid", "gclid", "gbraid", "wbraid", "ttclid",
  "fbp", "fbc", "event_id", "pagina", "referente", "agente",
  // «si» o «no»: si aceptó el aviso de cookies y píxel. Con «no» no se le avisa nada a Meta.
  "acepta_pixel",
] as const;
export type Atribucion = Partial<Record<(typeof CAMPOS_ATRIBUCION)[number], string>>;

const LARGOS: Partial<Record<(typeof CAMPOS_ATRIBUCION)[number], number>> = { pagina: 500, referente: 500, agente: 500, fbclid: 500, fbc: 600, gclid: 300 };

/** Deja solo los campos conocidos, como texto corto y sin caracteres de control: viene del navegador de un desconocido. */
export function limpiarAtribucion(crudo: unknown): Atribucion {
  const salida: Atribucion = {};
  if (!crudo || typeof crudo !== "object") return salida;
  for (const campo of CAMPOS_ATRIBUCION) {
    const v = (crudo as Record<string, unknown>)[campo];
    // Un webhook puede mandar los ids como número; uno más largo que lo que JavaScript guarda exacto ya llegó cambiado.
    if (typeof v !== "string" && !(campo.endsWith("_id") && Number.isSafeInteger(v))) continue;
    // eslint-disable-next-line no-control-regex
    const t = String(v).replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, LARGOS[campo] ?? 200);
    // «{{campaign.name}}» sin reemplazar: la plataforma no llenó el parámetro. No es el nombre de nada.
    if (t && !/\{\{?[\w.]+\}?\}/.test(campo === "pagina" || campo === "referente" ? "" : t)) salida[campo] = t;
  }
  return salida;
}

/** Los eventos que el CRM le manda a Meta (los dos primeros son estándar; los otros dos, personalizados). */
export const EVENTOS_META = ["Lead", "LeadCalificado", "LeadCaliente", "Schedule", "Purchase"] as const;
export type NombreEvento = (typeof EVENTOS_META)[number];
