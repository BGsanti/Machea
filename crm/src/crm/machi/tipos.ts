import { z } from "zod";

/**
 * Lo que va y viene entre el panel de Machi y el servidor.
 *
 * La bóveda es lo que Machi sabe y la IA no: a la IA le llega «[L1]» o «[T1]» y la pantalla lo cambia por el nombre con su enlace
 * o por el teléfono. Vive en el navegador de la persona, con datos que esa persona ya puede ver; cada id se vuelve a comprobar
 * contra sus permisos en el servidor antes de usarse.
 */
export const esquemaBoveda = z.object({
  leads: z.record(z.string().regex(/^L\d{1,3}$/), z.object({ id: z.uuid(), nombre: z.string().max(200) })),
  datos: z.record(z.string().regex(/^[TCN]\d{1,3}$/), z.string().max(200)),
});
export type Boveda = z.infer<typeof esquemaBoveda>;
export const bovedaVacia = (): Boveda => ({ leads: {}, datos: {} });

export const MAX_PREGUNTA = 1000;
export const esquemaPedido = z.object({
  pregunta: z.string().trim().min(1).max(MAX_PREGUNTA),
  historial: z.array(z.object({ de: z.enum(["persona", "machi"]), texto: z.string().max(4000) })).max(30),
  boveda: esquemaBoveda,
  /** El lead abierto en pantalla, para «este lead». */
  leadAbierto: z.uuid().nullish(),
});
export type Pedido = z.infer<typeof esquemaPedido>;

export const esquemaPropuesta = z.object({ id: z.uuid(), herramienta: z.string().max(60), args: z.record(z.string(), z.unknown()) });

/** Algo que Machi quiere hacer. No pasa nada hasta que la persona toque «Confirmar». */
export interface Propuesta extends z.infer<typeof esquemaPropuesta> {
  titulo: string;
  icono: string;
  lineas: { etiqueta: string; valor: string }[];
  /** Algo que conviene saber antes de confirmar. */
  aviso?: string;
}

export interface Enlace {
  texto: string;
  href: string;
}

export interface Respuesta {
  texto: string;
  boveda: Boveda;
  propuesta?: Propuesta;
  enlaces?: Enlace[];
}

export type Evento = { t: "paso"; texto: string } | ({ t: "respuesta" } & Respuesta) | { t: "error"; texto: string };
