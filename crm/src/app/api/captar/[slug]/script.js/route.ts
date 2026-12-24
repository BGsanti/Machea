import { eq } from "drizzle-orm";
import { bd } from "@/db/cliente";
import { configuracion } from "@/db/esquema";
import { esSlug } from "@/crm/catalogo/publico";
import { pixelPublico } from "@/crm/meta/conexion";
import { scriptDeCaptacion } from "@/crm/quiz/captacion";

export const dynamic = "force-dynamic";

/** El script de captación de una empresa: se pega una vez en su sitio (el panel Formularios lo muestra listo para copiar). */
export async function GET(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const cabeceras = { "Content-Type": "text/javascript; charset=utf-8", "Cache-Control": "public, max-age=300", "X-Content-Type-Options": "nosniff", "Access-Control-Allow-Origin": "*" };
  if (!esSlug(slug)) return new Response("/* Este formulario no existe. */\n", { status: 404, headers: cabeceras });
  const db = await bd();
  const [c] = await db.select({ nombre: configuracion.nombreEmpresa, empresaId: configuracion.empresaId }).from(configuracion).where(eq(configuracion.catalogoSlug, slug));
  if (!c) return new Response("/* Este formulario no existe. */\n", { status: 404, headers: cabeceras });
  // La dirección sale de cómo llegó este pedido (www.machea.co/crm/... por el rewrite), no de lo que diga el navegador.
  const url = new URL(req.url);
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? url.host;
  const proto = req.headers.get("x-forwarded-proto") ?? url.protocol.replace(":", "");
  const base = `${proto}://${host}${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}`;
  return new Response(scriptDeCaptacion({ urlDestino: `${base}/api/captar/${slug}`, empresa: c.nombre, pixel: await pixelPublico(c.empresaId) }), { headers: cabeceras });
}
