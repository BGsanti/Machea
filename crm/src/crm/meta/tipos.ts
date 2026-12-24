/** Lo que la página de la empresa le cuenta al CRM de dónde vino el lead (lo manda el script, src/crm/quiz/captacion.ts). */
export const CAMPOS_ATRIBUCION = ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term", "fbclid", "fbp", "fbc", "event_id", "pagina", "referente", "agente"] as const;
export type Atribucion = Partial<Record<(typeof CAMPOS_ATRIBUCION)[number], string>>;

/** Deja solo los campos conocidos, como texto corto y sin caracteres de control: viene del navegador de un desconocido. */
export function limpiarAtribucion(crudo: unknown): Atribucion {
  const salida: Atribucion = {};
  if (!crudo || typeof crudo !== "object") return salida;
  for (const campo of CAMPOS_ATRIBUCION) {
    const v = (crudo as Record<string, unknown>)[campo];
    if (typeof v !== "string") continue;
    // eslint-disable-next-line no-control-regex
    const t = v.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, campo === "pagina" || campo === "referente" || campo === "agente" ? 500 : 200);
    if (t) salida[campo] = t;
  }
  return salida;
}

/** Los eventos que el CRM le manda a Meta (los dos primeros son estándar; los otros dos, personalizados). */
export const EVENTOS_META = ["Lead", "LeadCalificado", "LeadCaliente", "Schedule", "Purchase"] as const;
export type NombreEvento = (typeof EVENTOS_META)[number];
