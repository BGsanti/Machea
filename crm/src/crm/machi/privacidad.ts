import { LETRAS_COSA, type Boveda, type LetraCosa } from "./tipos";

// Sin base de datos ni React: lo usan el servidor, el panel y las pruebas.

const CORREO = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;
/** Celulares y fijos de Colombia con o sin separadores, números internacionales con «+» y cualquier número largo pegado. */
const TELEFONO = /(?<![\d\w-])(?:\+\d[\d\s.()-]{7,17}\d|(?:57[\s.-]?)?(?:3\d{2}|60\d)[\s.-]?\d{3}[\s.-]?\d{2}[\s.-]?\d{2}|\d{7,15})(?![\d\w])/g;
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;
const FICHA = `[LTCN${LETRAS_COSA}]\\d{1,3}`;
const FICHA_SOLA = new RegExp(`^\\[?(${FICHA})\\]?$`);
const FICHA_EN_TEXTO = new RegExp(`\\[(${FICHA})\\]`, "g");
const PARTES = new RegExp(`(\\*\\*[^*]+\\*\\*|\\[${FICHA}\\])`);
const esId = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f-]{36}$/i.test(v);

function guardar(b: Boveda, letra: "T" | "C" | "N", valor: string): string {
  const v = valor.trim();
  const ya = Object.entries(b.datos).find(([k, x]) => k.startsWith(letra) && x === v);
  if (ya) return `[${ya[0]}]`;
  const k = `${letra}${Object.keys(b.datos).filter((x) => x.startsWith(letra)).length + 1}`;
  b.datos[k] = v;
  return `[${k}]`;
}

/** Algo del CRM que no es un lead: una persona del equipo, un formulario, una cita… Las herramientas lo devuelven así y `empacar` lo vuelve ficha. */
export class Cosa {
  constructor(
    readonly letra: LetraCosa | "L",
    readonly id: string,
    readonly nombre: string,
  ) {}
}

export function fichaDeCosa(c: Cosa, b: Boveda): string {
  if (c.letra === "L") return fichaDe(c, b);
  const suyas = Object.entries(b.cosas).filter(([k]) => k.startsWith(c.letra));
  const ya = suyas.find(([, x]) => x.id === c.id);
  if (ya) {
    ya[1].nombre = c.nombre.slice(0, 200);
    return ya[0];
  }
  const k = `${c.letra}${suyas.length + 1}`;
  b.cosas[k] = { id: c.id, nombre: c.nombre.slice(0, 200) };
  return k;
}

/** Cambia correos, teléfonos, documentos y los nombres de los leads y del equipo ya conocidos por fichas. Los anota en la bóveda para poder devolverlos. */
export function tapar(texto: string, b: Boveda): string {
  let t = texto;
  const gente = [...Object.entries(b.leads), ...Object.entries(b.cosas).filter(([k]) => k.startsWith("P"))].sort((x, y) => y[1].nombre.length - x[1].nombre.length);
  for (const [k, x] of gente) if (x.nombre.includes(" ") && x.nombre.length >= 6) t = t.split(x.nombre).join(`[${k}]`);
  return t
    .replace(CORREO, (x) => guardar(b, "C", x))
    .replace(UUID, "")
    .replace(TELEFONO, (x) => guardar(b, /^\+|^(57)?[\s.-]?(3|60)/.test(x) && x.replace(/\D/g, "").length >= 10 ? "T" : "N", x));
}

/** La ficha de un lead, siempre la misma mientras dure la charla. */
export function fichaDe(lead: { id: string; nombre: string }, b: Boveda): string {
  const ya = Object.entries(b.leads).find(([, x]) => x.id === lead.id);
  if (ya) {
    ya[1].nombre = lead.nombre.slice(0, 200);
    return ya[0];
  }
  const k = `L${Object.keys(b.leads).length + 1}`;
  b.leads[k] = { id: lead.id, nombre: lead.nombre.slice(0, 200) };
  return k;
}

/** Lo que devolvió una herramienta, como lo puede ver la IA: la ficha en vez del nombre, y sin ids, enlaces, teléfonos ni correos. */
export function empacar(v: unknown, b: Boveda): unknown {
  if (typeof v === "string") return tapar(v, b);
  if (Array.isArray(v)) return v.map((x) => empacar(x, b));
  if (v instanceof Date) return v.toISOString();
  if (v instanceof Cosa) return `[${fichaDeCosa(v, b)}]`;
  if (!v || typeof v !== "object") return v;
  const o = v as Record<string, unknown>;
  const salida: Record<string, unknown> = {};
  const esLead = esId(o.id) && typeof o.nombre === "string";
  if (esLead) salida.lead = `[${fichaDe({ id: o.id as string, nombre: o.nombre as string }, b)}]`;
  for (const [k, x] of Object.entries(o)) {
    if (k === "enlace" || (esLead && k === "nombre") || esId(x) || x === null || x === undefined) continue;
    salida[k] = empacar(x, b);
  }
  return salida;
}

/** Lo que pidió la IA, con los valores de verdad en vez de las fichas. */
export function destapar(v: unknown, b: Boveda): unknown {
  if (Array.isArray(v)) return v.map((x) => destapar(x, b));
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, destapar(x, b)]));
  if (typeof v !== "string") return v;
  const sola = v.trim().match(FICHA_SOLA)?.[1];
  if (sola) return b.leads[sola]?.id ?? b.datos[sola] ?? b.cosas[sola]?.id ?? v;
  return v.replace(FICHA_EN_TEXTO, (todo, k: string) => b.leads[k]?.nombre ?? b.datos[k] ?? b.cosas[k]?.nombre ?? todo);
}

export type Trozo = { t: "texto" | "negrita" | "dato"; texto: string } | { t: "lead"; id: string; texto: string } | { t: "cosa"; letra: LetraCosa; id: string; texto: string };

/** Una línea de la respuesta partida para pintarla: texto, negritas, datos y leads con enlace. Nada más: ni HTML ni enlaces sueltos. */
export function trozos(linea: string, b: Boveda): Trozo[] {
  let l = linea;
  // «Ana Ruiz [L1]» o «Ana Ruiz (L1)» diría el nombre dos veces.
  for (const [k, x] of [...Object.entries(b.leads), ...Object.entries(b.cosas)]) if (x.nombre) l = l.split(`${x.nombre} [${k}]`).join(`[${k}]`).split(`${x.nombre} (${k})`).join(`[${k}]`).split(`${x.nombre} ([${k}])`).join(`[${k}]`);
  return l
    .split(PARTES)
    .filter(Boolean)
    .flatMap((p): Trozo[] => {
      if (/^\*\*[^*]+\*\*$/.test(p)) return trozos(p.slice(2, -2), b).map((x) => (x.t === "texto" ? { ...x, t: "negrita" } : x));
      const k = p.startsWith("[") ? p.match(FICHA_SOLA)?.[1] : undefined;
      if (!k) return [{ t: "texto", texto: p }];
      const lead = b.leads[k];
      if (lead) return [{ t: "lead", id: lead.id, texto: lead.nombre }];
      const c = b.cosas[k];
      if (c) return [{ t: "cosa", letra: k[0] as LetraCosa, id: c.id, texto: c.nombre }];
      return b.datos[k] ? [{ t: "dato", texto: b.datos[k] }] : [];
    });
}

/** La respuesta como texto corriente, para copiarla. */
export const aTexto = (texto: string, b: Boveda) =>
  texto
    .split("\n")
    .map((l) => trozos(l, b).map((x) => x.texto).join(""))
    .join("\n");
