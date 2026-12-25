import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { usuarioActual } from "@/auth/sesion";
import { puede } from "@/auth/permisos";
import { raizPublica } from "@/crm/conexiones/raiz";
import { guardarPaginas, reintentarYa } from "@/crm/facebook/datos";
import { COOKIE_FACEBOOK, estadoValido, regresoFacebook, rutaCookie } from "@/crm/facebook/estado";
import { appDeFacebook, paginasDelCodigo } from "@/crm/facebook/graph";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** La persona vuelve de Facebook. El resultado se cuenta en la pantalla Conexiones con un código corto, nunca con texto de la dirección. */
export async function GET(req: Request) {
  const u = await usuarioActual();
  const q = new URL(req.url).searchParams;
  const galletas = await cookies();
  const secreto = galletas.get(COOKIE_FACEBOOK)?.value ?? "";
  galletas.delete({ name: COOKIE_FACEBOOK, path: rutaCookie() });
  const app = appDeFacebook();
  const fin = (r: string) => redirect(`${raizPublica()}/conexiones?facebook=${r}`);
  if (!app || !u || !puede(u.rol, "importar")) return fin("no");
  if (!estadoValido(q.get("state") ?? "", secreto, u.id)) return fin("vencio");
  const codigo = q.get("code");
  if (!codigo) return fin("cancelo");
  let resultado: string;
  try {
    const paginas = await paginasDelCodigo(app, codigo, regresoFacebook());
    const r = await guardarPaginas(u.empresaId, u.id, paginas);
    await reintentarYa(u.empresaId);
    resultado = !paginas.length ? "sin-paginas" : !r.guardadas ? "ocupada" : r.encendida ? "lista" : "elegir";
  } catch (e) {
    console.error("[facebook] volver:", e instanceof Error ? e.message : e);
    resultado = "fallo";
  }
  return fin(resultado);
}
