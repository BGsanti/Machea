import { z } from "zod";
import { puede } from "@/auth/permisos";
import type { Usuario } from "@/db/contexto";
import { aHoraLocal } from "../../fechas";
import { digitosTelefono } from "../../formato";
import { leerComentarios } from "../../comentarios-llamada";
import { convertirCandidato, registrarResultadoLlamada } from "../../servidor/especiales";
import * as repo from "../../servidor/repositorio";
import type { Condicion, FilaRegistro } from "../../tipos";
import { ConVista, corto, definir, ErrorHerramienta, exigir, formData, lead, leadDe, lineas, nombreDe, personaDe, ref, type Hecho, type HerramientaMachi, type Tarjeta } from "../nucleo";
import { cuando } from "../palabras";
import type { PorLlamar } from "../tipos";

export const QUIENES = ["nuevos", "hoy", "atrasados", "calientes", "en_seguimiento"] as const;
const TITULO: Record<(typeof QUIENES)[number], string> = { nuevos: "Leads nuevos sin llamar", hoy: "Para llamar hoy", atrasados: "Los que quedaron atrasados", calientes: "Los más interesados", en_seguimiento: "En seguimiento" };
const FILTRO: Record<(typeof QUIENES)[number], Condicion[]> = {
  nuevos: [{ campo: "estado", operador: "igual", valor: "nuevo" }],
  hoy: [{ campo: "siguiente", operador: "igual", valor: "hoy" }],
  atrasados: [{ campo: "siguiente", operador: "igual", valor: "atrasado" }],
  calientes: [{ campo: "valoracion", operador: "igual", valor: "caliente" }, { campo: "estado", operador: "no_en", valor: ["no_calificado"] }],
  en_seguimiento: [{ campo: "estado", operador: "igual", valor: "en_seguimiento" }],
};
const MAX = 50;

const deFila = (f: FilaRegistro): PorLlamar => ({
  id: f.id,
  nombre: nombreDe(f),
  telefono: String(f.telefono),
  detalle: [f.interes, f.creadoEn instanceof Date ? `llegó ${cuando(aHoraLocal(f.creadoEn))}` : null].filter(Boolean).join(" · ") || undefined,
});

export const textoDeLaFila = (titulo: string, total: number) => `**${titulo}: ${total}**. Están en fila: toca «Llamar», cuéntame cómo te fue y pasa al siguiente. Yo lo anoto.`;

/** La fila para llamar: solo leads que esta persona ve, con teléfono, y nunca a quien pidió que no lo contacten. */
export async function filaParaLlamar(quienes: (typeof QUIENES)[number], u: Usuario, asesorId?: string) {
  const filtros: Condicion[] = [
    ...FILTRO[quienes],
    { campo: "convertido", operador: "falso" },
    { campo: "noContactar", operador: "falso" },
    { campo: "telefono", operador: "no_vacio" },
    ...(asesorId ? [{ campo: "propietarioId", operador: "igual", valor: asesorId } satisfies Condicion] : []),
  ];
  const r = await repo.listar("candidatos", { vista: repo.SIN_VISTA, filtros, orden: "creadoEn", direccion: "desc", porPagina: MAX, usuarioId: u.id });
  const gente = r.filas.filter((f) => f.noContactar !== true && digitosTelefono(f.telefono)).map(deFila);
  return { total: r.total, gente, vista: { tipo: "llamadas" as const, titulo: TITULO[quienes], total: r.total, gente, ...(puede(u.rol, "escribir") ? {} : { soloLectura: true }) } };
}

const RESULTADO = { contesto_interesado: "Contestó, le interesa", contesto_no_interesado: "Contestó, no le interesa", no_contesto: "No contestó", numero_equivocado: "Número equivocado" } as const;

export const LLAMADAS: HerramientaMachi[] = [
  definir({
    nombre: "lista_de_llamadas",
    titulo: "Armar la lista de llamadas",
    descripcion: "Pone en fila, al lado de la charla, a quién llamar: cada uno con su botón para llamar o escribir y para anotar cómo salió. Llama la persona, no tú.",
    entrada: z.object({ quienes: z.enum(QUIENES).default("nuevos").describe("nuevos = nadie los ha llamado."), asesor: ref("De quién son los leads, si pide los de alguien", "P").optional() }),
    grupo: "llamadas",
    async hacer(a, u) {
      const r = await filaParaLlamar(a.quienes, u, a.asesor ? (await personaDe(a.asesor, u, true)).id : undefined);
      if (!r.gente.length) return { total: 0, nota: "Nadie en esa lista. Ofrece otra: atrasados, calientes o en_seguimiento." };
      return new ConVista({ total: r.total, en_la_fila: r.gente.length, primeros: r.gente.slice(0, 5).map((x) => ({ id: x.id, nombre: x.nombre, detalle: x.detalle })) }, r.vista, textoDeLaFila(TITULO[a.quienes], r.total));
    },
  }),
  definir({
    nombre: "marcar_numero",
    titulo: "Preparar la llamada",
    descripcion: "Deja el botón listo para llamar o escribirle a UNA persona: un lead o un número suelto.",
    entrada: z.object({ lead_id: lead.optional(), numero: corto(40).optional(), nombre: corto(120).optional() }),
    grupo: "base",
    async hacer(a, u) {
      const l = a.lead_id ? await leadDe(a.lead_id) : null;
      if (l?.noContactar) throw new ErrorHerramienta("Esa persona pidió que no la contacten. No la llames.");
      const telefono = String(l?.fila.telefono ?? a.numero ?? "");
      if (!digitosTelefono(telefono)) throw new ErrorHerramienta(l ? "Ese lead no tiene un teléfono que sirva. Pídeselo a la persona." : "Falta el número, o no parece un teléfono completo. Pregúntalo.");
      const uno: PorLlamar = l ? deFila(l.fila) : { id: null, nombre: a.nombre ?? "Número suelto", telefono };
      return new ConVista({ listo: "El botón de llamar está al lado de la charla." }, { tipo: "llamadas", titulo: "Lista para llamar", total: 1, gente: [uno], ...(puede(u.rol, "escribir") ? {} : { soloLectura: true }) }, `Listo. Toca «Llamar»: marcas tú, desde tu celular o el programa de llamadas de tu computador.${l ? " Cuando cuelgues, cuéntame cómo te fue y lo anoto." : ""}`);
    },
  }),
  definir({
    nombre: "anotar_llamada",
    titulo: "Anotar una llamada",
    descripcion: "Deja escrito cómo salió una llamada que la persona ya hizo. Si no contestó, queda «Volver a llamar» para mañana.",
    entrada: z.object({ lead_id: lead, resultado: z.enum(Object.keys(RESULTADO) as [keyof typeof RESULTADO, ...(keyof typeof RESULTADO)[]]), nota: corto(2000).optional() }),
    grupo: "llamadas",
    escribe: true,
    icono: "PhoneCall",
    async preparar(a): Promise<Tarjeta> {
      return { lineas: lineas(["Lead", (await leadDe(a.lead_id)).nombre], ["Cómo salió", RESULTADO[a.resultado]], ["Nota", a.nota]) };
    },
    async hacer(a): Promise<Hecho> {
      await leadDe(a.lead_id);
      return { mensaje: (await exigir(registrarResultadoLlamada("candidatos", a.lead_id, a.resultado, a.nota))).mensaje };
    },
  }),
  definir({
    nombre: "historial_del_lead",
    titulo: "Leer su historial",
    descripcion: "Todo lo que ha pasado con un lead: llamadas, tareas y citas, y lo que dijo en la llamada del agente de voz.",
    entrada: z.object({ lead_id: lead }),
    grupo: "llamadas",
    async hacer(a) {
      const l = await leadDe(a.lead_id);
      const [act, agente] = await Promise.all([repo.actividadesDe(l.id), repo.ultimaLlamadaManuela(l.id)]);
      const corta = (x: repo.Actividad) => ({ que: x.asunto, cuando: x.fecha, nota: x.descripcion?.slice(0, 300) });
      const c = agente ? leerComentarios(agente.comentarios) : null;
      return { id: l.id, nombre: l.nombre, pendientes: act.pendientes.slice(0, 6).map(corta), pasadas: act.pasadas.slice(0, 10).map(corta), llamada_del_agente: agente && c ? { cuando: agente.fecha, resumen: c.resumen, recomendacion: c.recomendacion, objecion: c.objecion } : null };
    },
  }),
  definir({
    nombre: "redactar_mensaje",
    titulo: "Redactar un mensaje",
    descripcion: "Deja un WhatsApp o un correo escrito para un lead, con un botón que lo abre en su WhatsApp o su correo. Lo manda la persona.",
    entrada: z.object({ lead_id: lead, canal: z.enum(["whatsapp", "correo"]).default("whatsapp"), asunto: corto(150).optional(), texto: corto(1500).describe("El mensaje completo, en primera persona, sin inventar precios ni promesas.") }),
    grupo: "llamadas",
    async hacer(a) {
      const l = await leadDe(a.lead_id);
      if (l.noContactar) throw new ErrorHerramienta("Esa persona pidió que no la contacten. No le escribas.");
      const destino = a.canal === "whatsapp" ? digitosTelefono(l.fila.telefono) : typeof l.fila.email === "string" ? l.fila.email : null;
      if (!destino) throw new ErrorHerramienta(a.canal === "whatsapp" ? "No tiene un celular que sirva. Ofrece correo o pide el número." : "No tiene correo. Ofrece WhatsApp.");
      return new ConVista({ listo: "El mensaje está al lado de la charla, listo para que lo mande la persona." }, { tipo: "mensaje", para: l.nombre, canal: a.canal, ...(a.asunto ? { asunto: a.asunto } : {}), texto: a.texto, destino }, `Te dejé el ${a.canal === "whatsapp" ? "WhatsApp" : "correo"} escrito para ${l.nombre}. Léelo y mándalo tú con el botón.`);
    },
  }),
  definir({
    nombre: "pasar_a_cliente",
    titulo: "Pasar un lead a cliente",
    descripcion: "Cuando un lead compra o cierra: lo pasa a contactos y, si se pide, le abre una oportunidad de venta.",
    entrada: z.object({ lead_id: lead, empresa: corto(150).optional().describe("Si compra a nombre de una empresa."), oportunidad: corto(150).optional().describe("El negocio que se abre, por ejemplo: Apto 302 Torre 1.") }),
    grupo: "llamadas",
    escribe: true,
    icono: "Trophy",
    async preparar(a): Promise<Tarjeta> {
      const l = await leadDe(a.lead_id);
      if (l.fila.convertido) throw new ErrorHerramienta("Ese lead ya se pasó a contactos.");
      return { lineas: lineas(["Lead", l.nombre], ["Empresa", a.empresa], ["Negocio", a.oportunidad]), aviso: "Sale de la lista de leads y queda en Contactos. No se puede devolver." };
    },
    async hacer(a): Promise<Hecho> {
      const l = await leadDe(a.lead_id);
      const r = await exigir(convertirCandidato(l.id, formData({ modoCuenta: "nueva", cuentaNombre: a.empresa ?? l.nombre, ...(a.oportunidad ? { crearOportunidad: "on", oportunidadNombre: a.oportunidad } : {}) })));
      return { mensaje: "Listo, ya quedó en tus contactos.", ...(r.contactoId ? { enlace: { texto: "Ver el contacto", href: `/ventas/o/contactos/${r.contactoId}` } } : {}) };
    },
  }),
];
