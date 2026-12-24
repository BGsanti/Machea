import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

/**
 * Cifrado del token de la API de Conversiones de cada empresa (AES-256-GCM). El token nunca se guarda en claro ni se
 * devuelve al navegador. La clave sale de META_CIFRADO_CLAVE (la misma del backend de Machea, si se quiere un solo
 * secreto) o, si no existe, de AUTH_SECRET. Cambiar esa clave invalida los tokens guardados: hay que volver a pegarlos.
 */
const PREFIJO = "v1";

function clave(): Buffer {
  const secreto = process.env.META_CIFRADO_CLAVE || process.env.AUTH_SECRET;
  if (!secreto || secreto.length < 16) throw new Error("Falta META_CIFRADO_CLAVE (o AUTH_SECRET) para guardar el token de Meta.");
  return createHash("sha256").update(`machea-meta-token:${secreto}`).digest();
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
