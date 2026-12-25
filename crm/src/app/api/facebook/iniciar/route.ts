import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { usuarioActual } from "@/auth/sesion";
import { puede } from "@/auth/permisos";
import { raizPublica } from "@/crm/conexiones/raiz";
import { COOKIE_FACEBOOK, nuevoEstado, regresoFacebook, rutaCookie } from "@/crm/facebook/estado";
import { appDeFacebook, urlDeFacebook } from "@/crm/facebook/graph";

export const dynamic = "force-dynamic";

/** El botón «Conectar Facebook»: lleva a la pantalla de Facebook donde la persona elige sus páginas. */
export async function GET() {
  const u = await usuarioActual();
  const app = appDeFacebook();
  // Sin sesión también va a Conexiones: esa página lleva al inicio de sesión. (redirect no agrega el basePath en una ruta.)
  if (!app || !u || !puede(u.rol, "importar")) redirect(`${raizPublica()}/conexiones`);
  const { estado, secreto } = nuevoEstado(u.id);
  (await cookies()).set(COOKIE_FACEBOOK, secreto, { httpOnly: true, sameSite: "lax", secure: regresoFacebook().startsWith("https:"), path: rutaCookie(), maxAge: 600 });
  redirect(urlDeFacebook(app, regresoFacebook(), estado));
}
