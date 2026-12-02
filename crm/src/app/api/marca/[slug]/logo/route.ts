import { logoParaServir } from "@/crm/catalogo/fotos";

export const dynamic = "force-dynamic";

/** El logo de una empresa, por el slug de su catálogo público. Es público: sale en /c/, /p/ y el formulario de match. */
export async function GET(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const logo = await logoParaServir(slug);
  if (!logo) return new Response("No encontrado.", { status: 404 });
  return new Response(logo.datos as BodyInit, {
    headers: { "Content-Type": logo.tipo, "Cache-Control": "public, max-age=300", "X-Content-Type-Options": "nosniff" },
  });
}
