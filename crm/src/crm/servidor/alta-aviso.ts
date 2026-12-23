/**
 * Avisa al equipo de Machea cuando una empresa hace su parte del alta (envía su número o marca un paso como hecho),
 * para que lo revise sin tener que abrir cada cuenta. Es un webhook que el equipo configura (ALTA_AVISO_URL): un POST con
 * {"text": "..."}, que entienden Slack y Discord-compatibles y cualquier automatización. Sin la variable no hace nada.
 * Nunca lanza ni demora a la empresa: si falla, el paso queda guardado igual y se ve en su panel.
 */

const PLAZO_MS = 3000;

export function urlAviso(): string | null {
  const u = (process.env.ALTA_AVISO_URL ?? "").trim();
  return /^https:\/\//i.test(u) ? u : null;
}

export async function avisarAlEquipo(texto: string, llamar: typeof fetch = fetch): Promise<boolean> {
  const url = urlAviso();
  if (!url) return false;
  try {
    const r = await llamar(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ text: texto.slice(0, 500) }),
      signal: AbortSignal.timeout(PLAZO_MS),
      cache: "no-store",
    });
    return r.ok;
  } catch {
    return false;
  }
}

/** El texto del aviso: qué empresa, qué paso y, si lo hay, el valor (el número). Una sola línea. */
export function textoAviso(empresa: string, titulo: string, valor?: string): string {
  const limpio = (s: string) => s.replace(/\s+/g, " ").trim();
  return `Alta en el CRM: ${limpio(empresa) || "una empresa"} avisó «${limpio(titulo)}»${valor ? ` · ${limpio(valor)}` : ""}. Revísalo en su Puesta en marcha.`;
}
