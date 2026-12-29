import { z } from "zod";
import { puede } from "@/auth/permisos";
import type { Usuario } from "@/db/contexto";
import { informeDeCanales } from "../canales/informe";
import { listarCanales, toquesDe } from "../canales/datos";
import { raizPublica } from "../conexiones/raiz";
import { filtroDe, leadsFrios } from "../conexiones/reactivar";
import { aHoraLocal, desdeHoraLocal, esFechaValida, fechaLocal, hoyMas, sumarDias } from "../fechas";
import { cuando } from "../machi/palabras";
import { obtenerObjeto } from "../objetos";
import { eventosEntre, obtenerConfiguracion, tareasAbiertas } from "../servidor/consultas";
import { datosMiDia, medidorRespuesta } from "../servidor/panel";
import * as repo from "../servidor/repositorio";
import type { Condicion, FilaRegistro } from "../tipos";

/**
 * Lo que Claude puede hacer en el CRM. Cada herramienta corre como la persona que la conectó, así que pasa por los mismos
 * permisos de las pantallas: un asesor solo ve lo suyo. No hay ninguna que borre, llame o mande mensajes.
 */
export interface Herramienta {
  nombre: string;
  titulo: string;
  descripcion: string;
  entrada: z.ZodObject;
  /** Cambia algo en el CRM: solo aparece si la persona lo permitió al conectar. */
  escribe?: boolean;
  permiso?: Parameters<typeof puede>[1];
  hacer: (a: never, u: Usuario) => Promise<unknown>;
}

const opciones = (campo: string) => {
  const c = obtenerObjeto("candidatos")!.campos.find((x) => x.nombre === campo);
  return (c?.opciones ?? []).map((o) => o.valor) as [string, ...string[]];
};
const id = z.uuid().describe("El id del lead, como lo devuelve buscar_leads.");
const dia = z.string().refine(esFechaValida, "Usa AAAA-MM-DD.");
const momento = z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, "Usa AAAA-MM-DDTHH:MM, hora de Colombia.");
const corto = (max: number) => z.string().trim().min(1).max(max);

const enlace = (leadId: string) => `${raizPublica()}/ventas/o/candidatos/${leadId}`;
const nombreDe = (f: FilaRegistro) => [f.nombre, f.apellidos].filter((x) => x && x !== "(sin apellido)").join(" ") || "Sin nombre";
const hora = (d: unknown) => (d instanceof Date ? aHoraLocal(d) : null);
const resumen = (f: FilaRegistro) => ({
  id: f.id,
  nombre: nombreDe(f),
  telefono: f.telefono ?? null,
  correo: f.email ?? null,
  interes: f.interes ?? null,
  estado: f.estado,
  temperatura: f.valoracion ?? null,
  no_contactar: f.noContactar === true,
  llego: hora(f.creadoEn),
  enlace: enlace(f.id),
});
const cita = (e: { id: string; asunto: string; inicio: Date; fin: Date; ubicacion: string | null }) => ({ asunto: e.asunto, inicio: aHoraLocal(e.inicio), fin: aHoraLocal(e.fin), lugar: e.ubicacion });

/** Un mensaje que Claude le puede contar a la persona, sin detalles internos. */
export class ErrorHerramienta extends Error {
  constructor(m: string) {
    super(m);
    this.name = "ErrorHerramienta";
  }
}
async function leadVisible(leadId: string): Promise<FilaRegistro> {
  const f = await repo.obtener("candidatos", leadId);
  if (!f) throw new ErrorHerramienta("No encontré ese lead, o no es tuyo.");
  return f;
}

/** Que no haya otra cita suya a esa hora. */
export async function exigirHoraLibre(inicio: Date, minutos: number, usuarioId: string): Promise<void> {
  const choque = (await eventosEntre(inicio, new Date(inicio.getTime() + minutos * 60_000 - 1), usuarioId, true)).find((e) => e.fin > inicio);
  if (choque) throw new ErrorHerramienta(`A esa hora ya tienes «${choque.asunto}» (${cuando(aHoraLocal(choque.inicio))}).`);
}

function definir<E extends z.ZodObject>(h: Omit<Herramienta, "entrada" | "hacer"> & { entrada: E; hacer: (a: z.infer<E>, u: Usuario) => Promise<unknown> }): Herramienta {
  return h as unknown as Herramienta;
}

export const HERRAMIENTAS: Herramienta[] = [
  definir({
    nombre: "resumen_del_dia",
    titulo: "Resumen del día",
    descripcion: "Qué hay para hoy en el CRM: leads por contactar, citas, tareas pendientes y qué tan rápido se está respondiendo.",
    entrada: z.object({}),
    async hacer(_a, u) {
      const { slaMinutos } = await obtenerConfiguracion();
      const [d, tareas, equipo] = await Promise.all([datosMiDia(u.id, slaMinutos), tareasAbiertas(u.id, 30), puede(u.rol, "ver_todo") ? medidorRespuesta(null, slaMinutos) : null]);
      const hoy = fechaLocal();
      return {
        fecha: hoy,
        por_contactar: { total: d.totalPorContactar, primeros: d.porContactar.map((l) => ({ id: l.id, nombre: l.nombre, telefono: l.telefono, interes: l.interes, minutos_esperando: l.minutos, enlace: enlace(l.id) })) },
        citas_hoy: d.citasHoy.map(cita),
        proximas_citas: d.proximasCitas.slice(0, 5).map(cita),
        tareas: tareas.map((t) => ({ asunto: t.asunto, vence: t.fechaVencimiento, atrasada: Boolean(t.fechaVencimiento && t.fechaVencimiento < hoy), prioridad: t.prioridad })),
        mis_ultimos_7_dias: d.semana,
        ...(equipo ? { equipo_7_dias: { contactados_a_tiempo_pct: equipo.pct, mediana_minutos: equipo.medianaMin, meta_minutos: equipo.slaMinutos } } : {}),
      };
    },
  }),
  definir({
    nombre: "buscar_leads",
    titulo: "Buscar leads",
    descripcion: "Busca leads por nombre, teléfono, correo o interés, y por estado, temperatura o fecha de llegada. Devuelve los más recientes primero.",
    entrada: z.object({
      texto: z.string().trim().max(100).optional().describe("Nombre, teléfono, correo o lo que busca."),
      estado: z.enum(opciones("estado")).optional(),
      temperatura: z.enum(opciones("valoracion")).optional(),
      llegaron_desde: dia.optional().describe("AAAA-MM-DD, incluido."),
      limite: z.number().int().min(1).max(50).default(20),
    }),
    async hacer(a, u) {
      const filtros: Condicion[] = [];
      if (a.estado) filtros.push({ campo: "estado", operador: "igual", valor: a.estado });
      if (a.temperatura) filtros.push({ campo: "valoracion", operador: "igual", valor: a.temperatura });
      if (a.llegaron_desde) filtros.push({ campo: "creadoEn", operador: "mayor", valor: desdeHoraLocal(`${a.llegaron_desde}T00:00`)!.toISOString() });
      const r = await repo.listar("candidatos", { vista: repo.SIN_VISTA, q: a.texto, filtros, orden: "creadoEn", direccion: "desc", porPagina: a.limite, usuarioId: u.id });
      return { total: r.total, leads: r.filas.map(resumen) };
    },
  }),
  definir({
    nombre: "ver_lead",
    titulo: "Ver un lead",
    descripcion: "Todo sobre un lead: sus datos, lo que contestó, de dónde llegó y sus llamadas, tareas y citas.",
    entrada: z.object({ id }),
    async hacer(a, u) {
      const f = await leadVisible(a.id);
      const [act, toques] = await Promise.all([repo.actividadesDe(a.id), toquesDe(u.empresaId, a.id)]);
      const actividad = (x: repo.Actividad) => JSON.parse(JSON.stringify(x)) as unknown;
      return {
        ...resumen(f),
        ciudad: f.ciudad ?? null,
        notas: f.descripcion ?? null,
        respuestas: f.respuestas ?? [],
        llegadas: toques.map((t) => ({ cuando: aHoraLocal(t.creadoEn), canal: t.canal, campana: t.campana })),
        pendientes: act.pendientes.map(actividad),
        historial: act.pasadas.slice(0, 20).map(actividad),
      };
    },
  }),
  definir({
    nombre: "agenda",
    titulo: "Agenda",
    descripcion: "Las citas entre dos fechas. Sin fechas, las de los próximos 7 días.",
    entrada: z.object({ desde: dia.optional(), hasta: dia.optional() }),
    async hacer(a, u) {
      const desde = a.desde ?? fechaLocal();
      const hasta = a.hasta ?? sumarDias(desde, 7);
      if (hasta < desde || hasta > sumarDias(desde, 92)) throw new ErrorHerramienta("Pide un rango de hasta tres meses.");
      const filas = await eventosEntre(desdeHoraLocal(`${desde}T00:00`)!, desdeHoraLocal(`${sumarDias(hasta, 1)}T00:00`)!, u.id, !puede(u.rol, "ver_todo"));
      return { desde, hasta, citas: filas.map(cita) };
    },
  }),
  definir({
    nombre: "resultados_por_canal",
    titulo: "Resultados por canal",
    descripcion: "Qué trae cada canal y cada campaña: leads, calificados, citas, ventas e inversión anotada.",
    entrada: z.object({ dias: z.union([z.literal(7), z.literal(30), z.literal(90)]).default(30) }),
    permiso: "formularios",
    async hacer(a, u) {
      const [i, canales] = await Promise.all([informeDeCanales(a.dias), listarCanales(u.empresaId)]);
      const nombre = new Map(canales.map((c) => [c.id, c.nombre]));
      const de = (c: string | null) => (c ? (nombre.get(c) ?? "Otro") : "Sin identificar");
      return {
        dias: a.dias,
        total: i.total,
        costo_por_cita: i.costoPorCita,
        canales: i.porCanal.map(({ canalId, ...f }) => ({ canal: de(canalId), ...f })),
        campanas: i.campanas.slice(0, 40).map(({ canalId, ...f }) => ({ canal: de(canalId), ...f })),
      };
    },
  }),
  definir({
    nombre: "leads_para_reactivar",
    titulo: "Leads para reactivar",
    descripcion: "Leads que nadie contacta hace rato y todavía se pueden retomar. No incluye a quien pidió no ser contactado, ni a quien ya tiene algo pendiente.",
    entrada: z.object({ dias_sin_contacto: z.union([z.literal(30), z.literal(90), z.literal(180), z.literal(365)]).default(90), limite: z.number().int().min(1).max(50).default(20) }),
    async hacer(a, u) {
      const r = await leadsFrios(u.empresaId, filtroDe({ dias: a.dias_sin_contacto }), a.limite, puede(u.rol, "ver_todo") ? null : u.id);
      return { total: r.total, leads: r.filas.map((l) => ({ id: l.id, nombre: l.nombre, telefono: l.telefono, interes: l.interes, ultima_vez: aHoraLocal(new Date(l.ultimaVez)), enlace: enlace(l.id) })) };
    },
  }),
  definir({
    nombre: "crear_lead",
    titulo: "Crear un lead",
    descripcion: "Crea un lead nuevo. Busca antes con buscar_leads para no repetirlo.",
    entrada: z.object({
      nombre: corto(80),
      apellidos: z.string().trim().max(120).optional(),
      telefono: z.string().trim().max(40).optional(),
      correo: z.email().optional(),
      interes: z.string().trim().max(200).optional(),
      nota: z.string().trim().max(2000).optional(),
    }),
    escribe: true,
    async hacer(a, u) {
      if (!a.telefono && !a.correo) throw new ErrorHerramienta("Hace falta un teléfono o un correo.");
      const nuevo = await repo.crear("candidatos", { nombre: a.nombre, apellidos: a.apellidos || "(sin apellido)", telefono: a.telefono, email: a.correo, interes: a.interes, descripcion: a.nota, estado: "nuevo", origen: "otro" }, u.id);
      return { creado: true, id: nuevo, enlace: enlace(nuevo) };
    },
  }),
  definir({
    nombre: "actualizar_lead",
    titulo: "Actualizar un lead",
    descripcion: "Cambia el estado, la temperatura o el interés de un lead, le agrega una nota, o anota que pidió no ser contactado.",
    entrada: z.object({
      id,
      estado: z.enum(opciones("estado")).optional(),
      temperatura: z.enum(opciones("valoracion")).optional(),
      interes: corto(200).optional(),
      agregar_nota: corto(2000).optional().describe("Se suma a las notas que ya tiene, no las reemplaza."),
      no_contactar: z.literal(true).optional().describe("La persona pidió que no la contacten más."),
    }),
    escribe: true,
    async hacer({ id: leadId, ...a }, u) {
      const f = await leadVisible(leadId);
      const cambios: Record<string, unknown> = {};
      if (a.estado) cambios.estado = a.estado;
      if (a.temperatura) cambios.valoracion = a.temperatura;
      if (a.interes) cambios.interes = a.interes;
      if (a.no_contactar) cambios.noContactar = true;
      if (a.agregar_nota) cambios.descripcion = [f.descripcion, `${fechaLocal()} · ${a.agregar_nota}`].filter(Boolean).join("\n");
      if (!Object.keys(cambios).length) throw new ErrorHerramienta("No me dijiste qué cambiar.");
      await repo.actualizar("candidatos", leadId, cambios, u.id);
      return { actualizado: true, lead: resumen(await leadVisible(leadId)) };
    },
  }),
  definir({
    nombre: "crear_tarea",
    titulo: "Crear una tarea",
    descripcion: "Deja una tarea o un recordatorio de llamada sobre un lead, a tu nombre. No llama a nadie.",
    entrada: z.object({ lead_id: id, asunto: corto(200), tipo: z.enum(["llamada", "tarea"]).default("llamada"), vence: dia.optional().describe("AAAA-MM-DD. Sin fecha, mañana."), comentarios: z.string().trim().max(2000).optional() }),
    escribe: true,
    async hacer(a, u) {
      await leadVisible(a.lead_id);
      const vence = a.vence ?? hoyMas(1);
      await repo.crear("tareas", { asunto: a.asunto, tipo: a.tipo, fechaVencimiento: vence, comentarios: a.comentarios, estado: "no_iniciada", prioridad: "normal", quienObjeto: "candidatos", quienId: a.lead_id }, u.id);
      return { creada: true, vence };
    },
  }),
  definir({
    nombre: "agendar_cita",
    titulo: "Agendar una cita",
    descripcion: "Pone una cita con un lead en tu agenda del CRM. No le avisa a la persona: eso lo haces tú.",
    entrada: z.object({ lead_id: id, asunto: corto(200), inicio: momento.describe("AAAA-MM-DDTHH:MM, hora de Colombia."), minutos: z.number().int().min(10).max(480).default(60), lugar: z.string().trim().max(200).optional() }),
    escribe: true,
    async hacer(a, u) {
      await leadVisible(a.lead_id);
      const inicio = desdeHoraLocal(a.inicio);
      if (!inicio) throw new ErrorHerramienta("Esa fecha no existe.");
      if (inicio.getTime() < Date.now()) throw new ErrorHerramienta("Esa hora ya pasó.");
      const fin = new Date(inicio.getTime() + a.minutos * 60_000);
      await exigirHoraLibre(inicio, a.minutos, u.id);
      await repo.crear("eventos", { asunto: a.asunto, inicio, fin, ubicacion: a.lugar, quienObjeto: "candidatos", quienId: a.lead_id }, u.id);
      return { agendada: true, inicio: a.inicio, fin: aHoraLocal(fin) };
    },
  }),
];

/** Las que le tocan a esta persona: por lo que permitió al conectar y por su rol. */
export const herramientasDe = (u: Usuario, escribir: boolean) => HERRAMIENTAS.filter((h) => (!h.escribe || (escribir && puede(u.rol, "escribir"))) && (!h.permiso || puede(u.rol, h.permiso)));
