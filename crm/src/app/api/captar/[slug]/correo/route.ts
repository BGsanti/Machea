import { avisoPorCorreo } from "@/crm/canales/portal";
import { claveValida } from "@/crm/quiz/captacion";

export const dynamic = "force-dynamic";

const json = (status: number, datos: unknown) => Response.json(datos, { status, headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });

/** Los avisos de los portales, reenviados desde el correo de la empresa (canales/portal.ts). Siempre con la clave de la empresa. */
export async function POST(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const clave = new URL(req.url).searchParams.get("clave") ?? req.headers.get("x-machea-clave");
  if (!claveValida(slug, clave)) return json(401, { detail: "La clave no es válida." });
  const texto = await req.text();
  if (texto.length > 120_000) return json(413, { detail: "El correo es demasiado grande." });
  let cuerpo: unknown;
  try {
    cuerpo = JSON.parse(texto);
  } catch {
    return json(400, { detail: "El envío no es JSON." });
  }
  try {
    const r = await avisoPorCorreo(slug, cuerpo);
    return r.ok ? json(200, { ok: true, nuevo: r.nuevo }) : json(r.estado, { detail: r.error });
  } catch (e) {
    console.error("[canales] error con un correo:", e);
    return json(500, { detail: "Algo falló. Intenta de nuevo en un momento." });
  }
}
