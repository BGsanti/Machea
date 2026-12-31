import { JS_VISITA } from "@/crm/canales/visita";
import { scriptDelSitio } from "@/crm/meta/sitio";

/**
 * De dónde viene la visita y el píxel de la empresa, para las páginas públicas (/f, /p y /c). Es igual para todas.
 * Con ?sitio=machea (la portada de machea.co) además arranca con el píxel de la empresa de Machea.
 */
export async function GET(peticion: Request) {
  const esMachea = new URL(peticion.url).searchParams.get("sitio") === "machea";
  // Si la base falla, la portada igual recibe el script: sin píxel, pero sin errores.
  const extra = esMachea
    ? await scriptDelSitio().catch((e) => {
        console.error("[meta] no se pudo leer el píxel del sitio", e instanceof Error ? e.message : e);
        return "";
      })
    : "";
  return new Response(JS_VISITA + extra, {
    headers: { "Content-Type": "text/javascript; charset=utf-8", "Cache-Control": `public, max-age=${esMachea ? 300 : 3600}`, "X-Content-Type-Options": "nosniff" },
  });
}
