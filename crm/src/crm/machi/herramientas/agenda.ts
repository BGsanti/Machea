import { z } from "zod";
import { puede } from "@/auth/permisos";
import { aHoraLocal, desdeHoraLocal, fechaLocal, sumarDias } from "../../fechas";
import { eliminarRegistros } from "../../servidor/acciones";
import { eventosEntre, tareasAbiertas } from "../../servidor/consultas";
import * as repo from "../../servidor/repositorio";
import { agendar, anotarResultado, citasPorCerrar, mover, ocupadasEl } from "../../servidor/seguimiento-datos";
import { ConVista, corto, definir, ErrorHerramienta, exigir, fecha, ficha, lead, leadDe, lineas, momento, personaDe, plural, ref, varios, type Hecho, type HerramientaMachi, type Tarjeta } from "../nucleo";
import { cuando, diaEnPalabras } from "../palabras";
import { Cosa } from "../privacidad";
import type { Usuario } from "@/db/contexto";
import type { Vista } from "../tipos";

const cita = ficha("La cita", "E", "agenda o citas_por_cerrar");
const VER_AGENDA = { texto: "Ver la agenda", href: "/ventas/p/calendario" };
const VER_TAREAS = { texto: "Ver mis tareas", href: "/ventas/o/tareas?vista=mias_abiertas" };

async function citaDe(id: string) {
  const c = await repo.obtener("eventos", id);
  if (!c || !(c.inicio instanceof Date) || !(c.fin instanceof Date)) throw new ErrorHerramienta("Esa cita ya no existe, o no es tuya.");
  return { asunto: String(c.asunto), inicio: c.inicio, fin: c.fin, minutos: Math.round((c.fin.getTime() - c.inicio.getTime()) / 60_000), propietarioId: c.propietarioId as string | null };
}
const choqueCon = (inicio: Date, minutos: number, quien: string, menos?: string) =>
  eventosEntre(inicio, new Date(inicio.getTime() + minutos * 60_000 - 1), quien, true).then((x) => x.find((e) => e.fin > inicio && !e.todoElDia && e.id !== menos));

/** El día completo de quien atiende, con la cita nueva puesta. */
async function diaCon(quien: string, inicio: string, minutos: number, asunto: string, menos?: string): Promise<Vista> {
  const dia = inicio.slice(0, 10);
  const desde = desdeHoraLocal(`${dia}T00:00`)!;
  const filas = await eventosEntre(desde, new Date(desde.getTime() + 864e5 - 1), quien, true);
  const fin = aHoraLocal(new Date(desdeHoraLocal(inicio)!.getTime() + minutos * 60_000));
  return {
    tipo: "dia",
    fecha: dia,
    citas: [...filas.filter((e) => e.id !== menos && !e.todoElDia).map((e) => ({ asunto: e.asunto, inicio: aHoraLocal(e.inicio), fin: aHoraLocal(e.fin) })), { asunto, inicio, fin, nueva: true }].sort((x, y) => x.inicio.localeCompare(y.inicio)),
  };
}

function horaBuena(local: string): Date {
  const inicio = desdeHoraLocal(local);
  if (!inicio) throw new ErrorHerramienta("Esa fecha no existe.");
  if (inicio.getTime() < Date.now()) throw new ErrorHerramienta("Esa hora ya pasó.");
  return inicio;
}

async function atiende(pedida: string | undefined, u: Usuario) {
  const p = pedida ? await personaDe(pedida, u) : { id: u.id, nombre: u.nombre, rol: u.rol };
  if (p.id !== u.id && !puede(u.rol, "ver_todo")) throw new ErrorHerramienta("Tu rol solo puede agendar en su propia agenda.");
  return p;
}

export const AGENDAR = definir({
  nombre: "agendar_cita",
  titulo: "Agendar una cita",
  descripcion: "Pone una cita en la agenda del CRM: con un lead, con alguien nuevo (lo crea) o sin nadie. No le avisa a la persona.",
  entrada: z.object({
    lead_id: lead.optional(),
    persona_nueva: z.object({ nombre: corto(120), telefono: corto(40).optional(), correo: z.email().optional() }).optional().describe("Solo si todavía no es un lead."),
    asunto: corto(120).describe("De qué es: Visita, Demo, Llamada. Sin el nombre de la persona."),
    inicio: momento,
    minutos: z.number().int().min(10).max(480).default(60),
    lugar: corto(200).optional(),
    nota: corto(2000).optional(),
    atiende: ref("Quién la atiende, si no es quien pregunta", "P").optional(),
    aunque_se_cruce: z.literal(true).optional().describe("Solo si la persona ya sabe que se cruza y la quiere igual."),
  }),
  grupo: "base",
  escribe: true,
  icono: "CalendarCheck",
  hecho: "Listo, quedó en la agenda.",
  async preparar(a, u): Promise<Tarjeta> {
    const inicio = horaBuena(a.inicio);
    const p = await atiende(a.atiende, u);
    const l = a.lead_id ? await leadDe(a.lead_id) : null;
    if (!a.aunque_se_cruce) {
      const choque = await choqueCon(inicio, a.minutos, p.id);
      if (choque) throw new ErrorHerramienta(`A esa hora ya ${p.id === u.id ? "tienes" : "tiene"} «${choque.privado && choque.propietarioId !== u.id ? "una cita privada" : choque.asunto}» (${cuando(aHoraLocal(choque.inicio))}).`);
    }
    const nombre = l?.nombre ?? a.persona_nueva?.nombre;
    // El CRM le pone «con <nombre>» al asunto: si la IA ya lo escribió, sobra.
    const asunto = nombre ? a.asunto.replace(new RegExp(`\\s+(?:con|a|de)\\s+${nombre.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*$`, "i"), "") : a.asunto;
    return {
      args: { ...a, asunto, ...(l ? { persona_nueva: undefined } : {}), ...(p.id !== u.id ? { atiende: p.id } : { atiende: undefined }) },
      lineas: lineas(["Con", nombre], ["Teléfono", l ? null : a.persona_nueva?.telefono], ["Correo", l ? null : a.persona_nueva?.correo], ["Cita", asunto], ["Cuándo", cuando(a.inicio)], ["Dura", `${a.minutos} min`], ["Lugar", a.lugar], ["Nota", a.nota], ["Atiende", p.id === u.id ? null : p.nombre]),
      aviso: l?.noContactar ? "Esta persona pidió que no la contacten." : !l && a.persona_nueva ? "También queda como lead. A la persona le avisas tú." : "Queda en la agenda. A la persona le avisas tú.",
      vista: await diaCon(p.id, a.inicio, a.minutos, nombre ? `${asunto} con ${nombre}` : asunto),
    };
  },
  async hacer(a, u): Promise<Hecho> {
    const p = await atiende(a.atiende, u);
    const n = a.persona_nueva;
    const r = await agendar(
      { quien: a.lead_id ? { tipo: "lead", id: a.lead_id } : n ? { tipo: "nuevo", nombre: n.nombre, telefono: n.telefono, email: n.correo } : null, inicio: a.inicio, minutos: a.minutos, tipo: a.asunto, lugar: a.lugar, nota: a.nota, atiendeId: p.id, aunqueSeCruce: a.aunque_se_cruce },
      u,
    );
    if (!r.ok) throw new ErrorHerramienta(r.mensaje);
    return { ...(r.eventoId ? { nuevo: new Cosa("E", r.eventoId, r.asunto) } : {}), enlace: VER_AGENDA };
  },
});

export const AGENDA: HerramientaMachi[] = [
  definir({
    nombre: "agenda",
    titulo: "Agenda",
    descripcion: "Las citas entre dos fechas. Sin fechas, las de los próximos 7 días. Con quién es cada una y quién la atiende.",
    entrada: z.object({ desde: fecha.optional(), hasta: fecha.optional(), persona: ref("Solo las de esta persona", "P").optional() }),
    grupo: "agenda",
    async hacer(a, u) {
      const desde = a.desde ?? fechaLocal();
      const hasta = a.hasta ?? (a.desde ? a.desde : sumarDias(desde, 7));
      if (!desdeHoraLocal(`${desde}T00:00`) || !desdeHoraLocal(`${hasta}T00:00`) || hasta < desde || hasta > sumarDias(desde, 92)) throw new ErrorHerramienta("Pide un rango de hasta tres meses.");
      const p = a.persona ? await personaDe(a.persona, u, true) : null;
      const todas = await eventosEntre(desdeHoraLocal(`${desde}T00:00`)!, desdeHoraLocal(`${sumarDias(hasta, 1)}T00:00`)!, u.id, !puede(u.rol, "ver_todo"));
      const filas = p ? todas.filter((e) => e.propietarioId === p.id) : todas;
      const de = (objeto: string, ids: (string | null)[]) => repo.nombresDeIds(objeto, [...new Set(ids.filter((x): x is string => Boolean(x)))]);
      const [leads, gente] = await Promise.all([de("candidatos", filas.map((e) => (e.quienObjeto === "candidatos" ? e.quienId : null))), de("usuarios", filas.map((e) => e.propietarioId))]);
      const datos = {
        desde,
        hasta,
        citas: filas.slice(0, 40).map((e) => ({
          cita: new Cosa("E", e.id, e.asunto),
          asunto: e.asunto,
          inicio: aHoraLocal(e.inicio),
          fin: aHoraLocal(e.fin),
          lugar: e.ubicacion,
          con: e.quienId && leads.has(e.quienId) ? new Cosa("L", e.quienId, leads.get(e.quienId)!) : null,
          atiende: e.propietarioId && e.propietarioId !== u.id && gente.has(e.propietarioId) ? new Cosa("P", e.propietarioId, gente.get(e.propietarioId)!) : null,
        })),
      };
      return desde === hasta ? new ConVista(datos, { tipo: "dia", fecha: desde, citas: datos.citas.map(({ asunto, inicio, fin }) => ({ asunto, inicio, fin })) }) : datos;
    },
  }),
  definir({
    nombre: "horas_ocupadas",
    titulo: "Mirar horas libres",
    descripcion: "Las horas ya ocupadas de un día. Úsala para proponer una hora libre.",
    entrada: z.object({ dia: fecha, persona: ref("De quién", "P").optional() }),
    grupo: "agenda",
    async hacer(a, u) {
      const p = await atiende(a.persona, u);
      return { dia: a.dia, ocupadas: (await ocupadasEl(a.dia, p.id, u)).map((x) => ({ de: x.inicio.slice(11), a: x.fin.slice(11) })) };
    },
  }),
  definir({
    nombre: "mover_cita",
    titulo: "Mover una cita",
    descripcion: "Le cambia el día o la hora a una cita.",
    entrada: z.object({ cita, inicio: momento, minutos: z.number().int().min(10).max(480).optional().describe("Si no se dice, dura lo mismo."), aunque_se_cruce: z.literal(true).optional() }),
    grupo: "agenda",
    escribe: true,
    icono: "CalendarClock",
    async preparar(a, u) {
      const c = await citaDe(a.cita);
      const inicio = horaBuena(a.inicio);
      const minutos = a.minutos ?? c.minutos;
      const quien = c.propietarioId ?? u.id;
      if (!a.aunque_se_cruce && (await choqueCon(inicio, minutos, quien, a.cita))) throw new ErrorHerramienta("A esa hora ya hay otra cita. Mira las horas libres y ofrece otra.");
      return {
        args: { ...a, minutos },
        lineas: lineas(["Cita", c.asunto], ["Estaba", cuando(aHoraLocal(c.inicio))], ["Queda", cuando(a.inicio)], ["Dura", minutos === c.minutos ? null : `${minutos} min`]),
        aviso: "A la persona le avisas tú.",
        vista: await diaCon(quien, a.inicio, minutos, c.asunto, a.cita),
      };
    },
    async hacer(a, u): Promise<Hecho> {
      const c = await citaDe(a.cita);
      return { mensaje: `${(await exigir(mover(a.cita, a.inicio, a.minutos ?? c.minutos, a.aunque_se_cruce ?? false, u))).mensaje}.`.replace(/\.\.$/, "."), enlace: VER_AGENDA };
    },
  }),
  definir({
    nombre: "cancelar_cita",
    titulo: "Cancelar una cita",
    descripcion: "Quita una cita de la agenda.",
    entrada: z.object({ cita }),
    grupo: "agenda",
    escribe: true,
    peligro: true,
    permiso: "eliminar",
    icono: "CalendarDays",
    hecho: "Listo, cancelé la cita.",
    async preparar(a) {
      const c = await citaDe(a.cita);
      return { lineas: lineas(["Cita", c.asunto], ["Era", cuando(aHoraLocal(c.inicio))]), aviso: "Se borra de la agenda. A la persona le avisas tú." };
    },
    async hacer(a): Promise<Hecho> {
      await citaDe(a.cita);
      await exigir(eliminarRegistros("eventos", [a.cita]));
      return { enlace: VER_AGENDA };
    },
  }),
  definir({
    nombre: "citas_por_cerrar",
    titulo: "Citas por cerrar",
    descripcion: "Mis citas con leads que ya pasaron y nadie ha dicho cómo salieron.",
    entrada: z.object({}),
    grupo: "agenda",
    async hacer(_a, u) {
      return { citas: (await citasPorCerrar(u, 10)).map((c) => ({ cita: new Cosa("E", c.id, c.asunto), asunto: c.asunto, fue: aHoraLocal(new Date(c.inicio)), con: new Cosa("L", c.leadId, c.nombre) })) };
    },
  }),
  definir({
    nombre: "resultado_cita",
    titulo: "Anotar cómo salió una cita",
    descripcion: "Anota si la persona asistió a una cita que ya pasó. Deja puesto lo que sigue: hacerle seguimiento, o volver a agendar.",
    entrada: z.object({ cita, asistio: z.boolean() }),
    grupo: "agenda",
    escribe: true,
    icono: "CircleCheck",
    async preparar(a) {
      const c = await citaDe(a.cita);
      if (c.inicio.getTime() > Date.now()) throw new ErrorHerramienta("Esa cita todavía no ha pasado.");
      return { lineas: lineas(["Cita", c.asunto], ["Fue", cuando(aHoraLocal(c.inicio))], ["Resultado", a.asistio ? "Asistió" : "No asistió"], ["Queda", a.asistio ? "Una llamada de seguimiento" : "Una llamada para volver a agendar"]) };
    },
    async hacer(a, u): Promise<Hecho> {
      const r = await anotarResultado(a.cita, a.asistio ? "asistio" : "no_asistio", u);
      return { mensaje: a.asistio ? "Listo. Te dejé la llamada de seguimiento." : "Listo. Te dejé la llamada para volver a agendar.", enlace: { texto: "Ver el lead", href: `/ventas/o/candidatos/${r.leadId}` } };
    },
  }),
  definir({
    nombre: "mis_tareas",
    titulo: "Mis tareas",
    descripcion: "Las tareas pendientes de quien pregunta, con la fecha y el lead.",
    entrada: z.object({}),
    grupo: "agenda",
    async hacer(_a, u) {
      const filas = await tareasAbiertas(u.id, 30);
      const leads = await repo.nombresDeIds("candidatos", [...new Set(filas.flatMap((t) => (t.quienObjeto === "candidatos" && t.quienId ? [t.quienId] : [])))]);
      const hoy = fechaLocal();
      return { tareas: filas.map((t) => ({ tarea: new Cosa("A", t.id, t.asunto), asunto: t.asunto, tipo: t.tipo, vence: t.fechaVencimiento, atrasada: Boolean(t.fechaVencimiento && t.fechaVencimiento < hoy), con: t.quienId && leads.has(t.quienId) ? new Cosa("L", t.quienId, leads.get(t.quienId)!) : null })) };
    },
  }),
  definir({
    nombre: "completar_tareas",
    titulo: "Completar tareas",
    descripcion: "Marca como hechas una o varias tareas.",
    entrada: z.object({ tareas: z.array(z.uuid()).min(1).max(30).describe("Las fichas de las tareas: [\"A1\"]. Salen de mis_tareas.") }),
    grupo: "agenda",
    escribe: true,
    icono: "ListChecks",
    async preparar(a) {
      const t = await Promise.all([...new Set(a.tareas)].map(tareaDe));
      return { args: { tareas: t.map((x) => x.id) }, titulo: t.length === 1 ? "Completar una tarea" : `Completar ${t.length} tareas`, lineas: lineas([t.length === 1 ? "Tarea" : "Tareas", varios(t.map((x) => x.asunto))]) };
    },
    async hacer(a, u): Promise<Hecho> {
      for (const id of a.tareas) await repo.actualizar("tareas", (await tareaDe(id)).id, { estado: "completada" }, u.id);
      return { mensaje: `Listo, ${plural(a.tareas.length, "tarea hecha", "tareas hechas")}.`, enlace: VER_TAREAS };
    },
  }),
  definir({
    nombre: "mover_tarea",
    titulo: "Cambiar la fecha de una tarea",
    descripcion: "Pasa una tarea para otro día.",
    entrada: z.object({ tarea: ficha("La tarea", "A", "mis_tareas"), fecha }),
    grupo: "agenda",
    escribe: true,
    icono: "CalendarClock",
    hecho: "Listo, cambié la fecha.",
    async preparar(a) {
      const t = await tareaDe(a.tarea);
      if (a.fecha < fechaLocal()) throw new ErrorHerramienta("Esa fecha ya pasó.");
      return { lineas: lineas(["Tarea", t.asunto], ["Queda para", diaEnPalabras(a.fecha)]) };
    },
    async hacer(a, u): Promise<Hecho> {
      if (a.fecha < fechaLocal()) throw new ErrorHerramienta("Esa fecha ya pasó.");
      await repo.actualizar("tareas", (await tareaDe(a.tarea)).id, { fechaVencimiento: a.fecha }, u.id);
      return { enlace: VER_TAREAS };
    },
  }),
];

async function tareaDe(id: string) {
  const t = await repo.obtener("tareas", id);
  if (!t) throw new ErrorHerramienta("Esa tarea ya no existe, o no es tuya.");
  return { id: t.id, asunto: String(t.asunto) };
}
