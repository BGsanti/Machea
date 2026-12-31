import { and, eq } from "drizzle-orm";
import { JS_VISITA } from "@/crm/canales/visita";
import { bd } from "@/db/cliente";
import { empresaFuentes, metaConexiones } from "@/db/esquema";

export const dynamic = "force-dynamic";

/**
 * El píxel de Machea en su propia portada (frontend/src/landing/landing.js). Sale de la conexión de la empresa interna en este
 * mismo CRM: mientras Machea no conecte su píxel (y confirme su aviso de privacidad), esto no trae nada y nadie es medido.
 */
export async function GET() {
  const db = await bd();
  const [c] = await db
    .select({ pixel: metaConexiones.pixelId })
    .from(metaConexiones)
    .innerJoin(empresaFuentes, and(eq(empresaFuentes.empresaId, metaConexiones.empresaId), eq(empresaFuentes.tipo, "interna"), eq(empresaFuentes.slug, "machea")))
    .where(eq(metaConexiones.activo, true))
    .limit(1)
    .catch(() => []);
  const js = c && /^\d{10,20}$/.test(c.pixel) ? `${JS_VISITA}(function (v) { v.numero = "${c.pixel}"; v.leer("machea"); v.pixel(v.numero); })(window.MacheaVisita);\n` : "/* Sin píxel. */\n";
  return new Response(js, { headers: { "Content-Type": "text/javascript; charset=utf-8", "Cache-Control": "public, max-age=300, s-maxage=300", "X-Content-Type-Options": "nosniff" } });
}
