import { z } from "zod";
import type { Usuario } from "@/db/contexto";
import { puede } from "@/auth/permisos";
import { fechaLocal } from "../../fechas";
import { asignar, cambiarFecha, guardarProspecto, lanzarCanal, registrarContacto } from "../../prospeccion/acciones";
import { listarProspectos, type ProspectoVista } from "../../prospeccion/datos";
import { CANALES, esDiaDeContacto, ESTADOS, RESULTADOS, type Canal, type Estado, type Resultado } from "../../prospeccion/secuencia";
import { filtrar, porContactar, sePuedeLanzar, siguientePaso, SIN_FILTROS } from "../../prospeccion/vista";
import { corto, definir, elegir, ErrorHerramienta, exigir, fecha, formData, lineas, momento, personaDe, plural, ref, varios, type Hecho, type HerramientaMachi, type Tarjeta } from "../nucleo";
import { cuando, diaEnPalabras } from "../palabras";
import { Cosa } from "../privacidad";

/** Prospección solo existe para la empresa de Machea. Machi nunca pone a Camila a llamar: eso se decide en la pantalla, a propósito. */
const VER = { texto: "Ver Prospección", href: "/prospeccion" };
const empresa = ref("La empresa", "X");
const cosa = (p: ProspectoVista) => new Cosa("X", p.id, p.nombre);
const buscar = async (pedida: string, u: Usuario) => elegir(await listarProspectos(u), pedida, "empresas", cosa);
const CANAL = z.enum(["linkedin", "correo", "llamada"]);

const cuales = {
  empresas: z.array(corto(200)).max(300).optional().describe("Fichas (X1) o nombres. Sin esto, se toman las mejores que cumplan los filtros."),
  cuantas: z.number().int().min(1).max(300).optional().describe("Cuántas, si no se dicen una por una."),
  tipo: z.enum(["constructora", "inmobiliaria"]).optional(),
  ciudad: corto(80).optional(),
};
type Cuales = { empresas?: string[]; cuantas?: number; tipo?: string; ciudad?: string };
async function elegidas(a: Cuales, u: Usuario, sirve: (p: ProspectoVista) => boolean): Promise<ProspectoVista[]> {
  const todas = await listarProspectos(u);
  if (a.empresas?.length) return [...new Set(a.empresas.map((x) => elegir(todas, x, "empresas", cosa)))].filter(sirve);
  if (!a.cuantas) throw new ErrorHerramienta("Falta saber cuáles o cuántas empresas.");
  return filtrar(todas, { ...SIN_FILTROS, tipo: a.tipo ?? "", ciudad: a.ciudad ?? "" }, fechaLocal()).filter(sirve).slice(0, a.cuantas);
}
const linea = (l: ProspectoVista[]): [string, string] => ["Empresas", `${l.length}: ${varios(l.map((p) => p.nombre), 4)}`];
async function quien(pedida: string | undefined, u: Usuario) {
  const p = await personaDe(pedida ?? "yo", u);
  if (!puede(p.rol, "escribir")) throw new ErrorHerramienta("Esa persona tiene rol de solo lectura: no puede contactar.");
  return p;
}
const desdeHoy = (f: string | undefined) => {
  if (f && f < fechaLocal()) throw new ErrorHerramienta("Esa fecha ya pasó.");
  return f ?? fechaLocal();
};

export const PROSPECCION: HerramientaMachi[] = [
  definir({
    nombre: "buscar_empresas",
    titulo: "Buscar empresas",
    descripcion: "Las empresas de Prospección: por nombre, ciudad, tipo o vista (hoy, por_contactar, respondio, linkedin, correo, llamada). Dice en qué va cada una y qué sigue.",
    entrada: z.object({ texto: corto(100).optional(), vista: z.enum(["hoy", "por_contactar", "respondio", "linkedin", "correo", "llamada"]).optional(), tipo: cuales.tipo, ciudad: cuales.ciudad, prioridad: z.enum(["A", "B", "C"]).optional(), limite: z.number().int().min(1).max(30).default(12) }),
    grupo: "prospeccion",
    soloMachea: true,
    async hacer(a, u) {
      const r = filtrar(await listarProspectos(u), { ...SIN_FILTROS, q: a.texto ?? "", vista: a.vista ?? "", tipo: a.tipo ?? "", ciudad: a.ciudad ?? "", prioridad: a.prioridad ?? "" }, fechaLocal());
      return {
        total: r.length,
        empresas: r.slice(0, a.limite).map((p) => ({ empresa: cosa(p), se_llama: p.nombre, tipo: p.tipo, ciudad: p.ciudad, prioridad: p.prioridad, estado: p.noContactar ? "Pidió que no la contacten" : ESTADOS[p.estado as Estado], sigue: siguientePaso(p)?.titulo, fecha: p.proximoEn, por_que: p.porque?.slice(0, 160), con_camila: p.conCamila || undefined })),
      };
    },
  }),
  definir({
    nombre: "agregar_empresa",
    titulo: "Agregar una empresa",
    descripcion: "Agrega una empresa a Prospección. Los contactos tienen que ser públicos de la empresa.",
    entrada: z.object({ nombre: corto(160), tipo: z.enum(["constructora", "inmobiliaria"]), ciudad: corto(120).optional(), sitio_web: corto(500).optional(), telefono: corto(60).optional(), correo: z.email().optional(), notas: corto(2000).optional() }),
    grupo: "prospeccion",
    soloMachea: true,
    escribe: true,
    icono: "Building2",
    async preparar(a) {
      return { lineas: lineas(["Empresa", a.nombre], ["Tipo", a.tipo === "constructora" ? "Constructora" : "Inmobiliaria"], ["Ciudad", a.ciudad], ["Página", a.sitio_web], ["Teléfono", a.telefono], ["Correo", a.correo], ["Notas", a.notas]) };
    },
    async hacer(a): Promise<Hecho> {
      const r = await exigir(guardarProspecto(formData({ nombre: a.nombre, tipo: a.tipo, ciudad: a.ciudad, sitioWeb: a.sitio_web, telefonos: a.telefono, correos: a.correo, notas: a.notas })));
      return { mensaje: r.mensaje, enlace: VER, ...(r.id ? { nuevo: new Cosa("X", r.id, a.nombre) } : {}) };
    },
  }),
  definir({
    nombre: "anotar_contacto",
    titulo: "Anotar un contacto",
    descripcion: "Anota por dónde se le habló a una empresa y qué pasó. Mueve sola la secuencia. Con resultado demo hace falta la fecha y la hora.",
    entrada: z.object({ empresa, canal: z.enum(Object.keys(CANALES) as [Canal, ...Canal[]]), resultado: z.enum(Object.keys(RESULTADOS) as [Resultado, ...Resultado[]]), nota: corto(2000).optional(), demo: momento.optional() }),
    grupo: "prospeccion",
    soloMachea: true,
    escribe: true,
    icono: "MessageSquareText",
    async preparar(a, u): Promise<Tarjeta> {
      const p = await buscar(a.empresa, u);
      if (a.resultado === "demo" && !a.demo) throw new ErrorHerramienta("Falta el día y la hora de la demo.");
      if (a.resultado === "nota" && !a.nota) throw new ErrorHerramienta("Falta el texto de la nota.");
      return { args: { ...a, empresa: p.id }, lineas: lineas(["Empresa", p.nombre], ["Por", CANALES[a.canal]], ["Qué pasó", RESULTADOS[a.resultado]], ["Demo", a.demo && cuando(a.demo)], ["Nota", a.nota]), ...(a.resultado === "no_contactar" ? { aviso: "No se le vuelve a hablar por ningún canal." } : {}) };
    },
    async hacer(a, u): Promise<Hecho> {
      const p = await buscar(a.empresa, u);
      return { mensaje: (await exigir(registrarContacto(p.id, { canal: a.canal, resultado: a.resultado, nota: a.nota, cuando: a.demo }))).mensaje, enlace: VER };
    },
  }),
  definir({
    nombre: "fecha_empresa",
    titulo: "Cambiar cuándo se contacta",
    descripcion: "Mueve el próximo contacto de una empresa para otro día.",
    entrada: z.object({ empresa, fecha }),
    grupo: "prospeccion",
    soloMachea: true,
    escribe: true,
    icono: "CalendarClock",
    async preparar(a, u): Promise<Tarjeta> {
      const p = await buscar(a.empresa, u);
      desdeHoy(a.fecha);
      return { args: { empresa: p.id, fecha: a.fecha }, lineas: lineas(["Empresa", p.nombre], ["Queda para", diaEnPalabras(a.fecha)]), ...(esDiaDeContacto(a.fecha) ? {} : { aviso: "Ese día no se contacta: queda para el siguiente día hábil." }) };
    },
    async hacer(a, u): Promise<Hecho> {
      return { mensaje: (await exigir(cambiarFecha((await buscar(a.empresa, u)).id, a.fecha))).mensaje, enlace: VER };
    },
  }),
  definir({
    nombre: "repartir_empresas",
    titulo: "Repartir empresas",
    descripcion: "Le da empresas sin empezar a una o varias personas del equipo y las pone en su agenda, tantas por día.",
    entrada: z.object({ ...cuales, personas: z.array(corto(200)).min(1).max(10).describe("Fichas (P1) o nombres."), por_dia: z.number().int().min(1).max(100).default(10), desde: fecha.optional().describe("Sin fecha, hoy.") }),
    grupo: "prospeccion",
    soloMachea: true,
    escribe: true,
    permiso: "repartir",
    icono: "ArrowRightLeft",
    async preparar(a, u): Promise<Tarjeta> {
      const [van, gente] = [await elegidas(a, u, (p) => (a.empresas ? !p.noContactar : porContactar(p) && !p.propietarioId)), await Promise.all(a.personas.map((p) => quien(p, u)))];
      if (!van.length) throw new ErrorHerramienta("No hay empresas sin repartir con ese filtro.");
      return {
        args: { empresas: van.map((p) => p.id), personas: [...new Set(gente.map((p) => p.id))], por_dia: a.por_dia, desde: desdeHoy(a.desde) },
        lineas: lineas(linea(van), ["Para", varios(gente.map((p) => p.nombre))], ["Ritmo", `${a.por_dia} al día por persona`], ["Desde", diaEnPalabras(desdeHoy(a.desde))]),
        aviso: "No se contacta a nadie en festivos, fines de semana ni el 31 de diciembre.",
      };
    },
    async hacer(a, u): Promise<Hecho> {
      const van = await elegidas(a, u, (p) => !p.noContactar);
      const gente = await Promise.all(a.personas.map((p) => quien(p, u)));
      return { mensaje: (await exigir(asignar(van.map((p) => p.id), { personas: gente.map((p) => p.id), porDia: a.por_dia, desde: a.desde ?? fechaLocal() }))).mensaje, enlace: VER };
    },
  }),
  definir({
    nombre: "programar_canal",
    titulo: "Programar un canal",
    descripcion: "Programa contactar empresas por LinkedIn, correo o llamada, a nombre de una persona del equipo, tantas por día. No envía ni llama: deja el pendiente. Camila no se puede poner desde aquí.",
    entrada: z.object({ ...cuales, canal: CANAL, persona: ref("Quién las contacta, si no es quien pregunta", "P").optional(), por_dia: z.number().int().min(1).max(100).default(15), desde: fecha.optional() }),
    grupo: "prospeccion",
    soloMachea: true,
    escribe: true,
    permiso: "repartir",
    icono: "Send",
    async preparar(a, u): Promise<Tarjeta> {
      const [van, p] = [await elegidas(a, u, (x) => sePuedeLanzar(x, a.canal, false)), await quien(a.persona, u)];
      if (!van.length) throw new ErrorHerramienta("Ninguna de esas empresas se puede contactar por ese canal.");
      return {
        args: { empresas: van.map((x) => x.id), canal: a.canal, persona: p.id, por_dia: a.por_dia, desde: desdeHoy(a.desde) },
        lineas: lineas(linea(van), ["Por", CANALES[a.canal]], ["Las lleva", p.nombre], ["Ritmo", `${a.por_dia} al día`], ["Desde", diaEnPalabras(desdeHoy(a.desde))]),
        aviso: "Queda como pendiente de esa persona. Nadie recibe nada automáticamente.",
      };
    },
    async hacer(a, u): Promise<Hecho> {
      const van = await elegidas(a, u, (x) => !x.noContactar);
      const p = await quien(a.persona, u);
      return { mensaje: (await exigir(lanzarCanal(van.map((x) => x.id), { canal: a.canal, quien: p.id, porDia: a.por_dia, desde: a.desde ?? fechaLocal() }))).mensaje, enlace: VER };
    },
  }),
];
