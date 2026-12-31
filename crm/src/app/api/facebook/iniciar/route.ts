import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { usuarioActual } from "@/auth/sesion";
import { puede } from "@/auth/permisos";
import { raizPublica } from "@/crm/conexiones/raiz";
import { COOKIE_FACEBOOK, nuevoEstado, regresoFacebook, rutaCookie } from "@/crm/facebook/estado";
import { appDeFacebook, appDePixel, urlDeFacebook } from "@/crm/facebook/graph";

export const dynamic = "force-dynamic";

/** Los botones «Conectar Facebook»: el de Conexiones (elegir páginas) y el de Meta (`?para=pixel`, elegir o crear el píxel). */
export async function GET(req: Request) {
  const u = await usuarioActual();
  const pixel = new URL(req.url).searchParams.get("para") === "pixel";
  const app = pixel ? appDePixel() : appDeFacebook();
  // Sin sesión también va a Conexiones: esa página lleva al inicio de sesión. (redirect no agrega el basePath en una ruta.)
  if (!app || !u || !puede(u.rol, pixel ? "configurar" : "importar")) redirect(`${raizPublica()}${pixel ? "/canales/meta" : "/conexiones"}`);
  const { estado, secreto } = nuevoEstado(u.id, Date.now(), pixel ? "pixel" : "paginas");
  (await cookies()).set(COOKIE_FACEBOOK, secreto, { httpOnly: true, sameSite: "lax", secure: regresoFacebook().startsWith("https:"), path: rutaCookie(), maxAge: 600 });
  redirect(urlDeFacebook(app, regresoFacebook(), estado));
}
