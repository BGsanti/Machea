import { and, eq } from "drizzle-orm";
import { usuarioActual } from "@/auth/sesion";
import { delUsuario, tocaBuscarLogo } from "@/crm/prospeccion/datos";
import { buscarLogo } from "@/crm/prospeccion/logo";
import { bd } from "@/db/cliente";
import { prospectos } from "@/db/esquema";

export const maxDuration = 30;

const nada = () => new Response(null, { status: 404, headers: { "Cache-Control": "private, max-age=86400" } });

/** El logo de una empresa de Prospección. La primera vez se busca en su página y se guarda; después sale de la base. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const u = await usuarioActual();
  if (!u) return new Response(null, { status: 401 });
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return nada();
  const db = await bd();
  const [p] = await db.select({ logo: prospectos.logo, buscado: prospectos.logoBuscadoEn, sitio: prospectos.sitioWeb }).from(prospectos).where(and(eq(prospectos.id, id), delUsuario(u)));
  if (!p) return nada();
  let logo = p.logo;
  if (!logo && tocaBuscarLogo(p.buscado) && p.sitio) {
    logo = await buscarLogo(p.sitio);
    await db.update(prospectos).set({ logo, logoBuscadoEn: new Date() }).where(eq(prospectos.id, id));
  }
  if (!logo) return nada();
  return new Response(Buffer.from(logo, "base64"), { headers: { "Content-Type": "image/webp", "Cache-Control": "private, max-age=604800", "X-Content-Type-Options": "nosniff" } });
}
