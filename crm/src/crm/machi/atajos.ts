import { randomUUID } from "node:crypto";
import { puede } from "@/auth/permisos";
import type { Usuario } from "@/db/contexto";
import { obtenerConfiguracion } from "../servidor/consultas";
import { herramientasDeMachi, proponer } from "./herramientas";
import { listaFlujos, PLANTILLAS } from "./herramientas/automatizaciones";
import { filaParaLlamar } from "./herramientas/llamadas";
import { reporteDe } from "./herramientas/reportes";
import { buscarAyuda, enlaceDe, temaDe, TEMAS, type TemaId } from "./ayuda";
import { cuando, espera, horaEnPalabras } from "./palabras";
import { IDS_PANTALLA, pantallaDe, type PantallaId } from "./pantallas";
import { primerosPasos } from "./primeros-pasos";
import { fichaDe, tapar } from "./privacidad";
import type { Boveda, Respuesta } from "./tipos";

/** Lo que Machi contesta sin IA: no gasta créditos, no sale del CRM y funciona aunque la IA esté apagada. */
export const ATAJOS = ["hoy", "llamar", "reactivar", "nuevos", "semana", "empezar", "flujo"] as const;
export type AtajoId = (typeof ATAJOS)[number] | `ayuda:${TemaId}` | `abrir:${PantallaId}`;
export const esAtajo = (v: unknown): v is AtajoId => typeof v === "string" && (ATAJOS.includes(v as never) || TEMAS.some((t) => v === `ayuda:${t}`) || IDS_PANTALLA.some((p) => v === `abrir:${p}` && !pantallaDe(p).de));

interface LeadCorto {
  id: string;
  nombre: string;
  telefono: string | null;
  interes: string | null;
}
interface Dia {
  por_contactar: { total: number; primeros: (LeadCorto & { minutos_esperando: number })[] };
  citas_hoy: { asunto: string; inicio: string; lugar: string | null }[];
  proximas_citas: { asunto: string; inicio: string }[];
  tareas: { asunto: string; atrasada: boolean }[];
}
const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

export async function responderAtajo(id: AtajoId, u: Usuario, previa: Boveda): Promise<Respuesta> {
  const b = structuredClone(previa);
  if (id.startsWith("ayuda:")) {
    const tema = id.slice(6) as TemaId;
    return { texto: temaDe(tema).texto, boveda: b, enlaces: enlaceDe(tema, u.rol) };
  }
  if (id.startsWith("abrir:")) {
    const pantalla = id.slice(6) as PantallaId;
    const p = pantallaDe(pantalla);
    if ((p.permiso && !puede(u.rol, p.permiso)) || (p.soloMachea && (await obtenerConfiguracion()).perfil !== "machea")) return { texto: "Tu rol no puede abrir esa pantalla. Pídeselo a quien administra el equipo.", boveda: b };
    return { texto: `Aquí está «${p.titulo}». Sigue los pasos de abajo y te voy señalando.`, boveda: b, vista: { tipo: "pantalla", pantalla, ruta: p.ruta } };
  }
  if (id === "nuevos") {
    const r = await filaParaLlamar("nuevos", u);
    if (!r.gente.length) return { texto: "No tienes leads nuevos sin llamar. ¿Seguimos con los que quedaron en seguimiento?", boveda: b };
    return {
      texto: `Tienes **${plural(r.total, "lead nuevo", "leads nuevos")}** sin llamar. Te los puse en fila: toca «Llamar», dime cómo te fue y pasa al siguiente. Yo anoto todo.`,
      boveda: b,
      vista: r.vista,
    };
  }
  if (id === "semana") {
    const v = await reporteDe(u, 7);
    const [leads, ...otras] = v.cifras;
    return { texto: [`${v.periodo}:`, ...[leads!, ...otras].map((c) => `- ${c.etiqueta}: **${c.valor}**${c.antes ? ` (${c.antes})` : ""}`)].join("\n"), boveda: b, vista: v };
  }
  if (id === "empezar") {
    const v = await primerosPasos(u);
    const falta = v.pasos.filter((p) => !p.hecho);
    const listos = v.pasos.length - falta.length;
    return { texto: `${listos ? `Ya tienes ${listos} de ${v.pasos.length} pasos listos. ` : "Empecemos por el principio. "}${falta[0] ? `Lo que sigue: **${falta[0].titulo}**. ${falta[0].texto} Toca «Hagámoslo» y lo hacemos juntos.` : ""}`, boveda: b, vista: v };
  }
  if (id === "flujo") {
    const h = herramientasDeMachi(u).find((x) => x.nombre === "crear_automatizacion");
    if (!h) return { texto: "Los flujos los crea quien administra el equipo.", boveda: b };
    const ya = new Set((await listaFlujos(u)).map((f) => f.nombre));
    const faltan = PLANTILLAS.filter((p) => !ya.has(p.nombre));
    if (!faltan.length) return { texto: "Ya tienes los flujos que recomiendo. Si quieres otro, cuéntamelo así: «cuando pase esto, haz esto».", boveda: b, enlaces: [{ texto: "Ver las automatizaciones", href: "/automatizacion/o/flujos" }] };
    return {
      texto: "Un flujo es algo que el CRM hace solo cuando pasa algo. Estos son los que más ayudan a no perder clientes: confirma los que quieras. No llaman ni le escriben a nadie: les dejan tareas y avisos a tus asesores.",
      boveda: b,
      propuestas: (await Promise.all(faltan.map((p) => proponer(randomUUID(), h, h.entrada.parse(p) as Record<string, unknown>, u)))).map((p, i) => ({ ...p, titulo: faltan[i]!.nombre, lineas: p.lineas.filter((l) => l.etiqueta !== "Nombre"), aviso: undefined })),
    };
  }
  const usar = async <T>(nombre: string, args: object) => {
    const h = herramientasDeMachi(u).find((x) => x.nombre === nombre)!;
    return (await h.hacer(h.entrada.parse(args) as never, u)) as T;
  };
  const renglon = (l: LeadCorto, extra: string) => `- [${fichaDe(l, b)}]${l.telefono ? ` · ${tapar(l.telefono, b)}` : ""} · ${extra}${l.interes ? ` · ${tapar(l.interes, b)}` : ""}`;

  if (id === "reactivar") {
    const r = await usar<{ total: number; leads: (LeadCorto & { ultima_vez: string })[] }>("leads_para_reactivar", { dias_sin_contacto: 90, limite: 5 });
    if (!r.total) return { texto: "No tienes leads olvidados: a todos los han contactado en los últimos 90 días o ya tienen algo pendiente.", boveda: b };
    return {
      texto: [`Hay **${plural(r.total, "lead", "leads")}** sin contacto hace más de 90 días. Los primeros:`, ...r.leads.map((l) => renglon(l, `desde el ${cuando(l.ultima_vez).split(",")[1]?.trim() ?? cuando(l.ultima_vez)}`))].join("\n"),
      boveda: b,
      enlaces: puede(u.rol, "repartir") ? [{ texto: "Repartirlos en llamadas", href: "/conexiones/reactivar" }] : [],
    };
  }

  const d = await usar<Dia>("resumen_del_dia", {});
  const calificar = puede(u.rol, "escribir") ? [{ texto: "Calificar leads", href: "/calificar" }] : [];
  if (id === "llamar") {
    if (!d.por_contactar.total) return { texto: "No tienes leads nuevos esperando. Buen momento para retomar los que quedaron en seguimiento.", boveda: b, enlaces: calificar };
    return {
      texto: [`Empieza por estos, del más urgente al menos (${plural(d.por_contactar.total, "espera", "esperan")} en total):`, ...d.por_contactar.primeros.slice(0, 5).map((l) => renglon(l, l.minutos_esperando < 1 ? "acaba de llegar" : `espera hace ${espera(l.minutos_esperando)}`))].join("\n"),
      boveda: b,
      enlaces: calificar,
    };
  }
  const atrasadas = d.tareas.filter((t) => t.atrasada).length;
  const lineas = [
    d.por_contactar.total ? `- **${plural(d.por_contactar.total, "lead", "leads")}** por contactar` : "- Ningún lead nuevo esperando",
    d.citas_hoy.length ? `- **${plural(d.citas_hoy.length, "cita", "citas")}** hoy: ${d.citas_hoy.map((c) => `${tapar(c.asunto, b)} (${horaEnPalabras(c.inicio)})`).join("; ")}` : `- Sin citas hoy${d.proximas_citas[0] ? `. La próxima es el ${cuando(d.proximas_citas[0].inicio)}` : ""}`,
    d.tareas.length ? `- **${plural(d.tareas.length, "tarea pendiente", "tareas pendientes")}**${atrasadas ? `, ${plural(atrasadas, "atrasada", "atrasadas")}` : ""}` : "- Ninguna tarea pendiente",
  ];
  return { texto: ["Así va tu día:", ...lineas].join("\n"), boveda: b, enlaces: d.por_contactar.total ? calificar : [{ texto: "Ver la agenda", href: "/ventas/p/calendario" }] };
}

/** Con la IA apagada, una pregunta escrita se contesta con la ayuda que más se le parezca. */
export function responderSinIA(pregunta: string, u: Usuario, b: Boveda): Respuesta {
  const [tema] = buscarAyuda(pregunta);
  if (tema) return { texto: temaDe(tema).texto, boveda: b, enlaces: enlaceDe(tema, u.rol) };
  return { texto: "Por ahora solo te puedo ayudar con mis botones y con cómo se usa el CRM. Prueba con «formularios», «importar» o «equipo».", boveda: b };
}
