import type { Archivo } from "../importacion";
import { claveDeEmpresa, correosDe, dominioDe, linkedinLimpio, sinTildes, telefonosDe, urlLimpia } from "./limpieza";
import type { Prioridad } from "./secuencia";

/** Importar empresas desde cualquier Excel o CSV: reconoce los títulos (también los de Apollo), aunque no estén en la primera fila. */

export const CAMPOS = {
  empresa: { etiqueta: "Empresa", nombres: ["empresa", "nombredelaempresa", "prospectofirma", "prospecto", "firma", "compania", "company", "companyname", "companynameforemails", "accountname", "razonsocial"] },
  tipo: { etiqueta: "Tipo", nombres: ["tipo", "segmento", "industry", "industria", "sector"] },
  ciudad: { etiqueta: "Ciudad", nombres: ["ciudad", "ciudadcobertura", "companycity", "city", "municipio"] },
  sitioWeb: { etiqueta: "Sitio web", nombres: ["sitioweb", "sitio", "sitiooficial", "web", "website", "paginaweb", "companywebsite"] },
  linkedin: { etiqueta: "LinkedIn de la empresa", nombres: ["linkedinempresa", "linkedindelaempresa", "companylinkedinurl", "linkedin"] },
  telefonos: { etiqueta: "Teléfonos de la empresa", nombres: ["telefonos", "telefono", "telefonoswhatsapp", "telefonowhatsapp", "pbxwhatsappempresa", "contactonumero", "companyphone", "corporatephone", "celular", "whatsapp"] },
  correos: { etiqueta: "Correos de la empresa", nombres: ["correos", "correoscorporativos", "correo", "emailinstitucional", "correoempresa"] },
  prioridad: { etiqueta: "Prioridad", nombres: ["prioridad"] },
  puntaje: { etiqueta: "Puntaje", nombres: ["puntaje", "puntos100", "puntos", "score"] },
  porque: { etiqueta: "Por qué escogerla", nombres: ["porque", "porquepriorizar", "porqueescogerla"] },
  proyecto: { etiqueta: "Proyecto o portafolio", nombres: ["proyecto", "proyectoportafolio"] },
  notas: { etiqueta: "Notas", nombres: ["notas", "observaciones", "rutarecomendada"] },
  fuente: { etiqueta: "De dónde salió", nombres: ["fuente", "origen"] },
  persona: { etiqueta: "Persona", nombres: ["persona", "nombrepersona", "nombre", "primercontacto", "fullname", "name", "contacto"] },
  personaApellido: { etiqueta: "Apellido", nombres: ["lastname", "apellido", "apellidos"] },
  personaCargo: { etiqueta: "Cargo", nombres: ["cargo", "cargopublicadoobjetivo", "title", "jobtitle"] },
  personaCorreo: { etiqueta: "Correo de la persona", nombres: ["correopersona", "emaildirectoarea", "email", "workemail"] },
  personaTelefono: { etiqueta: "Teléfono de la persona", nombres: ["telefonopersona", "telefonoprofesional", "workdirectphone"] },
  personaLinkedin: { etiqueta: "LinkedIn de la persona", nombres: ["linkedinpersona", "linkedinindividual", "personlinkedinurl"] },
  personaFuente: { etiqueta: "De dónde salió la persona", nombres: ["fuentepersona"] },
  visitaFecha: { etiqueta: "Fecha de la última visita", nombres: ["fechadevisita", "ultimavisita"] },
  visitaNota: { etiqueta: "Qué pasó en la visita", nombres: ["quepasoenlavisita", "resultadodelavisita"] },
} as const;
export type CampoProspecto = keyof typeof CAMPOS;
export type Mapa = Partial<Record<CampoProspecto, string>>;
const NOMBRES = Object.entries(CAMPOS) as [CampoProspecto, (typeof CAMPOS)[CampoProspecto]][];

const titulo = (s: string) => sinTildes(s).replace(/[^a-z0-9]/g, "");

export function asociar(columnas: string[]): Mapa {
  const mapa: Mapa = {};
  const usadas = new Set<string>();
  for (const [campo, { nombres }] of NOMBRES) {
    for (const n of nombres as readonly string[]) {
      const c = columnas.find((x) => !usadas.has(x) && titulo(x) === n);
      if (c) {
        mapa[campo] = c;
        usadas.add(c);
        break;
      }
    }
  }
  // Apollo y otros: «First Name» solo cuenta junto con el apellido.
  const primero = columnas.find((c) => titulo(c) === "firstname");
  if (!mapa.persona && primero) mapa.persona = primero;
  return mapa;
}

const texto = (v: unknown) => (v === null || v === undefined ? "" : v instanceof Date ? v.toISOString().slice(0, 10) : String(v).trim());

/** Una hoja cualquiera: la fila de títulos es, entre las primeras 15, la que más columnas conocidas tiene. */
export function deHoja(hoja: readonly (readonly unknown[])[]): Archivo {
  let mejor = -1;
  let puntos = 0;
  hoja.slice(0, 15).forEach((f, i) => {
    const m = asociar(f.map(texto).filter(Boolean));
    const n = Object.keys(m).length;
    if (m.empresa && n > puntos) [mejor, puntos] = [i, n];
  });
  if (mejor === -1) return { error: "No encontramos una columna con el nombre de la empresa. Ponle «Empresa» como título." };
  const columnas = hoja[mejor]!.map(texto);
  const filas = hoja
    .slice(mejor + 1)
    .filter((f) => f.some((c) => texto(c)))
    .map((f) => Object.fromEntries(columnas.flatMap((c, i) => (c ? [[c, texto(f[i])]] : []))));
  if (!filas.length) return { error: "Esta hoja no tiene empresas debajo de los títulos." };
  if (filas.length > 5000) return { error: `Esta hoja tiene ${filas.length} filas y el máximo es 5.000. Divídela en partes.` };
  return { columnas: [...new Set(columnas.filter(Boolean))], filas };
}

export interface PersonaNueva {
  nombre: string;
  cargo: string | null;
  correo: string | null;
  telefono: string | null;
  linkedin: string | null;
  fuente: string | null;
}
export interface ProspectoNuevo {
  nombre: string;
  clave: string;
  tipo: "inmobiliaria" | "constructora";
  ciudad: string | null;
  sitioWeb: string | null;
  dominio: string | null;
  linkedin: string | null;
  telefonos: string[];
  correos: string[];
  prioridad: Prioridad | null;
  puntaje: number | null;
  porque: string | null;
  proyecto: string | null;
  notas: string | null;
  fuente: string | null;
  personas: PersonaNueva[];
  visita: { fecha: string; nota: string } | null;
}

/** «No localizado» y «Por identificar» son huecos, no datos. */
const HUECO = /^(no localizad[oa]|por identificar|no aplica|n\/?a|-+|ninguno|no cotizado|solicitar canal.*)$/i;

function prioridadDe(v: string): Prioridad | null {
  const t = v.trim().toUpperCase();
  return t === "A" || t === "ALTA" ? "A" : t === "B" || t === "MEDIA" ? "B" : t === "C" || t === "BAJA" ? "C" : null;
}

/** Una fila ya limpia, o por qué no sirve. */
export function leerFila(f: Record<string, string>, mapa: Mapa): ProspectoNuevo | { error: string } {
  const v = (c: CampoProspecto, max = 300) => {
    const t = (mapa[c] ? (f[mapa[c]] ?? "") : "").trim().slice(0, max);
    return HUECO.test(t) ? "" : t;
  };
  const nombre = v("empresa", 160).replace(/\s+/g, " ");
  if (!nombre) return { error: "No tiene el nombre de la empresa." };
  const sitioWeb = urlLimpia(v("sitioWeb"));
  const persona = [v("persona", 120), v("personaApellido", 80)].filter(Boolean).join(" ");
  const puntaje = Math.round(Number(v("puntaje", 10).replace(",", ".")));
  const fecha = /^\d{4}-\d{2}-\d{2}/.exec(v("visitaFecha", 30))?.[0];
  return {
    nombre,
    clave: claveDeEmpresa(nombre),
    tipo: /constru|developer|promotora/i.test(`${v("tipo")} ${mapa.tipo ? "" : nombre}`) ? "constructora" : "inmobiliaria",
    ciudad: v("ciudad", 120) || null,
    sitioWeb,
    dominio: dominioDe(sitioWeb),
    linkedin: linkedinLimpio(v("linkedin", 500)),
    telefonos: telefonosDe(v("telefonos")),
    correos: correosDe(v("correos", 500)),
    prioridad: prioridadDe(v("prioridad", 20)),
    puntaje: mapa.puntaje && v("puntaje") && puntaje >= 0 && puntaje <= 100 ? puntaje : null,
    porque: v("porque", 1000) || null,
    proyecto: v("proyecto") || null,
    notas: v("notas", 2000) || null,
    fuente: v("fuente", 200) || null,
    personas: persona
      ? [{ nombre: persona.slice(0, 160), cargo: v("personaCargo", 160) || null, correo: correosDe(v("personaCorreo"))[0] ?? null, telefono: telefonosDe(v("personaTelefono"))[0] ?? null, linkedin: linkedinLimpio(v("personaLinkedin", 500)), fuente: v("personaFuente", 500) || null }]
      : [],
    visita: fecha ? { fecha, nota: v("visitaNota", 1000) || "Visita en persona." } : null,
  };
}

const juntar = (a: string[], b: string[]) => [...new Set([...a, ...b])].slice(0, 5);

/** Une las filas de la misma empresa (una por persona) en una sola. */
export function agrupar(filas: ProspectoNuevo[]): ProspectoNuevo[] {
  const lista: ProspectoNuevo[] = [];
  const indice = new Map<string, ProspectoNuevo>();
  for (const p of filas) {
    const ya = indice.get(`c:${p.clave}`) ?? (p.dominio ? indice.get(`d:${p.dominio}`) : undefined);
    if (!ya) {
      lista.push(p);
      indice.set(`c:${p.clave}`, p);
      if (p.dominio) indice.set(`d:${p.dominio}`, p);
      continue;
    }
    ya.telefonos = juntar(ya.telefonos, p.telefonos);
    ya.correos = juntar(ya.correos, p.correos);
    ya.personas.push(...p.personas.filter((x) => !ya.personas.some((y) => sinTildes(y.nombre) === sinTildes(x.nombre))));
    for (const c of ["ciudad", "sitioWeb", "dominio", "linkedin", "prioridad", "puntaje", "porque", "proyecto", "notas", "fuente", "visita"] as const) if (ya[c] === null) Object.assign(ya, { [c]: p[c] });
  }
  return lista;
}
