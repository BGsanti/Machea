import { z } from "zod";
import { puede } from "@/auth/permisos";
import type { Usuario } from "@/db/contexto";
import { HERRAMIENTAS } from "../../mcp/herramientas";
import { AYUDA, TEMAS } from "../ayuda";
import { definir, type Grupo, type HerramientaMachi } from "../nucleo";
import type { Enlace, Propuesta } from "../tipos";
import { AGENDA, AGENDAR } from "./agenda";
import { AGENTES } from "./agentes";
import { AUTOMATIZACIONES } from "./automatizaciones";
import { CANALES } from "./canales";
import { CONEXIONES, CUENTA } from "./cuenta";
import { EQUIPO } from "./equipo";
import { FORMULARIOS } from "./formularios";
import { CREAR_TAREA, LEADS, TARJETAS } from "./leads";
import { LLAMADAS } from "./llamadas";
import { PROSPECCION } from "./prospeccion";
import { PROYECTOS } from "./proyectos";
import { REPORTES } from "./reportes";
import { VENTANA } from "./ventana";

/**
 * Todo lo que Machi puede hacer. Cada acción pasa por los mismos permisos de las pantallas y lo que cambia algo espera a que la
 * persona confirme. Ninguna llama ni manda mensajes, y lo que borra pide confirmar aparte.
 */
const DEL_CONECTOR: Record<string, Grupo | "base"> = {
  resumen_del_dia: "base",
  buscar_leads: "base",
  ver_lead: "base",
  crear_lead: "base",
  actualizar_lead: "base",
  resultados_por_canal: "canales",
  leads_para_reactivar: "conexiones",
};
const DE_CLAUDE = HERRAMIENTAS.filter((h) => DEL_CONECTOR[h.nombre]).map((h) => ({ ...h, grupo: DEL_CONECTOR[h.nombre]!, ...TARJETAS[h.nombre] }) as HerramientaMachi);

const AYUDAR = definir({
  nombre: "ayuda",
  titulo: "Cómo se usa el CRM",
  descripcion: "Los pasos para hacer algo en el CRM. Úsala SIEMPRE que pregunten cómo se hace o dónde está algo: no lo contestes de memoria.",
  entrada: z.object({ tema: z.enum(TEMAS) }),
  grupo: "base",
  async hacer(a) {
    return { pasos: AYUDA[a.tema].texto };
  },
});

const TODAS: HerramientaMachi[] = [...DE_CLAUDE, CREAR_TAREA, AGENDAR, AYUDAR, ...LEADS, ...AGENDA, ...EQUIPO, ...FORMULARIOS, ...CANALES, ...CONEXIONES, ...CUENTA, ...PROSPECCION, ...AGENTES, ...VENTANA, ...LLAMADAS, ...REPORTES, ...AUTOMATIZACIONES, ...PROYECTOS];

/** Las que le tocan a esta persona por su rol y a su empresa por su tipo. */
export const herramientasDeMachi = (u: Usuario, perfil?: string) => TODAS.filter((h) => (!h.escribe || puede(u.rol, "escribir")) && (!h.permiso || puede(u.rol, h.permiso)) && (!h.soloMachea || perfil === "machea"));

/** El esquema para el modelo: donde el CRM pide un id o un correo, la IA escribe la ficha. */
export function parametrosDe(h: HerramientaMachi): unknown {
  const pasar = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(pasar);
    if (!v || typeof v !== "object") return v;
    const o = v as Record<string, unknown>;
    if (o.format === "uuid") return { type: "string", description: typeof o.description === "string" && o.description.includes("ficha") ? o.description : "Ficha, como L1." };
    if (o.format === "email") return { type: "string", description: "Ficha, como C1." };
    // Los topes los revisa el CRM: aquí solo gastarían fichas.
    return Object.fromEntries(Object.entries(o).filter(([k]) => !["$schema", "additionalProperties", "minLength", "maxLength", "pattern", "minimum", "maximum", "minItems", "maxItems", "default"].includes(k)).map(([k, x]) => [k, pasar(x)]));
  };
  return pasar(z.toJSONSchema(h.entrada, { io: "input", unrepresentable: "any" }));
}

/** Los modelos llenan lo que no saben con null o con "": para el CRM es que no lo dijo. */
export function limpiar(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(limpiar);
  if (!v || typeof v !== "object") return v;
  return Object.fromEntries(Object.entries(v).filter(([, x]) => x !== null && x !== "" && x !== undefined).map(([k, x]) => [k, limpiar(x)]));
}

/** La tarjeta para confirmar, con los datos de verdad del CRM y no con lo que diga la IA. Revisa antes que se pueda hacer. */
export async function proponer(id: string, h: HerramientaMachi, args: Record<string, unknown>, u: Usuario): Promise<Propuesta> {
  const t = h.preparar ? await h.preparar(args as never, u) : { lineas: [] };
  return { id, herramienta: h.nombre, titulo: h.titulo, icono: h.icono ?? "Sparkles", args, ...t, ...(h.peligro ? { peligro: true } : {}), ...(h.casilla ? { casilla: h.casilla } : {}) };
}

/** A dónde ir después de confirmar, si la acción no lo dijo. */
export function enlaceTras(p: { herramienta: string; args: Record<string, unknown> }, r: unknown): Enlace | null {
  const id = p.herramienta === "crear_lead" ? (r as { id?: string } | null)?.id : (p.args.id ?? p.args.lead_id);
  return typeof id === "string" ? { texto: "Ver el lead", href: `/ventas/o/candidatos/${id}` } : null;
}
