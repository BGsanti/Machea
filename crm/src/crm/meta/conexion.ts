import { and, desc, eq } from "drizzle-orm";
import { bd } from "@/db/cliente";
import { metaConexiones, metaEnvios } from "@/db/esquema";
import { cifrar, descifrar } from "./cifrado";
import { enviarEventos, esCodigoPrueba, esPixelId, esTokenMeta, eventoParaMeta, type Fetch } from "./capi";

/** Lo que el navegador puede ver de la conexión: nunca el token completo. */
export interface ConexionVisible {
  pixelId: string;
  activo: boolean;
  codigoPrueba: string | null;
  tokenFinal: string;
  ultimoEnvioEn: Date | null;
  ultimoError: string | null;
}

export interface EnvioVisible {
  id: string;
  evento: string;
  estado: "ok" | "error" | "prueba";
  detalle: string | null;
  creadoEn: Date;
}

export async function conexionVisible(empresaId: string): Promise<ConexionVisible | null> {
  const db = await bd();
  const [c] = await db.select().from(metaConexiones).where(eq(metaConexiones.empresaId, empresaId)).limit(1);
  if (!c) return null;
  let final = "••••";
  try {
    final = `••••${descifrar(c.tokenCifrado).slice(-4)}`;
  } catch {
    /* clave cambiada: se verá «••••» y la prueba de conexión dirá que hay que pegar el token otra vez */
  }
  return { pixelId: c.pixelId, activo: c.activo, codigoPrueba: c.codigoPrueba, tokenFinal: final, ultimoEnvioEn: c.ultimoEnvioEn, ultimoError: c.ultimoError };
}

export async function ultimosEnvios(empresaId: string, limite = 8): Promise<EnvioVisible[]> {
  const db = await bd();
  return db
    .select({ id: metaEnvios.id, evento: metaEnvios.evento, estado: metaEnvios.estado, detalle: metaEnvios.detalle, creadoEn: metaEnvios.creadoEn })
    .from(metaEnvios)
    .where(eq(metaEnvios.empresaId, empresaId))
    .orderBy(desc(metaEnvios.creadoEn))
    .limit(limite);
}

export interface EntradaConexion {
  pixelId: string;
  /** Vacío al editar: se queda el token que ya estaba. */
  token: string;
  codigoPrueba: string;
}

export type ResultadoGuardar = { ok: true } | { ok: false; error: string };

export async function guardarConexion(empresaId: string, e: EntradaConexion): Promise<ResultadoGuardar> {
  const pixelId = e.pixelId.replace(/\s+/g, "");
  if (!esPixelId(pixelId)) return { ok: false, error: "El ID del píxel son solo números (unos 15 o 16). Cópialo del Administrador de eventos." };
  const codigo = e.codigoPrueba.trim().toUpperCase();
  if (codigo && !esCodigoPrueba(codigo)) return { ok: false, error: "El código de prueba empieza por TEST (por ejemplo TEST12345). Lo ves en Administrador de eventos → Probar eventos." };
  const token = e.token.trim();
  const db = await bd();
  const [actual] = await db.select().from(metaConexiones).where(eq(metaConexiones.empresaId, empresaId)).limit(1);
  if (!token && !actual) return { ok: false, error: "Falta el token de acceso de la API de Conversiones." };
  if (token && !esTokenMeta(token)) return { ok: false, error: "Ese token no parece válido: es una cadena larga, sin espacios, que suele empezar por EAA." };
  const tokenCifrado = token ? cifrar(token) : actual!.tokenCifrado;
  // Cambiar de píxel o de token borra el último error: era del anterior.
  const valores = { pixelId, tokenCifrado, codigoPrueba: codigo || null, activo: true, actualizadoEn: new Date(), ultimoError: null };
  await db
    .insert(metaConexiones)
    .values({ empresaId, ...valores })
    .onConflictDoUpdate({ target: metaConexiones.empresaId, set: valores });
  return { ok: true };
}

export async function cambiarActivo(empresaId: string, activo: boolean): Promise<void> {
  const db = await bd();
  await db.update(metaConexiones).set({ activo, actualizadoEn: new Date() }).where(eq(metaConexiones.empresaId, empresaId));
}

export async function quitarConexion(empresaId: string): Promise<void> {
  const db = await bd();
  await db.delete(metaConexiones).where(eq(metaConexiones.empresaId, empresaId));
}

/** El ID del píxel de una empresa con la conexión encendida: es público (va en el script de su página). */
export async function pixelPublico(empresaId: string): Promise<string | null> {
  const db = await bd();
  const [c] = await db
    .select({ pixelId: metaConexiones.pixelId })
    .from(metaConexiones)
    .where(and(eq(metaConexiones.empresaId, empresaId), eq(metaConexiones.activo, true)))
    .limit(1);
  return c?.pixelId ?? null;
}

export async function conexionParaEnviar(empresaId: string): Promise<{ pixelId: string; token: string; codigoPrueba: string | null } | null> {
  const db = await bd();
  const [c] = await db.select().from(metaConexiones).where(and(eq(metaConexiones.empresaId, empresaId), eq(metaConexiones.activo, true))).limit(1);
  if (!c) return null;
  try {
    return { pixelId: c.pixelId, token: descifrar(c.tokenCifrado), codigoPrueba: c.codigoPrueba };
  } catch {
    await db.update(metaConexiones).set({ ultimoError: "No se pudo leer el token guardado: pégalo otra vez." }).where(eq(metaConexiones.empresaId, empresaId));
    return null;
  }
}

export type ResultadoPrueba = { ok: true; mensaje: string } | { ok: false; error: string };

/**
 * Manda un evento «Lead» de prueba con el código de prueba de la empresa: aparece en Administrador de eventos → Probar
 * eventos y NO cuenta para sus anuncios. Sin código de prueba no se envía nada (no se ensucian los datos reales).
 */
export async function probarConexion(empresaId: string, http?: Fetch): Promise<ResultadoPrueba> {
  const c = await conexionParaEnviar(empresaId);
  if (!c) return { ok: false, error: "Primero guarda el píxel y el token (y que la conexión esté encendida)." };
  if (!c.codigoPrueba) return { ok: false, error: "Para probar, pega el código de prueba (empieza por TEST) de Administrador de eventos → Probar eventos. Así la prueba no cuenta para tus anuncios." };
  const eventId = `prueba-${Date.now()}`;
  const ev = eventoParaMeta({
    nombre: "Lead",
    eventId,
    momento: new Date(),
    accion: "system_generated",
    usuario: { telefono: "3001234567", correo: "prueba@machea.co", nombre: "Prueba", apellidos: "Machea" },
  });
  const r = await enviarEventos({ pixelId: c.pixelId, token: c.token, eventos: [ev], codigoPrueba: c.codigoPrueba, http });
  const db = await bd();
  await db.insert(metaEnvios).values({ empresaId, evento: "Lead", eventId, estado: r.ok ? "prueba" : "error", detalle: r.ok ? `Prueba recibida por Meta (${r.trazaId ?? "sin traza"})` : r.error ?? "Error" });
  await db
    .update(metaConexiones)
    .set(r.ok ? { ultimoError: null, ultimoEnvioEn: new Date() } : { ultimoError: r.error ?? "Error" })
    .where(eq(metaConexiones.empresaId, empresaId));
  return r.ok ? { ok: true, mensaje: "Meta recibió el evento de prueba. Míralo en Administrador de eventos → Probar eventos." } : { ok: false, error: r.error ?? "Meta rechazó la prueba." };
}
