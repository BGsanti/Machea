import { z } from "zod";
import { puede } from "@/auth/permisos";
import { DECISIONES, esPlazo, etiquetaMotivo, MOTIVOS, PLAZOS, type Decision } from "../../calificacion";
import { aHoraLocal, fechaLocal, hoyMas } from "../../fechas";
import { obtenerObjeto } from "../../objetos";
import { pasoEnPalabras } from "../../seguimiento";
import { cambiarPropietario, eliminarRegistros } from "../../servidor/acciones";
import { aplicarDecision, calificadosSinCita, contarPorCalificar } from "../../servidor/calificacion-datos";
import { calificarVarios } from "../../servidor/calificar";
import { obtenerConfiguracion } from "../../servidor/consultas";
import * as repo from "../../servidor/repositorio";
import { programarPaso, proximosPasos } from "../../servidor/seguimiento-datos";
import type { Condicion } from "../../tipos";
import { corto, definir, ErrorHerramienta, exigir, fecha, lead, leadDe, lineas, nombreDe, personaDe, plural, ref, varios, type Hecho, type HerramientaMachi, type Tarjeta } from "../nucleo";
import { diaEnPalabras } from "../palabras";
import { Cosa } from "../privacidad";

const campo = (n: string) => obtenerObjeto("candidatos")!.campos.find((c) => c.nombre === n)!;
const valores = (n: string) => campo(n).opciones!.map((o) => o.valor) as [string, ...string[]];
const DECIDE: Record<Decision, string> = { si: "Sí califica", no: "No califica", seguimiento: "Retomarlo después", no_contesto: "No contestó" };
const listaDeLeads = z.array(z.uuid()).min(1).max(50).describe("Las fichas de los leads: [\"L1\", \"L2\"].");

const decision = {
  decision: z.enum(DECISIONES as [Decision, ...Decision[]]),
  motivo: z.enum(MOTIVOS.map((m) => m.valor) as [string, ...string[]]).optional().describe("Solo si la decisión es «no»."),
  dias: z.number().int().optional().describe("Solo para «seguimiento»: 1, 3, 7 o 30."),
  nota: corto(2000).optional(),
};
type DatosDecision = { decision: Decision; motivo?: string; dias?: number; nota?: string };
async function lineasDecision(a: DatosDecision): Promise<[string, unknown][]> {
  if (a.dias !== undefined && !esPlazo(a.dias)) throw new ErrorHerramienta("El seguimiento puede ser en 1, 3, 7 o 30 días.");
  const { perfil } = await obtenerConfiguracion();
  return [
    ["Decisión", DECIDE[a.decision]],
    ["Motivo", a.decision === "no" ? etiquetaMotivo(a.motivo ?? null, perfil === "machea") : null],
    ["Cuándo", a.decision === "seguimiento" ? PLAZOS.find((p) => p.dias === (a.dias ?? 3))?.etiqueta : null],
    ["Nota", a.nota],
  ];
}

/** Los leads de una lista, sin repetidos y solo los que esta persona puede ver. */
async function leadsDe(ids: string[]) {
  const unicos = [...new Set(ids)];
  const todos = await Promise.all(unicos.map(leadDe));
  return { ids: unicos, linea: ["Leads", `${todos.length}: ${varios(todos.map((l) => l.nombre))}`] as [string, string] };
}

export const LEADS: HerramientaMachi[] = [
  definir({
    nombre: "calificar_lead",
    titulo: "Calificar un lead",
    descripcion: "Anota la decisión sobre un lead: si (califica), no (no califica, con su motivo), seguimiento (retomarlo en unos días) o no_contesto.",
    entrada: z.object({ id: lead, ...decision }),
    grupo: "base",
    escribe: true,
    icono: "BadgeCheck",
    hecho: "Listo, quedó anotado.",
    async preparar(a) {
      const l = await leadDe(a.id);
      return { lineas: lineas(["Lead", l.nombre], ...(await lineasDecision(a))) };
    },
    async hacer(a, u) {
      if (a.dias !== undefined && !esPlazo(a.dias)) throw new ErrorHerramienta("El seguimiento puede ser en 1, 3, 7 o 30 días.");
      const { perfil } = await obtenerConfiguracion();
      await aplicarDecision(a.id, a.decision, { motivo: a.motivo ?? null, nota: a.nota ?? null, dias: a.dias, deEmpresas: perfil === "machea" }, u.id);
      return { calificado: true };
    },
  }),
  definir({
    nombre: "filtrar_leads",
    titulo: "Filtrar leads",
    descripcion: "Lista leads con filtros finos: por asesor, por lo que sigue con ellos (hoy, atrasado, cita, despues, nada) y por cuándo llegaron. Dice qué sigue con cada uno.",
    entrada: z.object({
      siguiente: z.enum(["hoy", "atrasado", "cita", "despues", "nada"]).optional().describe("nada = sin próximo paso."),
      llego: z.enum(["hoy", "7", "30", "antes"]).optional().describe("En días; antes = hace más de 30."),
      estado: z.enum(valores("estado")).optional(),
      temperatura: z.enum(valores("valoracion")).optional(),
      asesor: ref("Quién lo lleva", "P").optional(),
      limite: z.number().int().min(1).max(50).default(15),
    }),
    grupo: "leads",
    async hacer(a, u) {
      const igual = (c: string, valor: string | undefined): Condicion[] => (valor ? [{ campo: c, operador: "igual", valor }] : []);
      const asesor = a.asesor ? await personaDe(a.asesor, u, true) : null;
      const filtros = [...igual("siguiente", a.siguiente), ...igual("llego", a.llego), ...igual("estado", a.estado), ...igual("valoracion", a.temperatura), ...igual("propietarioId", asesor?.id)];
      const r = await repo.listar("candidatos", { vista: repo.SIN_VISTA, filtros, orden: "creadoEn", direccion: "desc", porPagina: a.limite, usuarioId: u.id });
      const pasos = await proximosPasos(r.filas.map((f) => f.id));
      const nombres = puede(u.rol, "ver_todo") ? await repo.nombresDeIds("usuarios", [...new Set(r.filas.flatMap((f) => (typeof f.propietarioId === "string" ? [f.propietarioId] : [])))]) : null;
      return {
        total: r.total,
        leads: r.filas.map((f) => {
          const paso = pasoEnPalabras(pasos[f.id], String(f.estado), new Date());
          const dueno = typeof f.propietarioId === "string" ? nombres?.get(f.propietarioId) : undefined;
          return { id: f.id, nombre: nombreDe(f), estado: f.estado, temperatura: f.valoracion ?? null, interes: f.interes ?? null, llego: f.creadoEn instanceof Date ? aHoraLocal(f.creadoEn) : null, sigue: paso ? `${paso.que}, ${paso.cuando}` : null, asesor: dueno ? new Cosa("P", f.propietarioId as string, dueno) : null };
        }),
      };
    },
  }),
  definir({
    nombre: "pendientes_de_leads",
    titulo: "Leads pendientes",
    descripcion: "Cuántos leads faltan por calificar y qué calificados siguen sin cita.",
    entrada: z.object({}),
    grupo: "leads",
    async hacer() {
      const [cola, sin] = await Promise.all([contarPorCalificar(), calificadosSinCita(8)]);
      return { por_calificar: cola, calificados_sin_cita: { total: sin.total, primeros: sin.leads.map(({ asesor: _a, ...l }) => l) } };
    },
  }),
  definir({
    nombre: "proximo_paso",
    titulo: "Dejar el próximo paso",
    descripcion: "Deja anotado cuándo se retoma un lead y para qué. Si ya tenía una llamada pendiente, la mueve en vez de repetirla.",
    entrada: z.object({ lead_id: lead, fecha, asunto: corto(200).optional().describe("Qué hay que hacer. Por ejemplo: Volver a llamar.") }),
    grupo: "leads",
    escribe: true,
    icono: "CalendarClock",
    hecho: "Listo, quedó el próximo paso.",
    async preparar(a) {
      const l = await leadDe(a.lead_id);
      if (l.noContactar) throw new ErrorHerramienta("Esa persona pidió que no la contacten.");
      if (a.fecha < fechaLocal()) throw new ErrorHerramienta("Esa fecha ya pasó.");
      return { lineas: lineas(["Lead", l.nombre], ["Qué sigue", a.asunto ?? "Hacer seguimiento"], ["Cuándo", diaEnPalabras(a.fecha)]) };
    },
    async hacer(a, u): Promise<Hecho> {
      await programarPaso(a.lead_id, a.fecha, a.asunto ?? null, u);
      return {};
    },
  }),
  definir({
    nombre: "calificar_varios",
    titulo: "Calificar varios leads",
    descripcion: "La misma decisión para varios leads de una vez.",
    entrada: z.object({ leads: listaDeLeads, ...decision }),
    grupo: "leads",
    escribe: true,
    icono: "BadgeCheck",
    async preparar(a) {
      const l = await leadsDe(a.leads);
      return { args: { ...a, leads: l.ids }, titulo: `Calificar ${plural(l.ids.length, "lead", "leads")}`, lineas: lineas(l.linea, ...(await lineasDecision(a))) };
    },
    async hacer(a): Promise<Hecho> {
      return { mensaje: (await exigir(calificarVarios(a.leads, a.decision, { motivo: a.motivo, nota: a.nota, dias: a.dias }))).mensaje };
    },
  }),
  definir({
    nombre: "asignar_leads",
    titulo: "Asignar leads",
    descripcion: "Le pasa uno o varios leads a alguien del equipo.",
    entrada: z.object({ leads: listaDeLeads, persona: ref("Quién los va a llevar", "P") }),
    grupo: "leads",
    escribe: true,
    permiso: "repartir",
    icono: "ArrowRightLeft",
    async preparar(a, u) {
      const [l, p] = [await leadsDe(a.leads), await personaDe(a.persona, u)];
      if (!puede(p.rol, "escribir")) throw new ErrorHerramienta("Esa persona tiene rol de solo lectura: no puede atender leads.");
      return { args: { leads: l.ids, persona: p.id }, titulo: `Asignar ${plural(l.ids.length, "lead", "leads")}`, lineas: lineas(l.linea, ["Pasan a", p.nombre]) };
    },
    async hacer(a, u): Promise<Hecho> {
      const p = await personaDe(a.persona, u);
      if (!puede(p.rol, "escribir")) throw new ErrorHerramienta("Esa persona tiene rol de solo lectura: no puede atender leads.");
      return { mensaje: (await exigir(cambiarPropietario("candidatos", a.leads, p.id))).mensaje };
    },
  }),
  definir({
    nombre: "eliminar_leads",
    titulo: "Eliminar leads",
    descripcion: "Borra leads para siempre. Solo si la persona pidió borrarlos; si solo no sirven, es mejor calificarlos con «no».",
    entrada: z.object({ leads: listaDeLeads }),
    grupo: "leads",
    escribe: true,
    peligro: true,
    permiso: "eliminar",
    icono: "Trash2",
    async preparar(a): Promise<Tarjeta> {
      const l = await leadsDe(a.leads);
      return { args: { leads: l.ids }, titulo: `Eliminar ${plural(l.ids.length, "lead", "leads")}`, lineas: lineas(l.linea), aviso: "Se borran para siempre, con lo que contestaron. Si solo no te sirven, mejor márcalos como «No califica»." };
    },
    async hacer(a): Promise<Hecho> {
      return { mensaje: (await exigir(eliminarRegistros("candidatos", a.leads))).mensaje };
    },
  }),
];

/** Las tres de leads y tareas que vienen del conector de Claude, con su tarjeta. */
export const TARJETAS: Record<string, Pick<HerramientaMachi, "icono" | "hecho"> & { preparar: (a: Record<string, string | undefined>, u: { id: string }) => Promise<Tarjeta> }> = {
  crear_lead: {
    icono: "UserPlus",
    hecho: "Listo, creé el lead.",
    async preparar(a, u) {
      if (!a.telefono && !a.correo) throw new ErrorHerramienta("Hace falta un teléfono o un correo. Pídeselo a la persona.");
      const ya = await repo.listar("candidatos", { vista: repo.SIN_VISTA, q: a.telefono ?? a.correo, filtros: [], orden: "creadoEn", direccion: "desc", porPagina: 1, usuarioId: u.id });
      return {
        lineas: lineas(["Nombre", [a.nombre, a.apellidos].filter(Boolean).join(" ")], ["Teléfono", a.telefono], ["Correo", a.correo], ["Busca", a.interes], ["Nota", a.nota]),
        ...(ya.total ? { aviso: "Ya hay un lead con ese dato. Míralo antes de crear otro." } : {}),
      };
    },
  },
  actualizar_lead: {
    icono: "Pencil",
    hecho: "Listo, actualicé el lead.",
    async preparar(a) {
      const l = await leadDe(a.id!);
      const opcion = (n: string, v: string | undefined) => v && (campo(n).opciones?.find((o) => o.valor === v)?.etiqueta ?? v);
      const cambios = lineas(["Estado", opcion("estado", a.estado)], ["Temperatura", opcion("valoracion", a.temperatura)], ["Interés", a.interes], ["Nota nueva", a.agregar_nota], ["No contactar", a.no_contactar ? "Pidió que no lo contacten más" : null]);
      if (!cambios.length) throw new ErrorHerramienta("No quedó claro qué cambiar. Pregúntaselo a la persona.");
      return { lineas: [{ etiqueta: "Lead", valor: l.nombre }, ...cambios] };
    },
  },
};

/** Una tarea con o sin lead, para uno mismo o para alguien del equipo. */
export const CREAR_TAREA = definir({
  nombre: "crear_tarea",
  titulo: "Crear una tarea",
  descripcion: "Deja una tarea o un recordatorio de llamada, con o sin lead. No llama a nadie.",
  entrada: z.object({
    asunto: corto(200),
    lead_id: lead.optional(),
    tipo: z.enum(["llamada", "tarea"]).optional().describe("Con lead, llamada si no se dice otra cosa."),
    vence: fecha.optional().describe("AAAA-MM-DD. Sin fecha, mañana."),
    comentarios: corto(2000).optional(),
    para: ref("Para quién es, si no es para quien pregunta", "P").optional(),
  }),
  grupo: "base",
  escribe: true,
  icono: "ListChecks",
  hecho: "Listo, quedó la tarea.",
  async preparar(a, u): Promise<Tarjeta> {
    const l = a.lead_id ? await leadDe(a.lead_id) : null;
    const p = a.para ? await personaDe(a.para, u) : null;
    if (p && p.id !== u.id && !puede(u.rol, "repartir")) throw new ErrorHerramienta("Tu rol solo puede crear tareas propias.");
    if (a.vence && a.vence < fechaLocal()) throw new ErrorHerramienta("Esa fecha ya pasó.");
    const tipo = a.tipo ?? (l ? "llamada" : "tarea");
    return {
      args: { ...a, tipo, ...(p ? { para: p.id } : {}) },
      lineas: lineas(["Lead", l?.nombre], ["Tarea", a.asunto], ["Tipo", tipo === "tarea" ? "Tarea" : "Llamada"], ["Vence", diaEnPalabras(a.vence ?? hoyMas(1))], ["Comentario", a.comentarios], ["Para", p && p.id !== u.id ? p.nombre : null]),
      ...(l?.noContactar ? { aviso: "Esta persona pidió que no la contacten." } : {}),
    };
  },
  async hacer(a, u): Promise<Hecho> {
    if (a.lead_id) await leadDe(a.lead_id);
    const p = a.para ? await personaDe(a.para, u) : null;
    if (p && p.id !== u.id && !puede(u.rol, "repartir")) throw new ErrorHerramienta("Tu rol solo puede crear tareas propias.");
    const id = await repo.crear(
      "tareas",
      { asunto: a.asunto, tipo: a.tipo ?? (a.lead_id ? "llamada" : "tarea"), fechaVencimiento: a.vence ?? hoyMas(1), comentarios: a.comentarios, estado: "no_iniciada", prioridad: "normal", ...(p ? { propietarioId: p.id } : {}), ...(a.lead_id ? { quienObjeto: "candidatos", quienId: a.lead_id } : {}) },
      u.id,
    );
    return { nuevo: new Cosa("A", id, a.asunto) };
  },
});
