import { and, eq, inArray } from "drizzle-orm";
import { bd } from "@/db/cliente";
import { fotosProyecto, proyectos } from "@/db/esquema";
import { almacen } from "./almacen";

/**
 * Borrar proyectos del catálogo de una empresa, de verdad (no «inactivo»): el proyecto, sus fotos y sus archivos. Las
 * páginas /p/<slug> de esos proyectos dejan de existir. Los leads que ya llegaron se quedan: guardan el nombre del
 * proyecto como texto, no como referencia. Solo toca lo de `empresaId`.
 */

async function borrarArchivos(llaves: string[]) {
  const guardado = almacen();
  await Promise.all(llaves.map((l) => guardado.borrar(l).catch((e) => console.error("[crm] no se pudo borrar el archivo de una foto:", e))));
}

/** Los proyectos con ese id de esa empresa y las llaves de sus fotos, antes de borrarlos. */
async function borrarEnLaBase(empresaId: string, ids?: string[]): Promise<{ borrados: number; llaves: string[] }> {
  const db = await bd();
  const dePropia = ids ? and(eq(proyectos.empresaId, empresaId), inArray(proyectos.id, ids)) : eq(proyectos.empresaId, empresaId);
  return db.transaction(async (tx) => {
    const filas = await tx.select({ id: proyectos.id }).from(proyectos).where(dePropia);
    if (!filas.length) return { borrados: 0, llaves: [] };
    const propios = filas.map((f) => f.id);
    const fotos = await tx.select({ llave: fotosProyecto.llave }).from(fotosProyecto).where(and(eq(fotosProyecto.empresaId, empresaId), inArray(fotosProyecto.proyectoId, propios)));
    // Las filas de las fotos caen solas (ON DELETE CASCADE).
    await tx.delete(proyectos).where(and(eq(proyectos.empresaId, empresaId), inArray(proyectos.id, propios)));
    return { borrados: propios.length, llaves: fotos.map((f) => f.llave) };
  });
}

/** true si lo borró. Uno de otra empresa, o que ya no existe, no se toca. */
export async function borrarProyecto(empresaId: string, proyectoId: string): Promise<boolean> {
  const r = await borrarEnLaBase(empresaId, [proyectoId]);
  await borrarArchivos(r.llaves);
  return r.borrados > 0;
}

/** Cuántos borró. */
export async function borrarTodosLosProyectos(empresaId: string): Promise<number> {
  const r = await borrarEnLaBase(empresaId);
  await borrarArchivos(r.llaves);
  return r.borrados;
}
