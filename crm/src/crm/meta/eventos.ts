import { and, eq } from "drizzle-orm";
import { bd } from "@/db/cliente";
import { candidatos, metaConexiones, metaEnvios } from "@/db/esquema";
import { enviarEventos, eventoParaMeta, type Fetch, type FuenteAccion } from "./capi";
import { conexionParaEnviar } from "./conexion";
import type { Atribucion, NombreEvento } from "./tipos";

/**
 * Cuándo y cómo el CRM le avisa a Meta lo que pasó con un lead. NUNCA rompe lo que la persona estaba haciendo: cualquier
 * falla (sin conexión, sin internet, Meta caído, tabla sin migrar) queda en la bitácora o se ignora, y el lead se guarda igual.
 *
 *   Lead            → el lead entró (con el mismo event_id del píxel del navegador, para que Meta no lo cuente dos veces)
 *   LeadCalificado  → pasó a «Calificado»
 *   LeadCaliente    → su valoración es «Caliente» (la que pone la llamada de Manuela)
 *   Schedule        → se agendó una visita o cita
 *   Purchase        → se cerró la venta (con su valor)
 */

// Empresas sin conexión: se recuerda 30 s para no consultar la base en cada cambio de cada lead.
const SIN_CONEXION = new Map<string, number>();
const RECORDAR_MS = 30_000;
export const olvidarSinConexion = (empresaId?: string) => (empresaId ? SIN_CONEXION.delete(empresaId) : SIN_CONEXION.clear());

export interface OpcionesEvento {
  valor?: number | null;
  /** Para reintentos y pruebas. */
  http?: Fetch;
  ahora?: Date;
}

const eventIdDe = (nombre: NombreEvento, candidatoId: string, atribucion?: Atribucion | null) =>
  nombre === "Lead" && atribucion?.event_id ? atribucion.event_id : `${nombre.toLowerCase()}-${candidatoId}`;

export async function enviarEventoDeLead(empresaId: string, candidatoId: string, nombre: NombreEvento, o: OpcionesEvento = {}): Promise<void> {
  try {
    const recordado = SIN_CONEXION.get(empresaId);
    if (recordado && recordado > Date.now()) return;
    const conexion = await conexionParaEnviar(empresaId);
    if (!conexion) {
      SIN_CONEXION.set(empresaId, Date.now() + RECORDAR_MS);
      return;
    }
    const db = await bd();
    const [c] = await db.select().from(candidatos).where(and(eq(candidatos.id, candidatoId), eq(candidatos.empresaId, empresaId))).limit(1);
    if (!c) return;

    const atribucion = (c.atribucion ?? null) as Atribucion | null;
    const eventId = eventIdDe(nombre, candidatoId, atribucion);
    // Cada evento sale una sola vez por lead (menos las compras, que pueden repetirse): si ya salió bien, no se repite.
    if (nombre !== "Purchase") {
      const [previo] = await db
        .select({ id: metaEnvios.id })
        .from(metaEnvios)
        .where(and(eq(metaEnvios.candidatoId, candidatoId), eq(metaEnvios.evento, nombre), eq(metaEnvios.estado, "ok")))
        .limit(1);
      if (previo) return;
    }

    const accion: FuenteAccion = nombre === "Lead" && atribucion?.pagina ? "website" : "system_generated";
    const ev = eventoParaMeta(
      {
        nombre,
        eventId,
        // El lead se cuenta desde que llegó; lo demás, desde ahora.
        momento: nombre === "Lead" ? c.creadoEn : (o.ahora ?? new Date()),
        accion,
        url: atribucion?.pagina ?? null,
        valor: o.valor ?? null,
        usuario: {
          telefono: c.telefono,
          correo: c.email,
          nombre: c.nombre,
          apellidos: c.apellidos,
          ciudad: c.ciudad,
          idExterno: c.id,
          fbp: atribucion?.fbp,
          fbc: atribucion?.fbc,
          agente: atribucion?.agente,
        },
      },
      o.ahora,
    );
    const r = await enviarEventos({ pixelId: conexion.pixelId, token: conexion.token, eventos: [ev], http: o.http });
    await db.insert(metaEnvios).values({ empresaId, candidatoId, evento: nombre, eventId, estado: r.ok ? "ok" : "error", detalle: r.ok ? (r.trazaId ?? null) : (r.error ?? "Error") });
    await db
      .update(metaConexiones)
      .set(r.ok ? { ultimoEnvioEn: new Date(), ultimoError: null } : { ultimoError: r.error ?? "Error" })
      .where(eq(metaConexiones.empresaId, empresaId));
  } catch (e) {
    // Una falla aquí (base sin migrar, red) no puede afectar al lead ni a quien lo está guardando.
    console.error("[meta] no se pudo enviar el evento", nombre, e instanceof Error ? e.message : e);
  }
}

/** Guarda de dónde vino el lead (utm, fbclid, cookies del píxel) para unirlo luego con su anuncio. */
export async function guardarAtribucion(empresaId: string, candidatoId: string, atribucion: Atribucion): Promise<void> {
  if (Object.keys(atribucion).length === 0) return;
  try {
    const db = await bd();
    await db.update(candidatos).set({ atribucion: atribucion as Record<string, string> }).where(and(eq(candidatos.id, candidatoId), eq(candidatos.empresaId, empresaId)));
  } catch (e) {
    console.error("[meta] no se pudo guardar la atribución", e instanceof Error ? e.message : e);
  }
}
