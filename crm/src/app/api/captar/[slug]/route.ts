import { claveValida } from "@/crm/quiz/captacion";
import { ipDe } from "@/crm/quiz/http";
import { leadExterno } from "@/crm/quiz/match";

export const dynamic = "force-dynamic";

const MAX_CUERPO = 16_000;
// El formulario vive en el sitio de la empresa, no en machea.co: por diseño lo puede llamar cualquier origen. No lleva
// cookies ni sesión; lo protegen la autorización obligatoria, los topes y la clave del webhook.
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, X-Machea-Clave",
  "Access-Control-Max-Age": "86400",
};
const json = (status: number, datos: unknown) =>
  Response.json(datos, { status, headers: { ...CORS, "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });

export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS });
}

/**
 * Recibe un lead del formulario nativo de una empresa: JSON, texto con JSON (el script lo manda así para no pedir
 * «preflight») o un formulario clásico (`application/x-www-form-urlencoded`), que es lo que mandan los webhooks.
 * Webhook con clave: `?clave=…` o la cabecera `X-Machea-Clave`. Con `&canal=<código>` todo lo que llegue queda en ese canal.
 */
export async function POST(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const texto = await req.text();
  if (texto.length > MAX_CUERPO) return json(413, { detail: "El envío es demasiado grande." });
  let crudo: unknown;
  try {
    crudo = texto.trim().startsWith("{") ? JSON.parse(texto) : Object.fromEntries(new URLSearchParams(texto));
  } catch {
    return json(400, { detail: "El envío no se pudo leer." });
  }
  const q = new URL(req.url).searchParams;
  const clave = q.get("clave") ?? req.headers.get("x-machea-clave");
  try {
    const r = await leadExterno(slug, crudo, ipDe(req), claveValida(slug, clave), req.headers.get("user-agent"), q.get("canal"));
    return json(r.status, r.datos);
  } catch (e) {
    console.error("[captacion] error inesperado:", e);
    return json(500, { detail: "Algo falló. Intenta de nuevo en un momento." });
  }
}
