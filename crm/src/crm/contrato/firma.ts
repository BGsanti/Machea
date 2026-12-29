import { createHash, createHmac, randomInt, timingSafeEqual } from "node:crypto";

/** Lo criptográfico de la firma: el código de un solo uso y la huella del documento firmado. */

export const MINUTOS_CODIGO = 10;
export const MAX_INTENTOS = 5;
const MAX_FIRMA = 200_000;

function secreto(): string {
  const s = process.env.FORMULARIOS_SECRETO || process.env.AUTH_SECRET || process.env.DATABASE_URL;
  if (!s && process.env.NODE_ENV === "production") throw new Error("Falta el secreto del CRM para firmar.");
  return createHash("sha256").update(`contrato|${s ?? "desarrollo"}`).digest("hex");
}

export const nuevoCodigo = (): string => String(randomInt(0, 1_000_000)).padStart(6, "0");

/** El código se guarda así, nunca en claro: con la base sola no se puede averiguar. */
export const huellaCodigo = (contratoId: string, codigo: string): string => createHmac("sha256", secreto()).update(`${contratoId}|${codigo}`).digest("hex");

export function codigoCorrecto(contratoId: string, codigo: string, guardado: string): boolean {
  const a = Buffer.from(huellaCodigo(contratoId, codigo));
  const b = Buffer.from(guardado);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** La firma dibujada: un PNG de verdad y de tamaño razonable. */
export function firmaValida(v: unknown): v is string {
  if (typeof v !== "string" || v.length > MAX_FIRMA || !/^data:image\/png;base64,[A-Za-z0-9+/]+=*$/.test(v)) return false;
  const bytes = Buffer.from(v.slice(v.indexOf(",") + 1), "base64");
  return bytes.length > 300 && bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
}

export interface Evidencia {
  id: string;
  empresaId: string;
  usuarioId: string;
  version: string;
  texto: string;
  firma: string;
  correo: string;
  ip: string;
  navegador: string;
  firmadoEn: Date;
}

/** Huella de todo lo firmado. Si cambia una letra del texto, la firma, la fecha o el correo, deja de coincidir. */
export const huellaDocumento = (e: Evidencia): string =>
  createHash("sha256").update(JSON.stringify([e.id, e.empresaId, e.usuarioId, e.version, e.texto, e.firma, e.correo, e.ip, e.navegador, e.firmadoEn.toISOString()])).digest("hex");
