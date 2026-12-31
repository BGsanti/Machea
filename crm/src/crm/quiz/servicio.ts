/**
 * El CRM hablando con el backend de Machea como servicio (backend/api/servicio.py): el match del modelo y la llamada
 * de Manuela. Servidor a servidor: el secreto (MACHEA_SERVICIO_SECRETO) nunca baja al navegador.
 *
 * Variables: MACHEA_API_URL (p. ej. https://machea-api.onrender.com) y MACHEA_SERVICIO_SECRETO (32+ caracteres, el
 * mismo en Render). Sin ellas el servicio no está disponible: el quiz cae a su motor local y la llamada no se pide.
 */

export const CABECERA_SECRETO = "x-machea-servicio";
const LARGO_MINIMO_SECRETO = 32;
// Render gratis duerme: el primer pedido tarda en despertarlo. Más que esto y el quiz ya cayó a su motor local.
const ESPERA_MS = 25_000;

export class ServicioNoDisponible extends Error {}

export interface RespuestaServicio<T> {
  status: number;
  datos: T;
}

type Fetch = typeof fetch;
let fetchDelServicio: Fetch = (...a) => fetch(...a);

/** Solo para las pruebas: cambia el fetch con el que se habla con el backend. */
export function usarFetchDelServicio(f: Fetch | null): void {
  fetchDelServicio = f ?? ((...a) => fetch(...a));
}

function configuracion(): { url: string; secreto: string } | null {
  const url = (process.env.MACHEA_API_URL ?? "").replace(/\/+$/, "");
  const secreto = process.env.MACHEA_SERVICIO_SECRETO ?? "";
  if (!/^https?:\/\//.test(url) || secreto.length < LARGO_MINIMO_SECRETO) return null;
  return { url, secreto };
}

export function servicioDisponible(): boolean {
  return configuracion() !== null;
}

/** POST al servicio. Devuelve el status y el JSON tal cual; lanza ServicioNoDisponible si no hay con quién hablar. */
export async function pedirAlServicio<T>(ruta: "/recomendar" | "/llamar" | "/reactivar", cuerpo: unknown): Promise<RespuestaServicio<T>> {
  const c = configuracion();
  if (!c) throw new ServicioNoDisponible("MACHEA_API_URL o MACHEA_SERVICIO_SECRETO sin configurar");
  let r: Response;
  try {
    r = await fetchDelServicio(`${c.url}/api/servicio${ruta}`, {
      method: "POST",
      headers: { "content-type": "application/json", [CABECERA_SECRETO]: c.secreto },
      body: JSON.stringify(cuerpo),
      signal: AbortSignal.timeout(ESPERA_MS),
      cache: "no-store",
    });
  } catch (e) {
    throw new ServicioNoDisponible(`el backend no respondió: ${e instanceof Error ? e.message : String(e)}`);
  }
  const texto = await r.text();
  let datos: unknown = null;
  try {
    datos = texto ? JSON.parse(texto) : null;
  } catch {
    throw new ServicioNoDisponible(`el backend respondió algo que no es JSON (${r.status})`);
  }
  if (r.status === 401 || r.status === 503) throw new ServicioNoDisponible(`el backend rechazó el pedido (${r.status})`);
  return { status: r.status, datos: datos as T };
}
