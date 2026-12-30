import { z } from "zod";
import { ETIQUETA_ROL, puede, puedeCambiarRol, rolDe } from "@/auth/permisos";
import { obtenerConfiguracion } from "../../servidor/consultas";
import { alternarActivo, alternarRecibeLeads, cambiarRol, guardarReparto, invitarMiembro, reasignarLeadsDe, revocarInvitacion } from "../../servidor/equipo";
import { equipoConCarga, invitacionesPendientes } from "../../servidor/equipo-consultas";
import { corto, definir, elegir, ErrorHerramienta, exigir, formData, lineas, personaDe, plural, ref, type Hecho, type HerramientaMachi } from "../nucleo";
import { Cosa } from "../privacidad";

const VER = { texto: "Ver el equipo", href: "/equipo" };
const persona = ref("La persona", "P");
const rol = z.enum(["gerente", "asesor", "lectura"]).describe("gerente ve todo y reparte; asesor atiende solo lo suyo; lectura solo mira.");
const TURNOS = /^(por )?turnos?$/i;

async function miembro(pedido: string) {
  return elegir(await equipoConCarga(), pedido, "a nadie del equipo", (x) => new Cosa("P", x.id, x.nombre));
}
/** «turnos» los reparte entre los asesores que reciben leads. */
async function destino(pedido: string, menos: string, u: { id: string; nombre: string; rol: string; empresaId: string; email: string }) {
  if (TURNOS.test(pedido.trim())) return { id: "turnos", nombre: "Por turnos, entre quienes reciben leads" };
  const p = await personaDe(pedido, u);
  if (p.id === menos) throw new ErrorHerramienta("Tiene que ser otra persona.");
  if (!puede(p.rol, "escribir")) throw new ErrorHerramienta("Esa persona tiene rol de solo lectura: no puede atender leads.");
  return p;
}

export const EQUIPO: HerramientaMachi[] = [
  definir({
    nombre: "ver_equipo",
    titulo: "Ver el equipo",
    descripcion: "Quién está en el equipo, su rol, si recibe leads, cuántos lleva y cuántos tiene atrasados. También las invitaciones pendientes y cómo se reparten los leads.",
    entrada: z.object({}),
    grupo: "equipo",
    permiso: "equipo",
    async hacer() {
      const [gente, inv, c] = await Promise.all([equipoConCarga(), invitacionesPendientes(), obtenerConfiguracion()]);
      return {
        reparto: c.reparto === "turnos" ? "por turnos" : "a mano",
        meta_de_respuesta_minutos: c.slaMinutos,
        personas: gente.map((x) => ({ persona: new Cosa("P", x.id, x.nombre), rol: ETIQUETA_ROL[rolDe(x.rol)], activa: x.activo, recibe_leads: x.recibeLeads, leads_abiertos: x.abiertos, sin_contactar: x.sinContactar, leads_atrasados: x.atrasados, tareas_vencidas: x.tareasVencidas })),
        invitaciones: inv.map((i) => ({ invitacion: new Cosa("I", i.id, i.nombre), rol: ETIQUETA_ROL[rolDe(i.rol)] })),
      };
    },
  }),
  definir({
    nombre: "invitar_persona",
    titulo: "Invitar a alguien",
    descripcion: "Crea una invitación al equipo. Al confirmar sale un enlace para mandárselo a la persona; no se envía solo.",
    entrada: z.object({ nombre: corto(80), correo: z.email(), rol }),
    grupo: "equipo",
    escribe: true,
    permiso: "equipo",
    icono: "UserPlus",
    async preparar(a, u) {
      if (!puedeCambiarRol(u.rol, "asesor", a.rol)) throw new ErrorHerramienta("Solo el dueño puede invitar a un gerente.");
      return { lineas: lineas(["Nombre", a.nombre], ["Correo", a.correo], ["Rol", ETIQUETA_ROL[a.rol]]), aviso: "Te doy un enlace para que se lo mandes tú. Se ve una sola vez y vence en 7 días." };
    },
    async hacer(a): Promise<Hecho> {
      const r = await exigir(invitarMiembro(formData({ nombre: a.nombre, correo: a.correo, rol: a.rol })));
      return { mensaje: `${r.mensaje} Mándale este enlace: no se vuelve a mostrar.`, enlace: VER, ...(r.enlace ? { copiar: { etiqueta: "Copiar el enlace", valor: r.enlace } } : {}) };
    },
  }),
  definir({
    nombre: "cancelar_invitacion",
    titulo: "Cancelar una invitación",
    descripcion: "Anula una invitación que nadie ha aceptado: su enlace deja de servir.",
    entrada: z.object({ invitacion: ref("La invitación", "I") }),
    grupo: "equipo",
    escribe: true,
    permiso: "equipo",
    icono: "UserX",
    async preparar(a) {
      const i = elegir(await invitacionesPendientes(), a.invitacion, "invitaciones", (x) => new Cosa("I", x.id, x.nombre));
      return { args: { invitacion: i.id }, lineas: lineas(["Para", i.nombre], ["Rol", ETIQUETA_ROL[rolDe(i.rol)]]) };
    },
    async hacer(a): Promise<Hecho> {
      const i = elegir(await invitacionesPendientes(), a.invitacion, "invitaciones", (x) => new Cosa("I", x.id, x.nombre));
      return { mensaje: (await exigir(revocarInvitacion(i.id))).mensaje, enlace: VER };
    },
  }),
  definir({
    nombre: "cambiar_rol",
    titulo: "Cambiar un rol",
    descripcion: "Le cambia el rol a alguien del equipo.",
    entrada: z.object({ persona, rol }),
    grupo: "equipo",
    escribe: true,
    permiso: "equipo",
    icono: "UserCog",
    async preparar(a, u) {
      const p = await miembro(a.persona);
      if (p.id === u.id) throw new ErrorHerramienta("Nadie puede cambiar su propio rol.");
      if (!puedeCambiarRol(u.rol, p.rol, a.rol)) throw new ErrorHerramienta("Su rol no le permite cambiar ese rol.");
      return { args: { persona: p.id, rol: a.rol }, lineas: lineas(["Persona", p.nombre], ["Hoy es", ETIQUETA_ROL[rolDe(p.rol)]], ["Pasa a ser", ETIQUETA_ROL[a.rol]]) };
    },
    async hacer(a): Promise<Hecho> {
      return { mensaje: (await exigir(cambiarRol((await miembro(a.persona)).id, a.rol))).mensaje, enlace: VER };
    },
  }),
  definir({
    nombre: "recibir_leads",
    titulo: "Quién recibe leads",
    descripcion: "Mete o saca a alguien del reparto automático de leads nuevos.",
    entrada: z.object({ persona, recibe: z.boolean() }),
    grupo: "equipo",
    escribe: true,
    permiso: "repartir",
    icono: "UserCheck",
    async preparar(a) {
      const p = await miembro(a.persona);
      return { args: { persona: p.id, recibe: a.recibe }, lineas: lineas(["Persona", p.nombre], ["Leads nuevos", a.recibe ? "Sí va a recibir" : "Deja de recibir"]) };
    },
    async hacer(a): Promise<Hecho> {
      return { mensaje: (await exigir(alternarRecibeLeads((await miembro(a.persona)).id, a.recibe))).mensaje, enlace: VER };
    },
  }),
  definir({
    nombre: "pasar_leads",
    titulo: "Pasar los leads de alguien",
    descripcion: "Pasa TODOS los leads abiertos de una persona a otra, o los reparte por turnos. Para unos cuantos leads usa asignar_leads.",
    entrada: z.object({ de: persona, a: corto(200).describe("Quién los recibe (su ficha P1 o su nombre) o «turnos».") }),
    grupo: "equipo",
    escribe: true,
    permiso: "repartir",
    icono: "ArrowRightLeft",
    async preparar(a, u) {
      const de = await miembro(a.de);
      const para = await destino(a.a, de.id, u);
      if (!de.abiertos) throw new ErrorHerramienta("Esa persona no tiene leads abiertos.");
      return { args: { de: de.id, a: para.id }, lineas: lineas(["De", de.nombre], ["Pasan a", para.nombre], ["Leads", de.abiertos]) };
    },
    async hacer(a, u): Promise<Hecho> {
      const de = await miembro(a.de);
      return { mensaje: (await exigir(reasignarLeadsDe(de.id, (await destino(a.a, de.id, u)).id))).mensaje, enlace: VER };
    },
  }),
  definir({
    nombre: "activar_persona",
    titulo: "Dar o quitar el acceso",
    descripcion: "Quita el acceso de alguien al CRM, o se lo devuelve. Al quitarlo se puede decir a quién pasan sus leads.",
    entrada: z.object({ persona, activa: z.boolean(), leads_a: corto(200).optional().describe("Quién recibe sus leads (ficha P1 o nombre) o «turnos».") }),
    grupo: "equipo",
    escribe: true,
    permiso: "equipo",
    icono: "Shield",
    async preparar(a, u) {
      const p = await miembro(a.persona);
      if (p.id === u.id) throw new ErrorHerramienta("Nadie puede quitarse el acceso a sí mismo.");
      const para = !a.activa && a.leads_a ? await destino(a.leads_a, p.id, u) : null;
      return {
        args: { persona: p.id, activa: a.activa, ...(para ? { leads_a: para.id } : {}) },
        titulo: a.activa ? "Devolver el acceso" : "Quitar el acceso",
        lineas: lineas(["Persona", p.nombre], ["Sus leads", a.activa || !p.abiertos ? null : para ? `${p.abiertos}: pasan a ${para.nombre}` : `${plural(p.abiertos, "se queda", "se quedan")} a su nombre`]),
        ...(a.activa ? {} : { aviso: "No va a poder entrar. Se lo puedes devolver cuando quieras." }),
      };
    },
    async hacer(a, u): Promise<Hecho> {
      const p = await miembro(a.persona);
      return { mensaje: (await exigir(alternarActivo(p.id, a.activa, !a.activa && a.leads_a ? (await destino(a.leads_a, p.id, u)).id : undefined))).mensaje, enlace: VER };
    },
  }),
  definir({
    nombre: "cambiar_reparto",
    titulo: "Cambiar el reparto de leads",
    descripcion: "Cómo se reparten los leads nuevos (por turnos o a mano) y en cuántos minutos hay que contactarlos.",
    entrada: z.object({ reparto: z.enum(["turnos", "manual"]).optional(), minutos: z.number().int().min(1).max(1440).optional() }),
    grupo: "equipo",
    escribe: true,
    permiso: "repartir",
    icono: "Timer",
    async preparar(a) {
      if (!a.reparto && !a.minutos) throw new ErrorHerramienta("No quedó claro qué cambiar.");
      return { lineas: lineas(["Leads nuevos", a.reparto && (a.reparto === "turnos" ? "Por turnos entre los asesores" : "Los asignas a mano")], ["Contactar en", a.minutos && `${a.minutos} min`]) };
    },
    async hacer(a): Promise<Hecho> {
      const c = await obtenerConfiguracion();
      return { mensaje: (await exigir(guardarReparto(formData({ reparto: a.reparto ?? c.reparto, slaMinutos: a.minutos ?? c.slaMinutos })))).mensaje, enlace: VER };
    },
  }),
];
