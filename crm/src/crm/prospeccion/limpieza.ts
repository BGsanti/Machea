/** Limpiar lo que traen las listas: nombres, teléfonos, correos y direcciones. Sin base de datos: sirve en el navegador y en el servidor. */

export const sinTildes = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** El nombre sin tildes, signos ni «S.A.S.»: dos listas que escriben distinto la misma empresa dan la misma clave. */
export function claveDeEmpresa(nombre: string): string {
  const base = sinTildes(nombre).replace(/&/g, " y ");
  const corta = base
    .replace(/\bs\.?\s?a\.?\s?s\b\.?|\bs\.?\s?a\b\.?|\bltda\b\.?|\blimitada\b|\bbic\b/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
  return (corta || base.replace(/\s+/g, " ").trim()).slice(0, 160);
}

const MOVIL = /^3(0[0-5]|1\d|2[0-4]|33|5[01])\d{7}$/;
const FIJO = /^60[1245678]\d{7}$/;

/** Diez dígitos de un teléfono colombiano que pueda existir, o null («310 2345678» y «300 0000000» son de relleno). */
export function telefonoLimpio(v: string): string | null {
  let d = v.replace(/ext.*$/i, "").replace(/\.0$/, "").replace(/\D/g, "");
  if (d.length === 12 && d.startsWith("57")) d = d.slice(2);
  if (!MOVIL.test(d) && !FIJO.test(d)) return null;
  return /(\d)\1{6}|2345678$/.test(d) ? null : d;
}
export const telefonosDe = (v: string) => [...new Set(v.split(/[;,/|\n]/).map(telefonoLimpio).filter((t) => t !== null))].slice(0, 5);
export const correosDe = (v: string) => [...new Set((v.toLowerCase().match(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g) ?? []).map((c) => c.slice(0, 200)))].slice(0, 5);

/** Una dirección https completa, o null si no parece una página. */
export function urlLimpia(v: string): string | null {
  const t = v.trim();
  if (!t || /\s/.test(t)) return null;
  try {
    const u = new URL(/^https?:\/\//i.test(t) ? t : `https://${t}`);
    if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(u.hostname) || u.username || u.password) return null;
    u.protocol = "https:";
    return u.href.slice(0, 500);
  } catch {
    return null;
  }
}
export function linkedinLimpio(v: string): string | null {
  const u = urlLimpia(v);
  return u && /(^|\.)linkedin\.com$/.test(new URL(u).hostname) ? u : null;
}
/** Muchas empresas en redes o portales comparten dominio: ese no sirve para saber si dos son la misma. */
const COMPARTIDOS = /(^|\.)(facebook|instagram|linkedin|wasi|google|wixsite|blogspot|linktr|metrocuadrado|fincaraiz|ciencuadras|century21colombia|remax)\./;
export function dominioDe(v: string | null): string | null {
  const u = v ? urlLimpia(v) : null;
  if (!u) return null;
  const h = new URL(u).hostname.toLowerCase().replace(/^www\./, "");
  return COMPARTIDOS.test(`${h}`) ? null : h;
}
