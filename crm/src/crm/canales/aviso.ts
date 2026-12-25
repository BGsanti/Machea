import { normalizarTelefono } from "../formularios/validar";
import { CANALES_CONOCIDOS } from "./tipos";

/**
 * Lee el aviso que manda un portal inmobiliario cuando alguien pregunta por un inmueble (el correo, o su texto pegado a mano)
 * y saca a la persona. Los portales no comparten un formato: se buscan las etiquetas de siempre («Nombre:», «Teléfono:»…) y,
 * si no están, el primer celular colombiano y el primer correo que no sea del portal. Puro.
 */
export interface AvisoLeido {
  nombre: string | null;
  telefono: string | null;
  correo: string | null;
  interes: string | null;
  mensaje: string | null;
  /** El portal reconocido por el remitente o por los enlaces del texto. */
  clave: string | null;
}

const ETIQUETAS = {
  nombre: "nombre(?: completo| y apellidos?| del (?:cliente|interesado|usuario))?|cliente|interesad[oa]|contacto",
  telefono: "tel[eé]fono(?: de contacto| celular| m[oó]vil)?|celular|m[oó]vil|whatsapp|tel\\.?",
  correo: "correo(?: electr[oó]nico)?|e-?mail",
  interes: "inmueble|proyecto|propiedad|publicaci[oó]n|anuncio|aviso|c[oó]digo(?: del inmueble| web)?|referencia",
  mensaje: "mensaje|comentarios?|consulta|observaciones|pregunta",
} as const;
const TODAS = Object.values(ETIQUETAS).join("|");

function valorDe(texto: string, campo: keyof typeof ETIQUETAS): string | null {
  // «Nombre: Ana Ruiz» o la etiqueta en una línea y el valor en la siguiente. No se come la etiqueta que sigue.
  const re = new RegExp(`^[ \\t>*•-]*(?:${ETIQUETAS[campo]})[ \\t]*(?:[:=][ \\t]*(\\S[^\\n]*)?\\n?|\\n)(?:[ \\t]*([^\\n]*))?`, "im");
  const m = re.exec(texto);
  if (!m) return null;
  const etiqueta = new RegExp(`^[ \\t>*•-]*(?:${TODAS})[ \\t]*[:=]?`, "i");
  const v = (m[1] ?? (m[2] && !etiqueta.test(m[2]) ? m[2] : "")).trim();
  // Varias etiquetas en la misma línea: «Nombre: Ana Ruiz Teléfono: 300…».
  const corte = v.search(new RegExp(`\\s(?:${TODAS})\\s*[:=]`, "i"));
  const limpio = (corte > 0 ? v.slice(0, corte) : v).replace(/^[*_"«]+|[*_"»]+$/g, "").trim();
  return limpio || null;
}

export function textoPlano(v: string): string {
  const s = /<(?:html|body|table|div|p|br|td|span)\b/i.test(v)
    ? v
        .replace(/<(style|script|head)[\s\S]*?<\/\1>/gi, " ")
        .replace(/<br\s*\/?>|<\/(?:p|div|tr|li|h\d)>/gi, "\n")
        .replace(/<\/t[dh]>/gi, " ")
        .replace(/<[^>]{0,2000}>/g, "")
        .replace(/&nbsp;/gi, " ")
        .replace(/&amp;/gi, "&")
        .replace(/&(?:aacute|eacute|iacute|oacute|uacute|ntilde);/gi, (e) => ({ a: "á", e: "é", i: "í", o: "ó", u: "ú", n: "ñ" })[e[1]!.toLowerCase()] ?? "")
    : v;
  return s.replace(/\r\n?/g, "\n").replace(/[ \t\u00a0]+/g, " ").replace(/ *\n */g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}

export function leerAviso(entrada: { texto: string; asunto?: string | null; de?: string | null }): AvisoLeido {
  const texto = textoPlano(entrada.texto.slice(0, 60_000));
  const todo = `${entrada.de ?? ""}\n${entrada.asunto ?? ""}\n${entrada.texto.slice(0, 60_000)}`.toLowerCase();
  const portal = CANALES_CONOCIDOS.find((c) => c.tipo === "portal" && c.sitios?.some((s) => todo.includes(s)));

  const conEtiqueta = valorDe(texto, "telefono");
  let telefono = conEtiqueta ? normalizarTelefono(conEtiqueta)?.telefono ?? null : null;
  if (!telefono) {
    // Un celular colombiano suelto. Con más dígitos pegados es otra cosa (un código, una cédula).
    const m = /(?<![\d.])(?:\+?57[\s-]?)?(3\d{2}[\s.-]?\d{3}[\s.-]?\d{2}[\s.-]?\d{2})(?!\d)/.exec(texto);
    telefono = m ? normalizarTelefono(m[1]!)?.telefono ?? null : null;
  }
  const delPortal = (c: string) => Boolean(portal?.sitios?.some((s) => c.toLowerCase().endsWith(s))) || /^(no-?reply|notificaciones|info|contacto|soporte)@/i.test(c);
  const CORREO = /[^\s@<>():;,"']+@[^\s@<>():;,"']+\.[a-z]{2,}/gi;
  const correo = CORREO.exec(valorDe(texto, "correo") ?? "")?.[0] ?? [...texto.matchAll(CORREO)].map((x) => x[0]).find((c) => !delPortal(c)) ?? null;

  const nombre = valorDe(texto, "nombre");
  return {
    nombre: nombre && /\p{L}{2}/u.test(nombre) && !nombre.includes("@") ? nombre.slice(0, 120) : null,
    telefono,
    correo: correo ? correo.replace(/[.]+$/, "").slice(0, 160) : null,
    interes: (valorDe(texto, "interes") ?? null)?.slice(0, 160) ?? null,
    mensaje: (valorDe(texto, "mensaje") ?? null)?.slice(0, 600) ?? null,
    clave: portal?.clave ?? null,
  };
}
