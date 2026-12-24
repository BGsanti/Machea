/**
 * Avisa al backend de Machea que una empresa terminó su bienvenida, para que le cree sus agentes de voz y de texto en
 * Dapta (backend/api/agentes_crm.py). El backend decide si hay que crearlos (AGENTES_AUTO) y no repite: pedirlo dos veces
 * es seguro. Nunca lanza ni demora la bienvenida: si falla, la empresa entra igual y el backend deja el motivo en su actividad.
 *
 * Variables del CRM: AGENTES_CRM_SECRET (el mismo de Render, 24+ caracteres) y, opcional, MACHEA_API_URL.
 */

const PLAZO_MS = 4000;

export function urlApi(): string {
  return (process.env.MACHEA_API_URL ?? "https://machea-api.onrender.com").replace(/\/+$/, "");
}

export interface PedidoAgentes {
  cuentaId: string;
  nombre: string;
  sitio?: string | null;
  ciudad?: string | null;
}

/** true si el backend aceptó el pedido (incluye «apagado»); false si no se pidió o falló. */
export async function pedirAgentes(p: PedidoAgentes, llamar: typeof fetch = fetch): Promise<boolean> {
  const secreto = (process.env.AGENTES_CRM_SECRET ?? "").trim();
  if (secreto.length < 24) return false;
  try {
    const r = await llamar(`${urlApi()}/api/agentes/aprovisionar`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-machea-secreto": secreto },
      body: JSON.stringify({ cuentaId: p.cuentaId, nombre: p.nombre, sitio: p.sitio ?? "", ciudad: p.ciudad ?? "" }),
      signal: AbortSignal.timeout(PLAZO_MS),
      cache: "no-store",
    });
    return r.ok;
  } catch {
    return false;
  }
}
