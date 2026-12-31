import { z } from "zod";
import type { ConfigFormulario } from "../formularios/tipos";
import type { PantallaId } from "./pantallas";

/**
 * Lo que va y viene entre Machi y el servidor.
 *
 * La bóveda es lo que Machi sabe y la IA no: a la IA le llega «[L1]» o «[T1]» y la pantalla lo cambia por el nombre con su enlace
 * o por el teléfono. Vive en el navegador de la persona, con datos que esa persona ya puede ver; cada id se vuelve a comprobar
 * contra sus permisos en el servidor antes de usarse.
 *
 * L: leads · T, C, N: teléfonos, correos y números · P: personas del equipo · F: formularios · K: canales · E: citas · A: tareas ·
 * X: empresas de Prospección · I: invitaciones · G: inversiones · Z: conexiones con otro CRM · U: automatizaciones · R: informes ·
 * Y: proyectos.
 */
export const LETRAS_COSA = "PFKEAXIGZURY";
export type LetraCosa = "P" | "F" | "K" | "E" | "A" | "X" | "I" | "G" | "Z" | "U" | "R" | "Y";

export const esquemaBoveda = z.object({
  leads: z.record(z.string().regex(/^L\d{1,3}$/), z.object({ id: z.uuid(), nombre: z.string().max(200) })),
  datos: z.record(z.string().regex(/^[TCN]\d{1,3}$/), z.string().max(200)),
  cosas: z.record(z.string().regex(/^[PFKEAXIGZURY]\d{1,3}$/), z.object({ id: z.string().min(1).max(100), nombre: z.string().max(200) })).default({}),
});
export type Boveda = z.infer<typeof esquemaBoveda>;
export const bovedaVacia = (): Boveda => ({ leads: {}, datos: {}, cosas: {} });

export const MAX_PREGUNTA = 1000;
export const esquemaPedido = z.object({
  pregunta: z.string().trim().min(1).max(MAX_PREGUNTA),
  historial: z.array(z.object({ de: z.enum(["persona", "machi"]), texto: z.string().max(4000) })).max(30),
  boveda: esquemaBoveda,
  /** El lead abierto en pantalla, para «este lead». */
  leadAbierto: z.uuid().nullish(),
});
export type Pedido = z.infer<typeof esquemaPedido>;

export const esquemaPropuesta = z.object({ id: z.uuid(), herramienta: z.string().max(60), args: z.record(z.string(), z.unknown()), acepto: z.boolean().optional() });

/** Alguien a quien llamar. El teléfono va directo del CRM a la pantalla: la IA no lo ve. Sin `id` es un número suelto. */
export interface PorLlamar {
  id: string | null;
  nombre: string;
  telefono: string;
  detalle?: string;
  mensaje?: string;
}

/** Lo que se muestra al lado de la charla. */
export type Vista =
  | { tipo: "formulario"; nombre: string; config: ConfigFormulario; catalogo: string[] }
  | { tipo: "dia"; fecha: string; citas: { asunto: string; inicio: string; fin: string; nueva?: boolean }[] }
  | { tipo: "documento"; titulo: string; nota?: string; secciones: { titulo: string; texto: string }[] }
  /** Una pantalla del CRM abierta ahí mismo: Machi señala qué tocar y llena lo que ya sabe (pantallas.ts). */
  | { tipo: "pantalla"; pantalla: PantallaId; ruta: string; llenar?: Record<string, string>; /** Se abrió desde los primeros pasos: al terminar se vuelve a ellos. */ deLosPasos?: boolean }
  | { tipo: "llamadas"; titulo: string; total: number; gente: PorLlamar[]; soloLectura?: boolean }
  | {
      tipo: "reporte";
      titulo: string;
      periodo: string;
      cifras: { etiqueta: string; valor: string; antes?: string; sube?: boolean | null }[];
      graficas: { titulo: string; tipo: "barras" | "columnas" | "linea" | "anillo"; esMoneda?: boolean; datos: { etiqueta: string; valor: number }[] }[];
      tabla?: { columnas: string[]; filas: string[][] };
    }
  | { tipo: "flujo"; nombre: string; cuando: string; condiciones: string[]; acciones: string[]; activo: boolean }
  | { tipo: "mensaje"; para: string; canal: "whatsapp" | "correo"; asunto?: string; texto: string; destino: string }
  | { tipo: "pasos"; titulo: string; pasos: { titulo: string; texto: string; hecho: boolean; pide?: string; atajo?: string; pantalla?: PantallaId }[] };

/** Algo que Machi quiere hacer. No pasa nada hasta que la persona toque «Confirmar». */
export interface Propuesta extends Omit<z.infer<typeof esquemaPropuesta>, "acepto"> {
  titulo: string;
  icono: string;
  lineas: { etiqueta: string; valor: string }[];
  /** Algo que conviene saber antes de confirmar. */
  aviso?: string;
  /** No se puede deshacer: el botón va en rojo y nunca entra en «Confirmar todo». */
  peligro?: boolean;
  /** Lo que la persona tiene que declarar para poder confirmar. */
  casilla?: string;
  vista?: Vista;
}

export interface Enlace {
  texto: string;
  href: string;
}

export interface Respuesta {
  texto: string;
  boveda: Boveda;
  propuestas?: Propuesta[];
  enlaces?: Enlace[];
  vista?: Vista;
}

export type Evento = { t: "paso"; texto: string } | ({ t: "respuesta" } & Respuesta) | { t: "error"; texto: string };
