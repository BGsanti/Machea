/**
 * Lo que Machi hace dentro de la ventana: encontrar un campo o un botón por lo que dice, y escribir como si fuera la persona. Solo
 * sirve con pantallas del propio CRM (mismo origen). Nada de aquí guarda: tocar un botón final siempre es de la persona.
 */
const plano = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\*/g, "").replace(/\s+/g, " ").trim().toLowerCase();
const seVe = (e: Element) => e.getClientRects().length > 0 && !e.closest("[data-cromo]");

type Campo = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;
const esCampo = (e: Element | null): e is Campo => Boolean(e?.matches("input,textarea,select"));

/** Lo que se ve de un control: si es un campo escondido (subir un archivo), la caja que lo rodea. */
const visible = (e: Element | null | undefined): Element | null => (!e ? null : e.matches(".sr-only,[type=file]") ? e.closest("label") : e);

/** El control que dice alguno de estos textos, en orden de preferencia. */
export function encontrar(doc: Document, textos: string[], emergente = false): { caja: Element; control: Element } | null {
  // Con una ventana abierta encima, lo de atrás no cuenta.
  const dialogos = [...doc.querySelectorAll('[role="dialog"], dialog[open]')].filter(seVe);
  if (emergente && !dialogos.length) return null;
  const raiz: ParentNode = dialogos.at(-1) ?? doc;
  for (const texto of textos.map(plano)) {
    for (const exacto of [true, false]) {
      const dice = (t: string | null | undefined) => (t ? (exacto ? plano(t) === texto : plano(t).startsWith(texto)) : false);
      for (const l of raiz.querySelectorAll("label")) {
        const control = dice(l.textContent) ? l.control : null;
        const caja = visible(control);
        if (control && caja && seVe(caja)) return { caja, control };
      }
      for (const e of raiz.querySelectorAll('button, a, [role="button"], input, textarea, select')) {
        if (!dice(e.getAttribute("aria-label")) && !dice(e.textContent) && !dice(e.getAttribute("placeholder"))) continue;
        const caja = visible(e);
        if (caja && seVe(caja)) return { caja, control: e };
      }
    }
  }
  return null;
}

const poner = (e: Campo, v: string) => {
  const w = e.ownerDocument.defaultView!;
  const de = e.tagName === "TEXTAREA" ? w.HTMLTextAreaElement : e.tagName === "SELECT" ? w.HTMLSelectElement : w.HTMLInputElement;
  // React solo se entera si se usa el «value» del navegador y se avisa con el evento.
  Object.getOwnPropertyDescriptor(de.prototype, "value")!.set!.call(e, v);
  e.dispatchEvent(new w.Event(e.tagName === "SELECT" ? "change" : "input", { bubbles: true }));
};

/** Escribe letra por letra, para que se vea qué está pasando. Nunca pisa lo que la persona ya escribió. */
export async function escribir(e: Element, valor: string, sigue: () => boolean): Promise<boolean> {
  if (!esCampo(e) || e.value || ["file", "password", "checkbox", "radio"].includes(e.type)) return false;
  const quieto = e.ownerDocument.defaultView!.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (e.tagName !== "SELECT" && !quieto)
    for (let i = 1; i < valor.length; i++) {
      if (!sigue() || !e.isConnected) return false;
      poner(e, valor.slice(0, i));
      await new Promise((r) => setTimeout(r, 28));
    }
  if (!sigue() || !e.isConnected) return false;
  poner(e, valor);
  return true;
}
