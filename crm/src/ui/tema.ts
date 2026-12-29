// Tema del CRM (claro, oscuro o el del sistema). Se guarda en el navegador de cada persona.
// El script de abajo corre en <head> ANTES de pintar, para que no haya un destello de claro al abrir en oscuro.

export type Tema = "claro" | "oscuro" | "sistema";

export const CLAVE_TEMA = "machea-tema";
export const EVENTO_TEMA = "machea:tema";

/**
 * Las páginas que ve el cliente de la empresa (formulario, catálogo y proyecto) van siempre en claro: están diseñadas así, con
 * los colores de la marca, y el tema que alguien eligió en su CRM las dejaba a medias (texto claro sobre fondo claro).
 */
const DE_MARCA = /^\/(crm\/)?(f|c|p)(\/|$)/;
/** La entrada (login) arranca en claro y el interior del CRM en oscuro, hasta que la persona elija. */
const ENTRADA = /^\/(crm\/)?(login|unirse|sin-acceso)(\/|$)/;

export const SCRIPT_TEMA = `try{var r=location.pathname,t=${DE_MARCA}.test(r)?"claro":localStorage.getItem("${CLAVE_TEMA}")||(${ENTRADA}.test(r)?"claro":"oscuro");if(t==="sistema")t=matchMedia("(prefers-color-scheme: dark)").matches?"oscuro":"claro";document.documentElement.setAttribute("data-tema",t==="oscuro"?"oscuro":"claro")}catch(e){}`;

const porDefecto = (): Tema => (ENTRADA.test(location.pathname) ? "claro" : "oscuro");

export function temaGuardado(): Tema {
  try {
    const t = localStorage.getItem(CLAVE_TEMA);
    return t === "claro" || t === "oscuro" || t === "sistema" ? t : porDefecto();
  } catch {
    return porDefecto();
  }
}

/** El tema que se está viendo ahora (el «sistema» ya resuelto a claro u oscuro). */
export function temaVisible(): "claro" | "oscuro" {
  return document.documentElement.getAttribute("data-tema") === "oscuro" ? "oscuro" : "claro";
}

export function aplicarTema(tema: Tema): void {
  try {
    localStorage.setItem(CLAVE_TEMA, tema);
  } catch {
    // Sin almacenamiento (ventana privada): el cambio vale solo para esta visita.
  }
  const real = tema === "sistema" ? (matchMedia("(prefers-color-scheme: dark)").matches ? "oscuro" : "claro") : tema;
  document.documentElement.setAttribute("data-tema", real);
  window.dispatchEvent(new Event(EVENTO_TEMA));
}
