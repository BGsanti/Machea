import { and, eq } from "drizzle-orm";
import { bd } from "@/db/cliente";
import { empresaFuentes } from "@/db/esquema";
import { pixelPublico } from "./conexion";

/**
 * Lo que machea.co le añade al script de visita: recordar de qué anuncio vino quien llega, encender el píxel de Machea y
 * sumar la atribución a la solicitud de demo. Envuelve `fetch` en vez de tocar la portada, que está compilada y minificada:
 * solo mira la solicitud de demo y la inscripción al webinar.
 */
export function codigoDelSitio(pixel: string | null): string {
  const encender = pixel && /^\d{10,20}$/.test(pixel) ? `V.sitio = "${pixel}"; V.pixel(V.sitio, "Machea");` : "";
  return `
;(function (w, V) {
  if (!V) return;
  V.leer("machea");
  ${encender}
  var pedir = w.fetch;
  if (!pedir) return;
  w.fetch = function (url, o) {
    var demo = String(url).indexOf("/rest/v1/rpc/solicitar_demo") >= 0, webinar = String(url).indexOf("/api/webinar/inscripcion") >= 0;
    if (!demo && !webinar) return pedir.apply(w, arguments);
    var id = V.id();
    if (demo) try {
      var cuerpo = JSON.parse(o.body), a = V.leer("machea");
      a.event_id = id;
      a.agente = w.navigator.userAgent;
      cuerpo.p_origen = Object.assign({}, cuerpo.p_origen, { atribucion: a });
      o = Object.assign({}, o, { body: JSON.stringify(cuerpo) });
    } catch (e) {}
    return pedir.call(w, url, o).then(function (r) { if (r.ok) V.lead(V.sitio, id); return r; });
  };
})(window, window.MacheaVisita);
`;
}

/** El script anterior con el píxel de la empresa de Machea (la de la fuente «interna»), si ya lo conectó en el CRM. */
export async function scriptDelSitio(): Promise<string> {
  const db = await bd();
  const [f] = await db.select({ empresaId: empresaFuentes.empresaId }).from(empresaFuentes).where(and(eq(empresaFuentes.tipo, "interna"), eq(empresaFuentes.slug, "machea"))).limit(1);
  return codigoDelSitio(f ? await pixelPublico(f.empresaId) : null);
}
