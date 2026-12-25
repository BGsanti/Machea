import { JS_VISITA } from "@/crm/canales/visita";

/** De dónde viene la visita y el píxel de la empresa, para las páginas públicas (/f, /p y /c). Es igual para todas. */
export function GET() {
  return new Response(JS_VISITA, { headers: { "Content-Type": "text/javascript; charset=utf-8", "Cache-Control": "public, max-age=3600", "X-Content-Type-Options": "nosniff" } });
}
