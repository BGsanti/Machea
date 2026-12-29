import { urlApi } from "../servidor/agentes";

/** Los correos del contrato salen por el backend de Machea (backend/api/contrato.py), que es quien tiene el servicio de correo. */
export type CorreoContrato = { tipo: "codigo"; correo: string; empresa: string; codigo: string } | { tipo: "firmado"; correo: string; empresa: string; contratoId: string; huella: string };

const PLAZO_MS = 15_000; // el backend manda el correo antes de responder

/** true solo si el correo salió. En desarrollo, sin secreto, el código se escribe en la consola del servidor. */
export async function enviarCorreo(c: CorreoContrato, llamar: typeof fetch = fetch): Promise<boolean> {
  const secreto = (process.env.AGENTES_CRM_SECRET ?? "").trim();
  if (secreto.length < 24) {
    if (process.env.NODE_ENV !== "development") return false;
    if (c.tipo === "codigo") console.info(`[contrato] código de prueba: ${c.codigo}`);
    return true;
  }
  try {
    const r = await llamar(`${urlApi()}/api/contrato/correo`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-machea-secreto": secreto },
      body: JSON.stringify(c),
      signal: AbortSignal.timeout(PLAZO_MS),
      cache: "no-store",
    });
    return r.ok;
  } catch {
    return false;
  }
}
