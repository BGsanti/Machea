import { usuarioActual } from "@/auth/sesion";
import { fotoParaServir } from "@/crm/catalogo/fotos";

export const dynamic = "force-dynamic";

/**
 * Una foto de un proyecto. La de un proyecto activo es pública (sale en /c/ y /p/) y se puede guardar en caché: su id
 * nunca cambia de contenido. La de uno inactivo solo la ve su empresa, sin caché compartida.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const usuario = await usuarioActual().catch(() => null);
  const foto = await fotoParaServir(id, usuario?.empresaId ?? null);
  if (!foto) return new Response("No encontrada.", { status: 404 });
  return new Response(foto.datos as BodyInit, {
    headers: {
      "Content-Type": foto.tipo,
      "Cache-Control": foto.publica ? "public, max-age=86400, immutable" : "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
