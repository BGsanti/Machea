import type { Respuesta } from "./match";

/**
 * Lo común de las rutas públicas del quiz (src/app/api/quiz/[slug]/...): cuerpo JSON con tope, IP de la persona y
 * solo pedidos desde el propio sitio. En producción el quiz y el CRM comparten origen (www.machea.co y /crm por el
 * rewrite de frontend/vercel.json); un formulario de otro sitio no puede pedir matches ni llamadas a nombre de nadie.
 */

const MAX_CUERPO = 64_000;

const hostDe = (valor: string) => {
  try {
    return new URL(valor.includes("://") ? valor : `https://${valor}`).host.toLowerCase();
  } catch {
    return "";
  }
};

export function origenPermitido(req: Request): boolean {
  const origen = req.headers.get("origin");
  if (!origen) return true; // mismo origen sin Origin (GET) o un cliente que no es navegador: lo frenan los topes
  const host = hostDe(origen);
  const propios = [
    req.headers.get("x-forwarded-host") ?? "",
    req.headers.get("host") ?? "",
    process.env.MACHEA_FRONT_URL ?? "",
    ...(process.env.CRM_ORIGENES ?? "").split(","),
  ]
    .map((x) => x.trim())
    .filter(Boolean)
    .map(hostDe);
  return Boolean(host) && propios.includes(host);
}

export function ipDe(req: Request): string {
  return (req.headers.get("x-forwarded-for") ?? req.headers.get("x-real-ip") ?? "desconocida").split(",")[0]!.trim();
}

const json = (status: number, datos: unknown) =>
  Response.json(datos, { status, headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });

/** Lee el cuerpo, revisa el origen y responde lo que diga `fn` como JSON. */
export async function manejar(req: Request, fn: (cuerpo: unknown, ip: string) => Promise<Respuesta>): Promise<Response> {
  if (!origenPermitido(req)) return json(403, { detail: "Origen no permitido." });
  const texto = await req.text();
  if (texto.length > MAX_CUERPO) return json(413, { detail: "El envío es demasiado grande." });
  let cuerpo: unknown;
  try {
    cuerpo = JSON.parse(texto);
  } catch {
    return json(400, { detail: "El envío no es JSON." });
  }
  try {
    const r = await fn(cuerpo, ipDe(req));
    return json(r.status, r.datos);
  } catch (e) {
    console.error("[quiz] error inesperado:", e);
    return json(500, { detail: "Algo falló. Intenta de nuevo en un momento." });
  }
}
