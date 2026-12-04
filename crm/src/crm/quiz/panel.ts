import { and, count, eq, isNull, sql } from "drizzle-orm";
import { bd } from "@/db/cliente";
import { empresaActual } from "@/db/empresa";
import { configuracion, proyectos } from "@/db/esquema";
import { asegurarFormularioProyecto } from "../catalogo/publico";
import { AJUSTES_VACIOS, ajustesGuardados, normalizarAjustes, type AjustesMatch } from "./preguntas";

/** Lo que muestra CRM › Formularios › Match: las preguntas como las dejó la empresa y cuántos proyectos puntúan. */
export async function matchDeLaEmpresa(): Promise<{ ajustes: AjustesMatch; catalogoSlug: string | null; enElMatch: number; guardado: boolean }> {
  const db = await bd();
  const empresaId = await empresaActual();
  const [[c], [n]] = await Promise.all([
    db.select({ preguntas: configuracion.matchPreguntas, slug: configuracion.catalogoSlug }).from(configuracion).where(eq(configuracion.empresaId, empresaId)),
    db
      .select({ n: count() })
      .from(proyectos)
      .where(and(eq(proyectos.empresaId, empresaId), eq(proyectos.activo, true), isNull(proyectos.motivoFueraDelMatch))),
  ]);
  // Guardar el formulario de match es lo que crea los enlaces: hasta entonces no hay nada publicado.
  return { ajustes: ajustesGuardados(c?.preguntas), catalogoSlug: c?.slug ?? null, enElMatch: n?.n ?? 0, guardado: c?.preguntas != null };
}

/**
 * Crea y publica el formulario general (match) de la empresa con sus preguntas de siempre. Se llama al cargar sus proyectos:
 * desde ese momento existen su catálogo, el formulario general y la página de cada proyecto. Si ya tiene preguntas
 * guardadas (propias o las de siempre), no las toca.
 */
export async function publicarFormularioGeneral(empresaId: string): Promise<void> {
  const db = await bd();
  await db
    .insert(configuracion)
    .values({ empresaId, matchPreguntas: AJUSTES_VACIOS })
    .onConflictDoUpdate({ target: configuracion.empresaId, set: { matchPreguntas: sql`coalesce(${configuracion.matchPreguntas}, ${JSON.stringify(AJUSTES_VACIOS)}::jsonb)`, actualizadoEn: new Date() } });
}

/** Lo que una empresa con catálogo debe tener ya creado: el formulario general y el formulario de las páginas de proyecto. */
export async function completarFormularios(empresaId: string, usuarioId: string, nombreEmpresa: string): Promise<void> {
  await asegurarFormularioProyecto(empresaId, usuarioId, nombreEmpresa);
  await publicarFormularioGeneral(empresaId);
}

/** Guarda los cambios a las preguntas (ya validados por `normalizarAjustes`). Lanza si no son válidos. */
export async function guardarAjustesMatch(empresaId: string, entrada: unknown): Promise<void> {
  const r = normalizarAjustes(entrada);
  if (!r.ok) throw new Error(r.error);
  const db = await bd();
  await db
    .insert(configuracion)
    .values({ empresaId, matchPreguntas: r.valor })
    .onConflictDoUpdate({ target: configuracion.empresaId, set: { matchPreguntas: r.valor, actualizadoEn: new Date() } });
}
