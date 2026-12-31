import { desc, eq } from "drizzle-orm";
import { z } from "zod";
import { bd } from "@/db/cliente";
import type { Usuario } from "@/db/contexto";
import { flujos, type AccionFlujo, type CondicionFlujo } from "@/db/esquema";
import { obtenerObjeto } from "../../objetos";
import { eliminarRegistros } from "../../servidor/acciones";
import { guardarFlujo, type DatosFlujo } from "../../servidor/sistema";
import { ConVista, corto, definir, elegir, ErrorHerramienta, exigir, lineas, ref, type Hecho, type HerramientaMachi, type Tarjeta } from "../nucleo";
import { Cosa } from "../privacidad";
import type { Vista } from "../tipos";

const campoLead = (n: string) => obtenerObjeto("candidatos")!.campos.find((c) => c.nombre === n);
const valores = (n: string) => campoLead(n)!.opciones!.map((o) => o.valor) as [string, ...string[]];

const CAMPO = { estado: "estado", temperatura: "valoracion", origen: "origen", interes: "interes" } as const;
const condicion = z.object({
  campo: z.enum(["estado", "temperatura", "origen", "interes"]),
  es: z.enum(["igual", "distinto", "contiene", "cambia"]).default("igual"),
  valor: corto(120).optional().describe(`estado: ${valores("estado").join(", ")}. temperatura: ${valores("valoracion").join(", ")}. origen: ${valores("origen").join(", ")}. interes: texto libre.`),
});
const accion = z.object({
  haz: z.enum(["crear_tarea", "avisar", "cambiar_estado", "cambiar_temperatura"]),
  texto: corto(200).optional().describe("Lo que dice la tarea o el aviso."),
  dias: z.number().int().min(0).max(90).optional().describe("crear_tarea: para dentro de cuántos días. 0 es el mismo día."),
  valor: corto(60).optional().describe("El estado o la temperatura nueva."),
});
const entradaFlujo = z.object({
  nombre: corto(120),
  cuando: z.enum(["llega_un_lead", "cambia_un_lead"]),
  solo_si: z.array(condicion).max(5).optional(),
  entonces: z.array(accion).min(1).max(5),
});
export type FlujoPedido = z.input<typeof entradaFlujo>;

/** De como lo pide una persona a como lo guarda el CRM. Lo que no cuadra vuelve con las opciones. */
function aFlujo(pedido: FlujoPedido): DatosFlujo {
  const a = entradaFlujo.parse(pedido);
  const permitido = (campo: string, v?: string) => {
    const lista = campoLead(campo)?.opciones?.map((o) => o.valor);
    if (!v || (lista && !lista.includes(v))) throw new ErrorHerramienta(`Ese valor no sirve para ${campo}.${lista ? ` Opciones: ${lista.join(", ")}.` : " Falta el valor."}`);
    return v;
  };
  return {
    nombre: a.nombre,
    objeto: "candidatos",
    disparador: a.cuando === "llega_un_lead" ? "crear" : "actualizar",
    activo: true,
    condiciones: (a.solo_si ?? []).map((c): CondicionFlujo => {
      const campo = CAMPO[c.campo];
      return c.es === "cambia" ? { campo, operador: "cambia" } : { campo, operador: c.es, valor: permitido(campo, c.valor) };
    }),
    acciones: a.entonces.map((x): AccionFlujo => {
      if (x.haz === "cambiar_estado") return { tipo: "actualizar_campo", campo: "estado", valor: permitido("estado", x.valor) };
      if (x.haz === "cambiar_temperatura") return { tipo: "actualizar_campo", campo: "valoracion", valor: permitido("valoracion", x.valor) };
      if (!x.texto) throw new ErrorHerramienta("Falta decir qué dice la tarea o el aviso.");
      return x.haz === "avisar" ? { tipo: "notificar", titulo: x.texto } : { tipo: "crear_tarea", asunto: x.texto, diasVencimiento: x.dias ?? 0, prioridad: "normal" };
    }),
  };
}

type Guardado = Pick<typeof flujos.$inferSelect, "nombre" | "objeto" | "disparador" | "condiciones" | "acciones" | "activo">;
const OPERADOR: Record<CondicionFlujo["operador"], string> = { igual: "es", distinto: "no es", contiene: "contiene", mayor: "es mayor que", menor: "es menor que", vacio: "está vacío", no_vacio: "no está vacío", cambia: "cambia" };
/** El flujo dicho en palabras, para que se entienda sin saber qué es un disparador. */
export function enPalabras(f: Guardado): Extract<Vista, { tipo: "flujo" }> {
  const def = obtenerObjeto(f.objeto);
  const campo = (n: string) => def?.campos.find((c) => c.nombre === n);
  const valor = (n: string, v?: string) => (v ? (campo(n)?.opciones?.find((o) => o.valor === v)?.etiqueta ?? v) : "");
  const que = f.objeto === "candidatos" ? "un lead" : `algo en ${def?.etiquetaPlural ?? f.objeto}`;
  const plazo = (d = 0) => (d === 0 ? "para el mismo día" : d === 1 ? "para el día siguiente" : `para ${d} días después`);
  return {
    tipo: "flujo",
    nombre: f.nombre,
    activo: f.activo,
    cuando: f.disparador === "crear" ? `Cuando llega ${que}` : f.disparador === "actualizar" ? `Cuando cambia ${que}` : `Cuando llega o cambia ${que}`,
    // «cambia» más «es X» sobre lo mismo se dice de una vez: «Temperatura pasa a Caliente».
    condiciones: f.condiciones.flatMap((c) => {
      const de = (o: string) => f.condiciones.some((x) => x.campo === c.campo && x.operador === o);
      if (c.operador === "cambia" && de("igual")) return [];
      if (c.operador === "igual" && de("cambia")) return `${campo(c.campo)?.etiqueta ?? c.campo} pasa a ${valor(c.campo, c.valor)}`;
      return [campo(c.campo)?.etiqueta ?? c.campo, OPERADOR[c.operador], valor(c.campo, c.valor)].filter(Boolean).join(" ");
    }),
    acciones: f.acciones.map((a) =>
      a.tipo === "crear_tarea" ? `Le deja al asesor la tarea «${a.asunto}» ${plazo(a.diasVencimiento)}` : a.tipo === "notificar" ? `Le avisa al asesor en el CRM: «${a.titulo}»` : a.tipo === "actualizar_campo" ? `Pone ${campo(a.campo)?.etiqueta.toLowerCase() ?? a.campo} en ${valor(a.campo, a.valor)}` : "Les pasa los datos a otro sistema conectado",
    ),
  };
}

/** Los que más sirven para empezar. Se ofrecen con un toque y no necesitan IA. */
export const PLANTILLAS: FlujoPedido[] = [
  { nombre: "Llamar a cada lead nuevo", cuando: "llega_un_lead", entonces: [{ haz: "crear_tarea", texto: "Llamar: acaba de llegar", dias: 0 }] },
  { nombre: "Avisar cuando un lead se ponga caliente", cuando: "cambia_un_lead", solo_si: [{ campo: "temperatura", es: "cambia" }, { campo: "temperatura", es: "igual", valor: "caliente" }], entonces: [{ haz: "avisar", texto: "Un lead se puso caliente: llámalo hoy" }, { haz: "crear_tarea", texto: "Llamar hoy: está caliente", dias: 0 }] },
  { nombre: "No dejar enfriar a los que quedan en seguimiento", cuando: "cambia_un_lead", solo_si: [{ campo: "estado", es: "cambia" }, { campo: "estado", es: "igual", valor: "en_seguimiento" }], entonces: [{ haz: "crear_tarea", texto: "Retomar: ¿sigue interesado?", dias: 3 }] },
];

export async function listaFlujos(u: Usuario) {
  const db = await bd();
  return db.select().from(flujos).where(eq(flujos.empresaId, u.empresaId)).orderBy(desc(flujos.creadoEn));
}
const buscar = async (pedido: string, u: Usuario) => elegir(await listaFlujos(u), pedido, "automatizaciones", (x) => new Cosa("U", x.id, x.nombre));
const VER = { texto: "Ver las automatizaciones", href: "/automatizacion/o/flujos" };
export const AVISO_FLUJO = "Funciona con lo que pase de ahora en adelante. No llama ni le escribe a nadie: les deja tareas y avisos a tus asesores.";

export const AUTOMATIZACIONES: HerramientaMachi[] = [
  definir({
    nombre: "ver_automatizaciones",
    titulo: "Ver las automatizaciones",
    descripcion: "Los flujos que hay y si están encendidos; con `flujo`, muestra ese paso a paso al lado.",
    entrada: z.object({ flujo: ref("El que se quiere ver", "U").optional() }),
    grupo: "automatizaciones",
    permiso: "automatizar",
    async hacer(a, u) {
      if (a.flujo) {
        const f = await buscar(a.flujo, u);
        const { tipo: _t, nombre: _n, ...v } = enPalabras(f);
        return new ConVista({ flujo: new Cosa("U", f.id, f.nombre), ...v }, enPalabras(f));
      }
      return { flujos: (await listaFlujos(u)).slice(0, 25).map((f) => ({ flujo: new Cosa("U", f.id, f.nombre), encendido: f.activo, cuando: enPalabras(f).cuando })) };
    },
  }),
  definir({
    nombre: "crear_automatizacion",
    titulo: "Crear una automatización",
    descripcion: "Un flujo: cuando llega o cambia un lead, el CRM solo le crea una tarea al asesor, le avisa o le cambia el estado. No manda mensajes ni llama a los leads. Si la persona no da detalles, propón el que más le sirva.",
    entrada: entradaFlujo,
    grupo: "automatizaciones",
    escribe: true,
    permiso: "automatizar",
    icono: "Workflow",
    async preparar(a): Promise<Tarjeta> {
      const v = enPalabras(aFlujo(a) as Guardado);
      return { lineas: lineas(["Nombre", v.nombre], ["Cuándo", v.cuando], ["Solo si", v.condiciones.join("; ")], ["Qué hace", v.acciones.join("; ")]), aviso: AVISO_FLUJO, vista: v };
    },
    async hacer(a): Promise<Hecho> {
      const r = await exigir(guardarFlujo(null, aFlujo(a)));
      return { mensaje: "Listo, ya está encendida.", ...(r.id ? { nuevo: new Cosa("U", r.id, a.nombre) } : {}), enlace: VER };
    },
  }),
  definir({
    nombre: "prender_automatizacion",
    titulo: "Encender o apagar una automatización",
    descripcion: "Enciende o apaga un flujo que ya existe.",
    entrada: z.object({ flujo: ref("El flujo", "U"), encendido: z.boolean() }),
    grupo: "automatizaciones",
    escribe: true,
    permiso: "automatizar",
    icono: "Zap",
    async preparar(a, u): Promise<Tarjeta> {
      const f = await buscar(a.flujo, u);
      return { args: { ...a, flujo: f.id }, titulo: a.encendido ? "Encender una automatización" : "Apagar una automatización", lineas: lineas(["Automatización", f.nombre]), vista: { ...enPalabras(f), activo: a.encendido } };
    },
    async hacer(a, u): Promise<Hecho> {
      const f = await buscar(a.flujo, u);
      await exigir(guardarFlujo(f.id, { nombre: f.nombre, descripcion: f.descripcion ?? undefined, objeto: f.objeto, disparador: f.disparador as DatosFlujo["disparador"], activo: a.encendido, condiciones: f.condiciones, acciones: f.acciones }));
      return { mensaje: a.encendido ? "Listo, quedó encendida." : "Listo, quedó apagada.", enlace: VER };
    },
  }),
  definir({
    nombre: "eliminar_automatizacion",
    titulo: "Eliminar una automatización",
    descripcion: "Borra un flujo. Si solo quieren que pare, mejor apágalo.",
    entrada: z.object({ flujo: ref("El flujo", "U") }),
    grupo: "automatizaciones",
    escribe: true,
    peligro: true,
    permiso: "automatizar",
    icono: "Trash2",
    async preparar(a, u): Promise<Tarjeta> {
      const f = await buscar(a.flujo, u);
      return { args: { flujo: f.id }, lineas: lineas(["Automatización", f.nombre]), aviso: "No se puede recuperar. Las tareas que ya creó se quedan." };
    },
    async hacer(a, u): Promise<Hecho> {
      return { mensaje: (await exigir(eliminarRegistros("flujos", [(await buscar(a.flujo, u)).id]))).mensaje };
    },
  }),
];
