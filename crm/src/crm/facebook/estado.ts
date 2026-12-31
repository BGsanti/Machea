import { randomBytes } from "node:crypto";
import { raizPublica } from "../conexiones/raiz";
import { firmar, firmaValida } from "../meta/cifrado";

/**
 * La ida y vuelta a Facebook. El `state` va firmado con la persona que empezó, y su mitad secreta en una cookie de ese navegador:
 * nadie puede hacer que otra persona termine conectando una página ajena.
 */
export const COOKIE_FACEBOOK = "machea_fb";
export const regresoFacebook = () => `${raizPublica()}/api/facebook/volver`;
export const rutaCookie = () => `${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/api/facebook`;

const DIEZ_MIN = 10 * 60_000;

/** Para qué se fue a Facebook: a elegir páginas (sus leads) o un píxel (sus anuncios). Va dentro del secreto, que la firma cubre. */
export type ParaQue = "paginas" | "pixel";
export const paraQue = (secreto: string): ParaQue => (secreto.startsWith("pixel~") ? "pixel" : "paginas");

export function nuevoEstado(usuarioId: string, ahora = Date.now(), para: ParaQue = "paginas"): { estado: string; secreto: string } {
  const secreto = `${para}~${randomBytes(24).toString("base64url")}`;
  const vence = String(ahora + DIEZ_MIN);
  return { secreto, estado: `${vence}.${firmar("facebook", `${usuarioId}.${vence}.${secreto}`)}` };
}

export function estadoValido(estado: string, secreto: string, usuarioId: string, ahora = Date.now()): boolean {
  const [vence, firma, sobra] = estado.split(".");
  return Boolean(vence && firma && secreto) && sobra === undefined && Number(vence) > ahora && firmaValida("facebook", `${usuarioId}.${vence}.${secreto}`, firma!);
}
