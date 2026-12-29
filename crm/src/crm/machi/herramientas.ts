import { z } from "zod";
import { puede } from "@/auth/permisos";
import { bd } from "@/db/cliente";
import type { Usuario } from "@/db/contexto";
import { formularios } from "@/db/esquema";
import { DECISIONES, esPlazo, etiquetaMotivo, MOTIVOS, PLAZOS, type Decision } from "../calificacion";
import { consumoDeCreditos } from "../creditos/datos";
import { esPlan, PLANES, TIPOS, type Tipo } from "../creditos/tarifas";
import { desdeHoraLocal, fechaLocal, hoyMas } from "../fechas";
import { slugUnico } from "../formularios/datos";
import { PLANTILLAS, plantillaFormulario, type PlantillaId } from "../formularios/plantillas";
import { claveDeEtiqueta, esquemaConfig, type CampoForm } from "../formularios/tipos";
import { ErrorHerramienta, exigirHoraLibre, HERRAMIENTAS, type Herramienta } from "../mcp/herramientas";
import { obtenerObjeto } from "../objetos";
import { aplicarDecision } from "../servidor/calificacion-datos";
import { obtenerConfiguracion } from "../servidor/consultas";
import * as repo from "../servidor/repositorio";
import { AYUDA, TEMAS } from "./ayuda";
import { cuando, diaEnPalabras } from "./palabras";
import type { Propuesta } from "./tipos";

/** Las acciones de Machi: las mismas del conector de Claude y unas propias. Ninguna borra, llama ni manda mensajes. */

const lead = z.uuid().describe("El lead.");
const corto = (max: number) => z.string().trim().min(1).max(max);

function definir<E extends z.ZodObject>(h: Omit<Herramienta, "entrada" | "hacer"> & { entrada: E; hacer: (a: z.infer<E>, u: Usuario) => Promise<unknown> }): Herramienta {
  return h as unknown as Herramienta;
}

const PROPIAS: Herramienta[] = [
  definir({
    nombre: "calificar_lead",
    titulo: "Calificar un lead",
    descripcion: "Anota la decisión sobre un lead: si (califica), no (no califica, con su motivo), seguimiento (retomarlo en unos días) o no_contesto.",
    entrada: z.object({
      id: lead,
      decision: z.enum(DECISIONES as [Decision, ...Decision[]]),
      motivo: z.enum(MOTIVOS.map((m) => m.valor) as [string, ...string[]]).optional().describe("Solo si la decisión es «no»."),
      dias: z.number().int().optional().describe("Solo para «seguimiento»: 1, 3, 7 o 30."),
      nota: corto(2000).optional(),
    }),
    escribe: true,
    async hacer(a, u) {
      if (a.dias !== undefined && !esPlazo(a.dias)) throw new ErrorHerramienta("El seguimiento puede ser en 1, 3, 7 o 30 días.");
      const { perfil } = await obtenerConfiguracion();
      await aplicarDecision(a.id, a.decision, { motivo: a.motivo ?? null, nota: a.nota ?? null, dias: a.dias, deEmpresas: perfil === "machea" }, u.id);
      return { calificado: true };
    },
  }),
  definir({
    nombre: "crear_formulario",
    titulo: "Crear un formulario",
    descripcion: "Crea un formulario en BORRADOR desde una plantilla: comprador (compra o arriendo), proyecto (vivienda nueva, subsidio), demo (empresas) o apartamento (la página de un solo proyecto). Ya trae nombre, celular, correo y la autorización de datos.",
    entrada: z.object({
      plantilla: z.enum(Object.keys(PLANTILLAS) as [PlantillaId, ...PlantillaId[]]),
      nombre: corto(120).optional().describe("Cómo se llama dentro del CRM."),
      titulo: corto(120).optional().describe("El título que ve quien lo llena."),
      preguntas_extra: z.array(z.object({ pregunta: corto(120), opciones: z.array(corto(80)).max(12).optional().describe("Mínimo dos. Sin opciones, la respuesta es libre.") })).max(6).optional(),
    }),
    escribe: true,
    permiso: "formularios",
    async hacer(a, u) {
      const { nombreEmpresa } = await obtenerConfiguracion();
      const p = plantillaFormulario(a.plantilla, nombreEmpresa);
      const campos: CampoForm[] = [...p.config.campos];
      for (const x of a.preguntas_extra ?? []) {
        const conOpciones = (x.opciones?.length ?? 0) >= 2;
        campos.push({ id: claveDeEtiqueta(x.pregunta, campos.map((c) => c.id)), tipo: conOpciones ? "lista" : "texto", etiqueta: x.pregunta, requerido: false, ...(conOpciones ? { opciones: x.opciones } : {}) });
      }
      const config = esquemaConfig.safeParse({ ...p.config, campos, textos: { ...p.config.textos, ...(a.titulo ? { titulo: a.titulo } : {}) } });
      if (!config.success) throw new ErrorHerramienta(config.error.issues[0]?.message ?? "Revisa las preguntas del formulario.");
      const nombre = a.nombre ?? p.nombre;
      const db = await bd();
      const [f] = await db
        .insert(formularios)
        .values({ empresaId: u.empresaId, nombre, slug: await slugUnico(nombre), estado: "borrador", config: config.data, propietarioId: u.id, creadoPorId: u.id })
        .returning({ id: formularios.id });
      return { creado: true, id: f!.id };
    },
  }),
  definir({
    nombre: "consumo_de_creditos",
    titulo: "Consumo de créditos",
    descripcion: "Cuántos créditos se han gastado este mes, en qué, y cuánto queda del plan.",
    entrada: z.object({}),
    permiso: "configurar",
    async hacer() {
      const c = await consumoDeCreditos();
      return {
        plan: esPlan(c.plan) ? PLANES[c.plan].etiqueta : "sin plan asignado",
        usados: c.saldo.usados,
        tope_del_mes: c.saldo.tope,
        quedan: c.saldo.quedan,
        por_encima_del_tope: c.saldo.excedente,
        a_este_ritmo_cierra_en: c.saldo.proyeccion,
        en_que: Object.entries(c.porTipo).map(([t, x]) => ({ que: TIPOS[t as Tipo].etiqueta, creditos: x.creditos })),
      };
    },
  }),
  definir({
    nombre: "ayuda",
    titulo: "Cómo se usa el CRM",
    descripcion: "Los pasos para hacer algo en el CRM. Úsala SIEMPRE que pregunten cómo se hace o dónde está algo: no lo contestes de memoria.",
    entrada: z.object({ tema: z.enum(TEMAS) }),
    async hacer(a) {
      const t = AYUDA[a.tema];
      return { pasos: t.texto };
    },
  }),
];

const TODAS = [...HERRAMIENTAS, ...PROPIAS];

export const herramientasDeMachi = (u: Usuario) => TODAS.filter((h) => (!h.escribe || puede(u.rol, "escribir")) && (!h.permiso || puede(u.rol, h.permiso)));

/** El esquema para el modelo: donde el CRM pide un id o un correo, la IA escribe la ficha. */
export function parametrosDe(h: Herramienta): unknown {
  const pasar = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(pasar);
    if (!v || typeof v !== "object") return v;
    const o = v as Record<string, unknown>;
    if (o.format === "uuid") return { type: "string", description: "La ficha del lead, por ejemplo L1. Sale de buscar_leads o del lead abierto." };
    if (o.format === "email") return { type: "string", description: "La ficha del correo, por ejemplo C1." };
    return Object.fromEntries(Object.entries(o).filter(([k]) => k !== "$schema" && k !== "additionalProperties").map(([k, x]) => [k, pasar(x)]));
  };
  return pasar(z.toJSONSchema(h.entrada, { io: "input", unrepresentable: "any" }));
}

/** Los modelos llenan lo que no saben con null o con "": para el CRM es que no lo dijo. */
export function limpiar(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(limpiar);
  if (!v || typeof v !== "object") return v;
  return Object.fromEntries(Object.entries(v).filter(([, x]) => x !== null && x !== "" && x !== undefined).map(([k, x]) => [k, limpiar(x)]));
}

const opcion = (campo: string, valor: string) => obtenerObjeto("candidatos")?.campos.find((c) => c.nombre === campo)?.opciones?.find((o) => o.valor === valor)?.etiqueta ?? valor;
const DECIDE: Record<Decision, string> = { si: "Sí califica", no: "No califica", seguimiento: "Retomarlo después", no_contesto: "No contestó" };

/** La tarjeta para confirmar, con los datos de verdad del CRM y no con lo que diga la IA. Revisa antes que se pueda hacer. */
export async function proponer(id: string, h: Herramienta, args: Record<string, unknown>, u: Usuario): Promise<Propuesta> {
  const a = args as Record<string, never>;
  const lineas: Propuesta["lineas"] = [];
  const linea = (etiqueta: string, valor: unknown) => {
    if (valor !== undefined && valor !== null && valor !== "") lineas.push({ etiqueta, valor: String(valor) });
  };
  let aviso: string | undefined;
  const leadId = (a.id ?? a.lead_id) as string | undefined;
  if (leadId) {
    const f = await repo.obtener("candidatos", leadId);
    if (!f) throw new ErrorHerramienta("No encontré ese lead, o no es tuyo.");
    linea("Lead", [f.nombre, f.apellidos].filter((x) => x && x !== "(sin apellido)").join(" "));
    if (f.noContactar === true && ["crear_tarea", "agendar_cita"].includes(h.nombre)) aviso = "Esta persona pidió que no la contacten.";
  }
  const base = (titulo: string, icono: string): Propuesta => ({ id, herramienta: h.nombre, args, titulo, icono, lineas, ...(aviso ? { aviso } : {}) });
  switch (h.nombre) {
    case "crear_lead": {
      if (!a.telefono && !a.correo) throw new ErrorHerramienta("Hace falta un teléfono o un correo. Pídeselo a la persona.");
      linea("Nombre", [a.nombre, a.apellidos].filter(Boolean).join(" "));
      linea("Teléfono", a.telefono);
      linea("Correo", a.correo);
      linea("Busca", a.interes);
      linea("Nota", a.nota);
      const q = String(a.telefono ?? a.correo);
      const ya = await repo.listar("candidatos", { vista: repo.SIN_VISTA, q, filtros: [], orden: "creadoEn", direccion: "desc", porPagina: 1, usuarioId: u.id });
      if (ya.total) aviso = "Ya hay un lead con ese dato. Míralo antes de crear otro.";
      return base("Crear un lead", "UserPlus");
    }
    case "actualizar_lead":
      if (a.estado) linea("Estado", opcion("estado", a.estado));
      if (a.temperatura) linea("Temperatura", opcion("valoracion", a.temperatura));
      linea("Interés", a.interes);
      linea("Nota nueva", a.agregar_nota);
      if (a.no_contactar) linea("No contactar", "Pidió que no lo contacten más");
      if (lineas.length < 2) throw new ErrorHerramienta("No quedó claro qué cambiar. Pregúntaselo a la persona.");
      return base("Actualizar un lead", "Pencil");
    case "crear_tarea":
      linea("Tarea", a.asunto);
      linea("Tipo", (a.tipo as string) === "tarea" ? "Tarea" : "Llamada");
      linea("Vence", diaEnPalabras((a.vence as string | undefined) ?? hoyMas(1)));
      linea("Comentario", a.comentarios);
      if (a.vence && (a.vence as string) < fechaLocal()) throw new ErrorHerramienta("Esa fecha ya pasó.");
      return base("Crear una tarea", "ListChecks");
    case "agendar_cita": {
      const inicio = desdeHoraLocal(a.inicio);
      if (!inicio) throw new ErrorHerramienta("Esa fecha no existe.");
      if (inicio.getTime() < Date.now()) throw new ErrorHerramienta("Esa hora ya pasó.");
      await exigirHoraLibre(inicio, Number(a.minutos ?? 60), u.id);
      linea("Cita", a.asunto);
      linea("Cuándo", cuando(a.inicio));
      linea("Dura", `${a.minutos ?? 60} min`);
      linea("Lugar", a.lugar);
      aviso ??= "Queda en tu agenda. A la persona le avisas tú.";
      return base("Agendar una cita", "CalendarCheck");
    }
    case "calificar_lead": {
      const { perfil } = await obtenerConfiguracion();
      linea("Decisión", DECIDE[a.decision as Decision]);
      if ((a.decision as string) === "no") linea("Motivo", etiquetaMotivo(a.motivo, perfil === "machea"));
      if ((a.decision as string) === "seguimiento") linea("Cuándo", PLAZOS.find((p) => p.dias === (a.dias ?? 3))?.etiqueta);
      linea("Nota", a.nota);
      return base("Calificar un lead", "BadgeCheck");
    }
    case "crear_formulario": {
      linea("Plantilla", PLANTILLAS[a.plantilla as PlantillaId].etiqueta);
      linea("Nombre", a.nombre);
      linea("Título", a.titulo);
      for (const x of (a.preguntas_extra ?? []) as { pregunta: string; opciones?: string[] }[]) linea("Pregunta", x.opciones?.length ? `${x.pregunta} (${x.opciones.join(", ")})` : x.pregunta);
      aviso = "Queda en borrador: nadie lo ve hasta que lo publiques.";
      return base("Crear un formulario", "ClipboardList");
    }
    default:
      return base(h.titulo, "Sparkles");
  }
}

/** A dónde ir después de confirmar. */
export function enlaceTras(p: { herramienta: string; args: Record<string, unknown> }, r: unknown): { texto: string; href: string } | null {
  const nuevo = (r as { id?: string } | null)?.id;
  const leadId = (p.args.id ?? p.args.lead_id) as string | undefined;
  if (p.herramienta === "crear_formulario" && nuevo) return { texto: "Abrir el formulario", href: `/formularios/${nuevo}` };
  if (p.herramienta === "agendar_cita") return { texto: "Ver la agenda", href: "/ventas/p/calendario" };
  const id = p.herramienta === "crear_lead" ? nuevo : leadId;
  return id ? { texto: "Ver el lead", href: `/ventas/o/candidatos/${id}` } : null;
}
