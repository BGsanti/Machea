import { and, count, desc, eq, gte, isNotNull, max, min, sql, sum } from "drizzle-orm";
import { bd } from "@/db/cliente";
import { canales, gastosCanal, metaEnvios } from "@/db/esquema";

/** Lo que la pantalla Canales muestra aparte del informe: la inversión anotada y cómo va la señal a Meta. */
export interface GastoVisible {
  id: string;
  canal: string;
  campana: string | null;
  desde: string;
  hasta: string;
  valor: number;
}

export async function gastosRecientes(empresaId: string): Promise<GastoVisible[]> {
  const db = await bd();
  const filas = await db
    .select({ id: gastosCanal.id, canal: canales.nombre, campana: gastosCanal.campana, desde: gastosCanal.desde, hasta: gastosCanal.hasta, valor: gastosCanal.valor })
    .from(gastosCanal)
    .innerJoin(canales, eq(canales.id, gastosCanal.canalId))
    // Lo importado de Ads Manager son cientos de filas: se resume aparte (pautaImportada).
    .where(and(eq(gastosCanal.empresaId, empresaId), eq(gastosCanal.origen, "manual")))
    .orderBy(desc(gastosCanal.hasta), desc(gastosCanal.creadoEn))
    .limit(12);
  return filas.map((f) => ({ ...f, valor: Number(f.valor) }));
}

export interface PautaImportada {
  filas: number;
  desde: string;
  hasta: string;
  valor: number;
}

/** Lo que ya se subió de Ads Manager, en una línea. null si no se ha subido nada. */
export async function pautaImportada(empresaId: string): Promise<PautaImportada | null> {
  const db = await bd();
  const [r] = await db
    .select({ filas: count(), desde: min(gastosCanal.desde), hasta: max(gastosCanal.hasta), valor: sum(gastosCanal.valor) })
    .from(gastosCanal)
    .where(and(eq(gastosCanal.empresaId, empresaId), eq(gastosCanal.origen, "meta_csv")));
  return r?.filas ? { filas: r.filas, desde: r.desde!, hasta: r.hasta!, valor: Number(r.valor) } : null;
}

export interface SenalMeta {
  /** Eventos que Meta recibió en el periodo, por nombre. */
  recibidos: Record<string, number>;
  /** En cola de reintento. */
  enCola: number;
}

export async function senalMeta(empresaId: string, dias: number): Promise<SenalMeta> {
  const db = await bd();
  const desde = new Date(Date.now() - dias * 24 * 3_600_000);
  const [filas, cola] = await Promise.all([
    db
      .select({ evento: metaEnvios.evento, n: count() })
      .from(metaEnvios)
      .where(and(eq(metaEnvios.empresaId, empresaId), eq(metaEnvios.estado, "ok"), gte(metaEnvios.creadoEn, desde)))
      .groupBy(metaEnvios.evento),
    db.select({ n: sql<number>`count(*)::int` }).from(metaEnvios).where(and(eq(metaEnvios.empresaId, empresaId), isNotNull(metaEnvios.proximoIntentoEn))),
  ]);
  return { recibidos: Object.fromEntries(filas.map((f) => [f.evento, f.n])), enCola: cola[0]?.n ?? 0 };
}
