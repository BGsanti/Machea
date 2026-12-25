import { exigirUrlPublica } from "../servidor/red";

/** Lo que salió mal con el otro CRM, dicho para la persona. `clave`: hay que cambiarla; `espera`: se intenta después. */
export class ErrorExterno extends Error {
  constructor(
    mensaje: string,
    public tipo: "clave" | "espera" | "otro" = "otro",
  ) {
    super(mensaje);
    this.name = "ErrorExterno";
  }
}
export const esErrorExterno = (e: unknown): e is ErrorExterno => e instanceof Error && e.name === "ErrorExterno";

export interface Pedido {
  metodo?: "GET" | "POST";
  cabeceras?: Record<string, string>;
  json?: unknown;
  formulario?: Record<string, string>;
}
export type Pedir = (url: string, p?: Pedido) => Promise<unknown>;

const PLAZO_MS = 15_000;
const MAX_CUERPO = 12 * 1024 * 1024;

/**
 * Una llamada al CRM de `nombre`. Solo https a servidores públicos, sin seguir redirecciones (llevaría la clave a otro sitio) y
 * con plazo. Los errores nunca repiten la dirección: en Bitrix24 y Wasi la clave va dentro de ella o del cuerpo.
 */
export const crearPedir = (nombre: string): Pedir =>
  async function pedir(url, p = {}) {
    try {
      await exigirUrlPublica(url);
    } catch {
      // «Espera» y no «clave»: una falla de DNS de un minuto no debe apagar una conexión que estaba bien.
      throw new ErrorExterno(`No pudimos llegar a ${nombre}. Si la dirección está bien, intenta de nuevo en unos minutos.`, "espera");
    }
    let r: Response;
    let texto: string;
    try {
      r = await fetch(url, {
        method: p.metodo ?? (p.json || p.formulario ? "POST" : "GET"),
        headers: { accept: "application/json", ...(p.json ? { "content-type": "application/json" } : {}), ...p.cabeceras },
        ...(p.json ? { body: JSON.stringify(p.json) } : p.formulario ? { body: new URLSearchParams(p.formulario) } : {}),
        redirect: "manual",
        cache: "no-store",
        signal: AbortSignal.timeout(PLAZO_MS),
      });
      texto = r.status === 204 ? "" : await r.text();
    } catch {
      throw new ErrorExterno(`${nombre} no respondió. Lo intentamos de nuevo más tarde.`, "espera");
    }
    if (r.status === 401 || r.status === 403) throw new ErrorExterno(`${nombre} no aceptó la clave. Revisa que esté completa, vigente y con permiso para leer contactos.`, "clave");
    // Kommo responde 402 cuando la cuenta no existe o está vencida.
    if (r.status === 404 || r.status === 402) throw new ErrorExterno(`${nombre} no encontró esa cuenta. Revisa los datos.`, "clave");
    if (r.status === 429) throw new ErrorExterno(`${nombre} pidió ir más despacio. Seguimos en unos minutos.`, "espera");
    if (r.status >= 500) throw new ErrorExterno(`${nombre} tiene un problema en este momento. Lo intentamos más tarde.`, "espera");
    if (!r.ok) throw new ErrorExterno(`${nombre} rechazó el pedido (código ${r.status}). Revisa los datos.`);
    if (!texto) return null;
    if (texto.length > MAX_CUERPO) throw new ErrorExterno(`${nombre} respondió algo demasiado grande.`);
    try {
      return JSON.parse(texto);
    } catch {
      throw new ErrorExterno(`${nombre} respondió algo que no entendimos.`, "espera");
    }
  };
