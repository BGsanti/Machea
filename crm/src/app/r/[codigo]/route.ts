import { canalPublico, contarClic, esRobot } from "@/crm/canales/datos";
import { conCodigo, urlWhatsapp } from "@/crm/canales/enlaces";

export const dynamic = "force-dynamic";

const RAIZ = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
const CABECERAS = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow" };

/**
 * El enlace corto de un canal (para un QR, la biografía o un volante): cuenta el clic y lleva a su WhatsApp, con el código en
 * el mensaje, o al catálogo de la empresa. El destino sale siempre de la base: nadie puede usarlo para llevar a otro sitio.
 */
export async function GET(req: Request, { params }: { params: Promise<{ codigo: string }> }) {
  const { codigo } = await params;
  const c = await canalPublico(codigo.toLowerCase());
  const destino = c?.whatsapp ? urlWhatsapp(c.whatsapp, c.mensaje, c.codigo) : c?.slug ? conCodigo(`${RAIZ}/c/${c.slug}`, c.codigo) : null;
  if (!c || !destino) return new Response("Este enlace ya no está disponible.", { status: 404, headers: { ...CABECERAS, "Content-Type": "text/plain; charset=utf-8" } });
  if (!esRobot(req.headers.get("user-agent"))) {
    await contarClic(c.empresaId, c.id).catch((e) => console.error("[canales] no se contó un clic:", e instanceof Error ? e.message : e));
  }
  // Ubicación relativa para el catálogo: detrás del rewrite de www.machea.co, la dirección del pedido no es la pública.
  return new Response(null, { status: 302, headers: { ...CABECERAS, Location: destino } });
}
