import { randomBytes } from "node:crypto";
import { and, eq, inArray } from "drizzle-orm";
import { bd, type BaseDatos } from "@/db/cliente";
import { configuracion, proyectos } from "@/db/esquema";
import type { ProyectoImportado } from "./importar";
import { normalizar } from "./modelo";

/**
 * Guardar el catálogo que subió una empresa (`importar.ts` ya lo leyó y validó). Siempre dentro de una sola empresa:
 * `empresaId` llega del servidor (la sesión), nunca del navegador.
 */

/** «Torre Fontibón · Etapa 2!» → «torre-fontibon-etapa-2». */
export function baseDeSlug(nombre: string, porDefecto: string): string {
  return (
    normalizar(nombre).replace(/ /g, "-").slice(0, 40).replace(/-+$/g, "") || porDefecto
  );
}

async function slugLibre(base: string, ocupado: (slug: string) => Promise<boolean>, primeroSinSufijo: boolean): Promise<string> {
  if (primeroSinSufijo && !(await ocupado(base))) return base;
  for (let intento = 0; intento < 6; intento++) {
    const slug = `${base}-${randomBytes(2).toString("hex")}`;
    if (!(await ocupado(slug))) return slug;
  }
  return `${base}-${randomBytes(4).toString("hex")}`;
}

const slugDeProyecto = (db: BaseDatos, nombre: string) =>
  slugLibre(
    baseDeSlug(nombre, "proyecto"),
    async (slug) => (await db.select({ id: proyectos.id }).from(proyectos).where(eq(proyectos.slug, slug)).limit(1)).length > 0,
    false,
  );

export interface FilaParaGuardar {
  proyecto: ProyectoImportado;
  fueraDelMatch: string | null;
}

export interface ResumenGuardado {
  creados: number;
  actualizados: number;
  desactivados: number;
}

/**
 * Crea o actualiza cada proyecto, emparejando por nombre (sin importar mayúsculas ni tildes), y desactiva los de la
 * empresa que ya no vienen en el archivo: no se borran, porque sus leads y sus fotos siguen apuntando a ellos.
 * El slug de un proyecto existente no cambia, para que su link no se rompa. Todo o nada: va en una transacción.
 */
export async function guardarCatalogo(empresaId: string, usuarioId: string | null, filas: FilaParaGuardar[]): Promise<ResumenGuardado> {
  const db = await bd();
  return db.transaction(async (tx) => {
    const existentes = await tx
      .select({ id: proyectos.id, nombre: proyectos.nombre, slug: proyectos.slug, activo: proyectos.activo })
      .from(proyectos)
      .where(eq(proyectos.empresaId, empresaId));
    const porNombre = new Map(existentes.map((p) => [normalizar(p.nombre), p]));
    const tocados = new Set<string>();
    let creados = 0;
    let actualizados = 0;

    for (const { proyecto: p, fueraDelMatch } of filas) {
      const valores = {
        nombre: p.nombre,
        ciudad: p.ciudad,
        localidad: p.localidad,
        barrio: p.barrio,
        direccion: p.direccion,
        precioDesde: p.precioDesde,
        tipoVivienda: p.tipoVivienda,
        habitaciones: p.habitaciones.length ? p.habitaciones : null,
        banos: p.banos,
        areaDesde: p.areaDesde,
        amenidades: p.amenidades.length ? p.amenidades : null,
        operacion: p.operacion,
        descripcion: p.descripcion,
        sitioWeb: p.sitioWeb,
        motivoFueraDelMatch: fueraDelMatch,
        activo: true,
        actualizadoEn: new Date(),
      };
      const clave = normalizar(p.nombre);
      const previo = porNombre.get(clave);
      if (previo) {
        if (tocados.has(previo.id)) continue; // el mismo nombre dos veces en el archivo: importar.ts ya lo reporta
        await tx
          .update(proyectos)
          .set({ ...valores, slug: previo.slug ?? (await slugDeProyecto(tx as unknown as BaseDatos, p.nombre)) })
          .where(and(eq(proyectos.id, previo.id), eq(proyectos.empresaId, empresaId)));
        tocados.add(previo.id);
        actualizados++;
      } else {
        const [nuevo] = await tx
          .insert(proyectos)
          .values({ ...valores, empresaId, slug: await slugDeProyecto(tx as unknown as BaseDatos, p.nombre), propietarioId: usuarioId, creadoPorId: usuarioId })
          .returning({ id: proyectos.id });
        tocados.add(nuevo!.id);
        porNombre.set(clave, { id: nuevo!.id, nombre: p.nombre, slug: null, activo: true });
        creados++;
      }
    }

    const aDesactivar = existentes.filter((p) => p.activo && !tocados.has(p.id)).map((p) => p.id);
    if (aDesactivar.length) {
      await tx
        .update(proyectos)
        .set({ activo: false, actualizadoEn: new Date() })
        .where(and(eq(proyectos.empresaId, empresaId), inArray(proyectos.id, aDesactivar)));
    }
    return { creados, actualizados, desactivados: aDesactivar.length };
  });
}

/**
 * El slug del catálogo público de la empresa (/c/<slug>). Se crea una vez, a partir de su nombre, y no cambia:
 * el primero que lo pide se queda con el nombre limpio, los siguientes llevan un sufijo.
 */
export async function asegurarSlugCatalogo(empresaId: string, nombreEmpresa: string): Promise<string> {
  const db = await bd();
  const [actual] = await db.select({ slug: configuracion.catalogoSlug }).from(configuracion).where(eq(configuracion.empresaId, empresaId));
  if (actual?.slug) return actual.slug;
  const slug = await slugLibre(
    baseDeSlug(nombreEmpresa, "catalogo"),
    async (s) => (await db.select({ id: configuracion.empresaId }).from(configuracion).where(eq(configuracion.catalogoSlug, s)).limit(1)).length > 0,
    true,
  );
  await db
    .insert(configuracion)
    .values({ empresaId, nombreEmpresa, catalogoSlug: slug })
    .onConflictDoUpdate({ target: configuracion.empresaId, set: { catalogoSlug: slug } });
  return slug;
}
