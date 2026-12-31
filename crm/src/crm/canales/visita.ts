import type { Atribucion } from "../meta/tipos";

/**
 * Lo que corre en el navegador de quien visita un formulario: recuerda de qué anuncio vino (30 días) y maneja el píxel de la
 * empresa. Es UN solo código para los tres sitios donde hay formularios: las páginas del CRM (/f, /p, /c, por la ruta
 * /api/visita.js), el match (/experiencia, dentro de formulario.js) y el sitio de la empresa (quiz/captacion.ts).
 *
 * `clave` separa a las empresas: todas comparten machea.co, y el anuncio de una no puede quedar como origen de un lead de otra.
 */
export const JS_VISITA = `(function (w, d) {
  if (w.MacheaVisita) return;
  var CAMPOS = ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term", "mc", "campaign_id", "adset_id", "ad_id", "placement", "fbclid", "gclid", "gbraid", "wbraid", "ttclid"];
  var DIAS30 = 30 * 86400000;
  function galleta(n) { var p = d.cookie.split("; "); for (var i = 0; i < p.length; i++) { var kv = p[i].split("="); if (kv[0] === n) { try { return decodeURIComponent(kv.slice(1).join("=")); } catch (e) { return ""; } } } return ""; }
  function guardado(llave) { try { var a = JSON.parse(w.localStorage.getItem(llave) || "{}") || {}; return a.t && Date.now() - a.t < DIAS30 ? a : {}; } catch (e) { return {}; } }
  var memoria = {};
  function leer(clave) {
    var llave = "machea_atrib_" + clave, a = memoria[llave] || guardado(llave), q = {}, hay = false;
    try { var u = new URLSearchParams(w.location.search); CAMPOS.forEach(function (k) { var v = u.get(k); if (v) { q[k] = v.slice(0, 500); hay = true; } }); } catch (e) {}
    // Un enlace con parámetros es una llegada nueva y reemplaza la anterior entera: mezclar dos campañas daría una que no existe.
    if (hay && !(a.u === w.location.search)) { q.t = Date.now(); q.u = w.location.search; q.referente = (d.referrer || "").slice(0, 500); if (q.fbclid) q.fbc = "fb.1." + q.t + "." + q.fbclid; a = q; }
    else if (!a.t) { a = { t: Date.now(), referente: (d.referrer || "").slice(0, 500) }; }
    memoria[llave] = a;
    try { w.localStorage.setItem(llave, JSON.stringify(a)); } catch (e) {}
    var s = {}; for (var k in a) if (k !== "t" && k !== "u" && a[k]) s[k] = a[k];
    var fbp = galleta("_fbp"); if (fbp) s.fbp = fbp;
    // En el sitio propio de la empresa (clave «v1») sirve la cookie que ya puso su píxel. En machea.co podría ser del anuncio de otra.
    if (clave === "v1") { var fbc = galleta("_fbc"); if (fbc) s.fbc = fbc; }
    s.pagina = (w.location.origin + w.location.pathname).slice(0, 300);
    return s;
  }
  function id() { try { if (w.crypto && w.crypto.randomUUID) return w.crypto.randomUUID(); } catch (e) {} return "m" + Date.now().toString(36) + Math.random().toString(36).slice(2, 10); }
  /* Un toque en un enlace de WhatsApp o de teléfono es «Contact». Solo con el píxel que puso Machea: si el sitio ya tenía el suyo, puede estar contándolos. */
  function contactos(p) {
    var ultimo = 0;
    d.addEventListener("click", function (e) {
      var a = e.target && e.target.closest ? e.target.closest("a[href]") : null, h = a ? a.getAttribute("href") : "";
      if (!/^(tel:|whatsapp:|https?:\\/\\/(wa\\.me|(api|web)\\.whatsapp\\.com)\\/)/i.test(h) || Date.now() - ultimo < 3000) return;
      ultimo = Date.now();
      try { w.fbq("trackSingle", p, "Contact"); } catch (x) {}
    }, true);
  }
  function pixel(p) {
    if (!/^\\d{10,20}$/.test(p || "")) return;
    try {
      if (!w.fbq) {
        !function (f, b, e, v, n, t, s) { if (f.fbq) return; n = f.fbq = function () { n.callMethod ? n.callMethod.apply(n, arguments) : n.queue.push(arguments); }; if (!f._fbq) f._fbq = n; n.push = n; n.loaded = !0; n.version = "2.0"; n.queue = []; t = b.createElement(e); t.async = !0; t.src = v; s = b.getElementsByTagName(e)[0]; s.parentNode.insertBefore(t, s); }(w, d, "script", "https://connect.facebook.net/en_US/fbevents.js");
      }
      var ya = false;
      try { var ps = (w.fbq.getState && w.fbq.getState().pixels) || []; for (var i = 0; i < ps.length; i++) if (String(ps[i].id) === p) ya = true; } catch (e) {}
      if (!ya && !(memoria.pixeles || {})[p]) { (memoria.pixeles = memoria.pixeles || {})[p] = 1; w.fbq("init", p); w.fbq("trackSingle", p, "PageView"); contactos(p); }
    } catch (e) {}
  }
  /* Qué proyecto miró: sirve para volver a mostrarle el anuncio de ese mismo proyecto. */
  function vio(p, id, nombre) { if (p && w.fbq) { try { w.fbq("trackSingle", p, "ViewContent", { content_ids: [id], content_name: nombre, content_type: "product" }); } catch (e) {} } }
  /* El mismo id va en el aviso del servidor: Meta los une y cuenta UN solo Lead. */
  function lead(p, evento) { if (p && w.fbq) { try { w.fbq("trackSingle", p, "Lead", {}, { eventID: evento }); } catch (e) {} } }
  w.MacheaVisita = { leer: leer, id: id, pixel: pixel, vio: vio, lead: lead };
})(window, document);
`;

export interface MacheaVisita {
  leer(clave: string): Atribucion;
  id(): string;
  pixel(pixelId: string | null): void;
  vio(pixelId: string | null, id: string, nombre: string): void;
  lead(pixelId: string | null, eventoId: string): void;
}
