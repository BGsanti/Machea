import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

/**
 * Cifrado de las claves de cada empresa: el token de Meta y las de las conexiones externas (AES-256-GCM). Nunca se guardan en claro ni se
 * devuelven al navegador. La clave sale de META_CIFRADO_CLAVE (la misma del backend de Machea, si se quiere un solo
 * secreto) o, si no existe, de AUTH_SECRET. Cambiar esa clave invalida los tokens guardados: hay que volver a pegarlos.
 */
const PREFIJO = "v1";

const secretoBase = () => process.env.META_CIFRADO_CLAVE || process.env.AUTH_SECRET || "";
export const hayClaveDeCifrado = () => secretoBase().length >= 16;

function secreto(): string {
  if (!hayClaveDeCifrado()) throw new Error("Falta META_CIFRADO_CLAVE (o AUTH_SECRET) en el servidor para guardar las claves cifradas.");
  return secretoBase();
}

const clave = () => createHash("sha256").update(`machea-meta-token:${secreto()}`).digest();

/** Firma algo que sale del servidor y vuelve (un estado de OAuth, el id de un cliente): si lo cambian, se nota. `uso` separa las firmas. */
export const firmar = (uso: string, texto: string): string => createHmac("sha256", `machea-firma:${uso}:${secreto()}`).update(texto).digest("base64url");

export function firmaValida(uso: string, texto: string, firma: string): boolean {
  const esperada = Buffer.from(firmar(uso, texto));
  const recibida = Buffer.from(firma);
  return esperada.length === recibida.length && timingSafeEqual(esperada, recibida);
}

export function cifrar(texto: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", clave(), iv);
  const datos = Buffer.concat([c.update(texto, "utf8"), c.final()]);
  return [PREFIJO, iv.toString("base64url"), c.getAuthTag().toString("base64url"), datos.toString("base64url")].join(".");
}

export function descifrar(valor: string): string {
  const [version, iv, etiqueta, datos] = valor.split(".");
  if (version !== PREFIJO || !iv || !etiqueta || !datos) throw new Error("El token guardado no tiene el formato esperado.");
  const d = createDecipheriv("aes-256-gcm", clave(), Buffer.from(iv, "base64url"));
  d.setAuthTag(Buffer.from(etiqueta, "base64url"));
  return Buffer.concat([d.update(Buffer.from(datos, "base64url")), d.final()]).toString("utf8");
}
