import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { CAMPO_LLAMADA } from "../formularios/plantillas";
import { JS_VISITA } from "../canales/visita";
import { partirNombre, type EnvioValido, type RespuestaForm } from "../formularios/validar";

/**
 * El paquete para el formulario NATIVO de una empresa (el que ya tiene en su sitio: WordPress, Elementor, Wix, HTML).
 * Lo que llega por aquí entra al CRM de esa empresa como cualquier otro lead, con su autorización guardada.
 *
 * Todo este archivo es puro (sin base de datos) para poder probarlo: la ruta es src/app/api/captar/[slug] y el guardado
 * está en `leadExterno` de ./match.ts.
 */

export const VERSION_AUTORIZACION_EXTERNA = "externo-v1";
export const TEXTO_AUTORIZACION_BASE =
  "a usar mis datos (nombre, celular y correo) para contactarme sobre este proyecto. Puedo pedir que los borren cuando quieras.";

// --- La clave del webhook ------------------------------------------------------------------------------------------
// Un formulario en el navegador se limita por IP. Un webhook (Zapier, Elementor, Make) llega siempre desde la misma IP
// del servicio, así que lleva una clave: sale del slug y de un secreto del servidor, no se guarda en ninguna tabla, y
// quien la tenga puede mandar más leads por hora (pero siempre con el tope diario de la empresa).

const secreto = () => process.env.FORMULARIOS_SECRETO || process.env.AUTH_SECRET || process.env.DATABASE_URL || "machea-formularios-desarrollo";

export function claveDeCaptacion(slug: string): string {
  return createHmac("sha256", secreto()).update(`captacion.${slug}`).digest("hex").slice(0, 32);
}

export function claveValida(slug: string, clave: string | null | undefined): boolean {
  if (!clave) return false;
  const esperada = Buffer.from(claveDeCaptacion(slug));
  const recibida = Buffer.from(clave.trim());
  return recibida.length === esperada.length && timingSafeEqual(recibida, esperada);
}

// --- Lo que llega ----------------------------------------------------------------------------------------------------

const quitarAcentos = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "");

/** Los nombres con que los formularios y las automatizaciones suelen llamar a cada dato, ya sin acentos ni mayúsculas. */
const ALIAS: Record<string, string[]> = {
  nombre: ["nombre", "nombres", "name", "first_name", "firstname", "full_name", "fullname", "nombre_completo", "your-name"],
  apellido: ["apellido", "apellidos", "last_name", "lastname", "surname"],
  telefono: ["telefono", "celular", "movil", "phone", "tel", "whatsapp", "mobile", "phone_number", "your-phone", "your-tel"],
  correo: ["correo", "email", "e-mail", "mail", "correo_electronico", "your-email"],
  mensaje: ["mensaje", "message", "comentario", "comentarios", "consulta", "observaciones", "your-message"],
  interes: ["interes", "proyecto", "project", "inmueble", "property", "producto"],
  fuente: ["fuente", "formulario", "form_name", "formname", "source"],
  pagina: ["pagina", "page", "url", "page_url", "origen_url", "referrer"],
  autoriza: ["autoriza", "autorizo", "consentimiento", "consent", "acepto", "politica", "privacidad", "habeas_data", "tratamiento_datos", "terminos"],
  texto_autorizacion: ["texto_autorizacion", "consent_text"],
  llamar: ["llamar", "llamar_ahora", "quiere_llamada", "call_now", "llamenme"],
  trampa: ["trampa", "website", "sitio_web", "hp", "honeypot"],
};
const CANONICO = new Map(Object.entries(ALIAS).flatMap(([canonico, alias]) => alias.map((a) => [a, canonico] as const)));

/** Convierte lo que mandó el formulario o el webhook (con sus propios nombres) a los nombres de Machea. */
export function normalizarCuerpo(crudo: unknown): Record<string, unknown> {
  if (!crudo || typeof crudo !== "object" || Array.isArray(crudo)) return {};
  const salida: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(crudo as Record<string, unknown>)) {
    const clave = quitarAcentos(k).toLowerCase().trim().replace(/[\s.]+/g, "_");
    const canonico = CANONICO.get(clave);
    if (!canonico || canonico in salida) continue;
    // Un formulario con varios valores de una misma clave (casillas) llega como lista: vale el primero que tenga texto.
    salida[canonico] = Array.isArray(v) ? v.find((x) => typeof x === "string" && x.trim()) ?? v[0] : v;
  }
  return salida;
}

const si = z.preprocess((v) => v === true || (typeof v === "string" && /^(true|on|si|sí|yes|1)$/i.test(v.trim())), z.boolean());
const texto = (max: number) => z.preprocess((v) => (v == null ? undefined : String(v)), z.string().trim().max(max).optional());

export const esquemaExterno = z.object({
  nombre: z.preprocess((v) => (v == null ? "" : String(v)), z.string().trim().min(1).max(120)),
  apellido: texto(120),
  telefono: z.preprocess((v) => (v == null ? "" : String(v)), z.string().trim().min(7).max(30)),
  correo: texto(160),
  mensaje: texto(600),
  interes: texto(160),
  fuente: texto(80),
  pagina: texto(300),
  autoriza: si,
  texto_autorizacion: texto(700),
  llamar: si,
  trampa: texto(200),
});
export type DatosExternos = z.infer<typeof esquemaExterno>;

/** El lead ya validado, en la forma que usa el resto del CRM. `tel` sale de `normalizarTelefono`. */
export function envioDeExterno(d: DatosExternos, tel: { telefono: string; digitos: string }): EnvioValido {
  const partido = d.apellido ? { nombre: d.nombre, apellidos: d.apellido } : partirNombre(d.nombre);
  const respuestas: RespuestaForm[] = [];
  if (d.mensaje) respuestas.push({ clave: "mensaje", etiqueta: "Mensaje", valor: d.mensaje });
  if (d.pagina) respuestas.push({ clave: "pagina", etiqueta: "Página donde lo llenó", valor: d.pagina });
  if (d.llamar) respuestas.push({ clave: CAMPO_LLAMADA, etiqueta: "Quiere que lo llamen ahora", valor: "Sí" });
  return {
    lead: {
      nombre: partido.nombre,
      apellidos: partido.apellidos,
      telefono: tel.telefono,
      email: d.correo || null,
      compania: null,
      cargo: null,
      ciudad: null,
      interes: d.interes || null,
    },
    digitos: tel.digitos,
    respuestas,
  };
}

// --- El script que se pega en el sitio ---------------------------------------------------------------------------------

/** La frase de la casilla de autorización con el nombre de la empresa. */
export const textoDeAutorizacion = (empresa: string) => `Autorizo a ${empresa} y a Machea, su asistente virtual, ${TEXTO_AUTORIZACION_BASE}`;

/**
 * El script que la empresa pega UNA vez en su sitio. Mira los formularios de la página, y cuando alguien envía uno manda
 * una copia a Machea sin tocar lo que el formulario ya hacía (su correo, su CRM, su gracias). Si el formulario no tiene una
 * casilla de autorización de datos, agrega una obligatoria y sin marcar: sin autorización no se manda nada.
 */
export function scriptDeCaptacion(opciones: { urlDestino: string; empresa: string; pixel?: string | null }): string {
  const pixel = opciones.pixel && /^\d{10,20}$/.test(opciones.pixel) ? opciones.pixel : "";
  const cfg = JSON.stringify({ url: opciones.urlDestino, empresa: opciones.empresa, texto: textoDeAutorizacion(opciones.empresa), pixel }).replace(/</g, "\\u003c");
  return `/* Machea · captación de leads de ${opciones.empresa.replace(/[^\p{L}\p{N} .,&-]/gu, "")}. Pega este script una vez en tu sitio. */
${JS_VISITA}(function () {
  "use strict";
  var CFG = ${cfg};
  var yo = document.currentScript;
  if (!yo) return;
  var selector = yo.getAttribute("data-formulario") || "form";
  var fuente = yo.getAttribute("data-fuente") || document.title || "Formulario del sitio";
  var interes = yo.getAttribute("data-proyecto") || "";
  var llamar = yo.getAttribute("data-llamar") === "si";
  var RX = { tel: /tel|cel|whats|phone|movil|m[oó]vil/i, mail: /mail|correo/i, ape: /apellid|last.?name|surname/i, nom: /nombre|name/i, msj: /mensaje|message|comentario|consulta|observ/i, aut: /autoriz|acept|datos|privacid|tratamiento|t[eé]rminos|habeas/i };

  // --- Atribución y píxel de Meta (solo si la empresa conectó su píxel en el CRM y no se pidió data-sin-pixel) -----------
  var PIXEL = yo.getAttribute("data-sin-pixel") === null ? CFG.pixel : "";
  var V = window.MacheaVisita;
  V.leer("v1");
  V.pixel(PIXEL, CFG.empresa);

  function etiquetaDe(el) {
    var t = [el.name, el.id, el.placeholder, el.getAttribute("aria-label")];
    if (el.id) { var l = document.querySelector('label[for="' + el.id.replace(/"/g, "") + '"]'); if (l) t.push(l.textContent); }
    var p = el.closest("label"); if (p) t.push(p.textContent);
    return t.filter(Boolean).join(" ");
  }
  function leer(f) {
    var d = { fuente: fuente, pagina: location.href.slice(0, 300) }, casilla = null;
    var campos = f.querySelectorAll("input, textarea, select");
    for (var i = 0; i < campos.length; i++) {
      var el = campos[i], tipo = (el.type || "").toLowerCase(), e = etiquetaDe(el);
      if (/^(hidden|submit|button|password|file|radio|image|reset)$/.test(tipo) || el.hasAttribute("data-machea-no")) continue;
      if (tipo === "checkbox") { if (RX.aut.test(e)) casilla = el; continue; }
      var v = (el.value || "").trim(); if (!v) continue;
      if (tipo === "tel" || RX.tel.test(e)) { if (!d.telefono) d.telefono = v; }
      else if (tipo === "email" || RX.mail.test(e)) { if (!d.correo) d.correo = v; }
      else if (RX.ape.test(e)) { if (!d.apellido) d.apellido = v; }
      else if (el.tagName === "TEXTAREA" || RX.msj.test(e)) { if (!d.mensaje) d.mensaje = v; }
      else if (RX.nom.test(e)) { if (!d.nombre) d.nombre = v; }
    }
    return { datos: d, casilla: casilla };
  }
  function preparar(f) {
    if (f.getAttribute("data-machea") === "ok" || f.querySelector('input[type="password"]')) return;
    f.setAttribute("data-machea", "ok");
    var ya = leer(f).casilla, propia = null;
    if (!ya) {
      var fila = document.createElement("label");
      fila.style.cssText = "display:flex!important;gap:8px;align-items:flex-start;margin:12px 0;font-size:13px;line-height:1.4;cursor:pointer;width:auto!important";
      propia = document.createElement("input"); propia.type = "checkbox"; propia.required = true; propia.setAttribute("data-machea-no", "1");
      // El sitio puede tener reglas globales para todo input (ancho completo, relleno): la casilla se protege con !important.
      propia.style.cssText = "flex:none!important;display:inline-block!important;width:18px!important;height:18px!important;min-width:18px!important;margin:2px 0 0!important;padding:0!important;box-sizing:border-box!important";
      var tx = document.createElement("span"); tx.textContent = CFG.texto;
      fila.appendChild(propia); fila.appendChild(tx);
      var envio = f.querySelector('[type="submit"], button:not([type])');
      if (envio && envio.parentNode) envio.parentNode.insertBefore(fila, envio); else f.appendChild(fila);
    }
    var ultimo = 0;
    f.addEventListener("submit", function () {
      var ahora = Date.now(); if (ahora - ultimo < 4000) return; ultimo = ahora;
      var r = leer(f), acepto = propia ? propia.checked : !!(r.casilla && r.casilla.checked);
      if (!acepto || !r.datos.telefono || !r.datos.nombre) return; // sin autorización o sin lo mínimo, no se manda nada
      var d = r.datos; d.autoriza = true; d.texto_autorizacion = propia ? CFG.texto : etiquetaDe(r.casilla).slice(0, 700);
      if (interes) d.interes = interes; if (llamar) d.llamar = true;
      // Meta: el mismo id en el píxel del navegador y en el aviso del servidor para que cuente UN solo Lead.
      var visto = V.leer("v1"); for (var k in visto) if (visto[k] && !d[k]) d[k] = visto[k];
      d.event_id = V.id(); V.lead(PIXEL, d.event_id);
      try { fetch(CFG.url, { method: "POST", headers: { "Content-Type": "text/plain;charset=UTF-8" }, body: JSON.stringify(d), keepalive: true, mode: "cors" }).catch(function () {}); } catch (e) {}
    }, true);
  }
  function buscar() { var fs = document.querySelectorAll(selector); for (var i = 0; i < fs.length; i++) if (fs[i].tagName === "FORM") preparar(fs[i]); }
  buscar();
  if (window.MutationObserver) new MutationObserver(buscar).observe(document.documentElement, { childList: true, subtree: true });
})();
`;
}
