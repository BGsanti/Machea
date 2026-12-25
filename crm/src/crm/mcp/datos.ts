import { and, desc, eq, gte, isNotNull, isNull, sql } from "drizzle-orm";
import { bd } from "@/db/cliente";
import type { Usuario } from "@/db/contexto";
import { puede } from "@/auth/permisos";
import { mcpAcciones, mcpAccesos, usuarios } from "@/db/esquema";

export interface AccesoVisible {
  id: string;
  cliente: string;
  escribir: boolean;
  /** Null: es de quien mira. */
  de: string | null;
  ultimoUsoEn: string;
  /** Cuántas cosas se hicieron desde ahí en 30 días. */
  usos: number;
}

/** Los Claude conectados: los propios, y para el dueño también los del equipo. */
export async function accesosDe(u: Usuario): Promise<AccesoVisible[]> {
  const db = await bd();
  const filas = await db
    .select({
      id: mcpAccesos.id,
      cliente: mcpAccesos.cliente,
      escribir: mcpAccesos.escribir,
      usuarioId: mcpAccesos.usuarioId,
      nombre: usuarios.name,
      ultimoUsoEn: mcpAccesos.ultimoUsoEn,
      usos: sql<number>`(select count(*)::int from ${mcpAcciones} where ${and(eq(mcpAcciones.accesoId, mcpAccesos.id), gte(mcpAcciones.creadoEn, sql`now() - interval '30 days'`))})`,
    })
    .from(mcpAccesos)
    .innerJoin(usuarios, eq(usuarios.id, mcpAccesos.usuarioId))
    .where(and(eq(mcpAccesos.empresaId, u.empresaId), isNull(mcpAccesos.revocadoEn), isNotNull(mcpAccesos.ultimoUsoEn), puede(u.rol, "configurar") ? undefined : eq(mcpAccesos.usuarioId, u.id)))
    .orderBy(desc(mcpAccesos.ultimoUsoEn))
    .limit(50);
  return filas.map((f) => ({ id: f.id, cliente: f.cliente, escribir: f.escribir, de: f.usuarioId === u.id ? null : f.nombre, ultimoUsoEn: f.ultimoUsoEn!.toISOString(), usos: f.usos }));
}
