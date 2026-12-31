import { and, eq, gte, isNotNull, notLike, sql } from "drizzle-orm";
import { bd } from "@/db/cliente";
import { candidatos, metaEnvios } from "@/db/esquema";
import { VERSION_GRAPH } from "./capi";
import { conexionParaEnviar } from "./conexion";

/** Cómo va la señal: lo que salió, lo que falló y qué tan fácil le queda a Meta reconocer a cada persona. */
export interface SaludEvento {
  evento: string;
  ok: number;
  fallo: number;
  enCola: number;
}
export interface Salud {
  eventos: SaludEvento[];
  /** De los leads avisados, cuántos llevan cada dato (0 a 100). Null si todavía no hay ninguno. */
  datos: { leads: number; telefono: number; correo: number; anuncio: number } | null;
}

export async function saludDeMeta(empresaId: string, dias = 30): Promise<Salud> {
  const db = await bd();
  const reciente = and(eq(metaEnvios.empresaId, empresaId), gte(metaEnvios.creadoEn, new Date(Date.now() - dias * 86_400_000)));
  const n = (cuando: ReturnType<typeof sql>) => sql<number>`(count(*) filter (where ${cuando}))::int`;
  const cola = isNotNull(metaEnvios.proximoIntentoEn);
  const a = candidatos.atribucion;
  const leads = db.$with("avisados").as(db.selectDistinct({ id: metaEnvios.candidatoId }).from(metaEnvios).where(and(reciente, eq(metaEnvios.estado, "ok"), isNotNull(metaEnvios.candidatoId))));
  const [eventos, [d]] = await Promise.all([
    db
      .select({ evento: metaEnvios.evento, ok: n(sql`${metaEnvios.estado} = 'ok'`), fallo: n(sql`${metaEnvios.estado} = 'error' and not (${cola})`), enCola: n(sql`${cola}`) })
      .from(metaEnvios)
      .where(and(reciente, notLike(metaEnvios.eventId, "prueba-%")))
      .groupBy(metaEnvios.evento),
    db
      .with(leads)
      .select({
        leads: sql<number>`count(*)::int`,
        telefono: n(sql`coalesce(${candidatos.telefono}, '') <> ''`),
        correo: n(sql`coalesce(${candidatos.email}, '') <> ''`),
        anuncio: n(sql`${a} ->> 'fbc' is not null or ${a} ->> 'fbclid' is not null or ${a} ->> 'lead_id' is not null`),
      })
      .from(candidatos)
      .innerJoin(leads, eq(leads.id, candidatos.id)),
  ]);
  const pct = (v: number) => Math.round((v / d!.leads) * 100);
  return { eventos, datos: d?.leads ? { leads: d.leads, telefono: pct(d.telefono), correo: pct(d.correo), anuncio: pct(d.anuncio) } : null };
}

export interface CalidadEvento {
  evento: string;
  /** De 0 a 10: qué tan bien reconoce Meta a las personas (Event Match Quality). */
  nota: number | null;
}
type Pedir = (url: string, init: { headers: Record<string, string>; signal: AbortSignal }) => Promise<{ json: () => Promise<unknown> }>;

/** La nota que Meta le pone a los eventos del sitio (Dataset Quality API). Meta solo la calcula para esos, no para los del CRM. */
export async function calidadSegunMeta(empresaId: string, http: Pedir = (u, i) => fetch(u, i)): Promise<{ ok: true; eventos: CalidadEvento[] } | { ok: false; error: string }> {
  const c = await conexionParaEnviar(empresaId);
  if (!c) return { ok: false, error: "Primero conecta tu píxel." };
  try {
    const q = new URLSearchParams({ dataset_id: c.pixelId, fields: "web{event_name,event_match_quality{composite_score}}" });
    const r = await http(`https://graph.facebook.com/${VERSION_GRAPH}/dataset_quality?${q}`, { headers: { authorization: `Bearer ${c.token}` }, signal: AbortSignal.timeout(8000) });
    const j = (await r.json()) as { web?: { event_name?: string; event_match_quality?: { composite_score?: number } }[]; error?: { code?: number } };
    if (j.error) return { ok: false, error: j.error.code === 190 ? "El token venció. Genera uno nuevo y pégalo otra vez." : "Meta no dejó ver la calidad con este token. Puedes verla en el Administrador de eventos." };
    return { ok: true, eventos: (j.web ?? []).filter((e) => e.event_name).map((e) => ({ evento: e.event_name!, nota: typeof e.event_match_quality?.composite_score === "number" ? e.event_match_quality.composite_score : null })) };
  } catch {
    return { ok: false, error: "Meta no respondió. Intenta de nuevo en un momento." };
  }
}
