import { randomUUID } from "node:crypto";
import { and, asc, count, eq, max, min } from "drizzle-orm";
import { bd } from "@/db/cliente";
import { configuracion, fotosProyecto, proyectos } from "@/db/esquema";
import { almacen } from "./almacen";
import { procesarImagen } from "./imagenes";
import { tipografiaPermitida } from "./tipografias";

/**
 * Fotos de los proyectos y marca de la empresa (logo y colores). Toda función recibe `empresaId` del servidor (la
 * sesión) y filtra por él: una empresa nunca ve ni toca lo de otra. El archivo va al almacén; la fila, a la base.
 */

export const MAX_FOTOS_POR_PROYECTO = 12;
const LADO_FOTO = 1600;
const LADO_LOGO = 600;

export interface FotoDelPanel {
  id: string;
  orden: number;
  tipo: string;
  ancho: number;
  alto: number;
  bytes: number;
}

async function exigirProyecto(empresaId: string, proyectoId: string) {
  const db = await bd();
  const [p] = await db
    .select({ id: proyectos.id })
    .from(proyectos)
    .where(and(eq(proyectos.id, proyectoId), eq(proyectos.empresaId, empresaId)))
    .limit(1);
  if (!p) throw new Error("Ese proyecto no existe.");
}

export async function fotosDe(empresaId: string, proyectoId: string): Promise<FotoDelPanel[]> {
  const db = await bd();
  return db
    .select({ id: fotosProyecto.id, orden: fotosProyecto.orden, tipo: fotosProyecto.tipo, ancho: fotosProyecto.ancho, alto: fotosProyecto.alto, bytes: fotosProyecto.bytes })
    .from(fotosProyecto)
    .where(and(eq(fotosProyecto.empresaId, empresaId), eq(fotosProyecto.proyectoId, proyectoId)))
    .orderBy(asc(fotosProyecto.orden), asc(fotosProyecto.creadoEn));
}

/** Procesa la imagen (ver imagenes.ts), la guarda y la pone al final. La primera de la lista es la portada. */
export async function agregarFoto(empresaId: string, proyectoId: string, datos: Uint8Array): Promise<FotoDelPanel> {
  await exigirProyecto(empresaId, proyectoId);
  const db = await bd();
  const filtro = and(eq(fotosProyecto.empresaId, empresaId), eq(fotosProyecto.proyectoId, proyectoId));
  const [{ n, ultimo }] = (await db.select({ n: count(), ultimo: max(fotosProyecto.orden) }).from(fotosProyecto).where(filtro)) as [{ n: number; ultimo: number | null }];
  if (n >= MAX_FOTOS_POR_PROYECTO) throw new Error(`Cada proyecto puede tener máximo ${MAX_FOTOS_POR_PROYECTO} fotos.`);
  const lista = await procesarImagen(datos, { maxLado: LADO_FOTO });
  const id = randomUUID();
  const llave = `${empresaId}/proyectos/${proyectoId}/${id}.webp`;
  await almacen().guardar(llave, lista.datos, lista.tipo);
  const [fila] = await db
    .insert(fotosProyecto)
    .values({ id, empresaId, proyectoId, orden: (ultimo ?? -1) + 1, llave, tipo: lista.tipo, ancho: lista.ancho, alto: lista.alto, bytes: lista.bytes })
    .returning({ id: fotosProyecto.id, orden: fotosProyecto.orden, tipo: fotosProyecto.tipo, ancho: fotosProyecto.ancho, alto: fotosProyecto.alto, bytes: fotosProyecto.bytes });
  return fila!;
}

/** true si la borró. Una foto de otra empresa no se toca. */
export async function borrarFoto(empresaId: string, fotoId: string): Promise<boolean> {
  const db = await bd();
  const [borrada] = await db
    .delete(fotosProyecto)
    .where(and(eq(fotosProyecto.id, fotoId), eq(fotosProyecto.empresaId, empresaId)))
    .returning({ llave: fotosProyecto.llave });
  if (!borrada) return false;
  await almacen().borrar(borrada.llave).catch((e) => console.error("[crm] no se pudo borrar el archivo de una foto:", e));
  return true;
}

/** Sube la foto al primer lugar: pasa a ser la portada del proyecto. */
export async function hacerPortada(empresaId: string, fotoId: string): Promise<void> {
  const db = await bd();
  const [foto] = await db
    .select({ proyectoId: fotosProyecto.proyectoId })
    .from(fotosProyecto)
    .where(and(eq(fotosProyecto.id, fotoId), eq(fotosProyecto.empresaId, empresaId)));
  if (!foto) return;
  const [{ primero }] = (await db
    .select({ primero: min(fotosProyecto.orden) })
    .from(fotosProyecto)
    .where(and(eq(fotosProyecto.empresaId, empresaId), eq(fotosProyecto.proyectoId, foto.proyectoId)))) as [{ primero: number | null }];
  await db
    .update(fotosProyecto)
    .set({ orden: (primero ?? 0) - 1 })
    .where(and(eq(fotosProyecto.id, fotoId), eq(fotosProyecto.empresaId, empresaId)));
}

/**
 * Para /api/fotos/<id>: la foto de un proyecto activo la ve cualquiera (sale en las páginas públicas). La de un
 * proyecto inactivo solo la ve su propia empresa, en el panel.
 */
export async function fotoParaServir(fotoId: string, empresaDeQuienMira: string | null): Promise<{ datos: Uint8Array; tipo: string; publica: boolean } | null> {
  if (!/^[0-9a-f-]{36}$/i.test(fotoId)) return null;
  const db = await bd();
  const [f] = await db
    .select({ llave: fotosProyecto.llave, tipo: fotosProyecto.tipo, empresaId: fotosProyecto.empresaId, activo: proyectos.activo })
    .from(fotosProyecto)
    .innerJoin(proyectos, eq(proyectos.id, fotosProyecto.proyectoId))
    .where(eq(fotosProyecto.id, fotoId))
    .limit(1);
  if (!f || (!f.activo && f.empresaId !== empresaDeQuienMira)) return null;
  const datos = await almacen().leer(f.llave);
  return datos ? { datos, tipo: f.tipo, publica: f.activo } : null;
}

// ---------------------------------------------------------------------------
// Marca: logo y colores
// ---------------------------------------------------------------------------

async function guardarEnConfiguracion(empresaId: string, cambios: Partial<typeof configuracion.$inferInsert>) {
  const db = await bd();
  await db
    .insert(configuracion)
    .values({ empresaId, ...cambios })
    .onConflictDoUpdate({ target: configuracion.empresaId, set: { ...cambios, actualizadoEn: new Date() } });
}

/** Procesa y guarda el logo, y borra el anterior. */
export async function guardarLogo(empresaId: string, datos: Uint8Array): Promise<void> {
  const lista = await procesarImagen(datos, { maxLado: LADO_LOGO });
  const db = await bd();
  const [antes] = await db.select({ llave: configuracion.logoLlave }).from(configuracion).where(eq(configuracion.empresaId, empresaId));
  const llave = `${empresaId}/marca/logo-${randomUUID()}.webp`;
  await almacen().guardar(llave, lista.datos, lista.tipo);
  await guardarEnConfiguracion(empresaId, { logoLlave: llave, logoTipo: lista.tipo });
  if (antes?.llave) await almacen().borrar(antes.llave).catch((e) => console.error("[crm] no se pudo borrar el logo anterior:", e));
}

/** El logo de la empresa de ese catálogo público (/c/<slug>), o null. */
export async function logoParaServir(catalogoSlug: string): Promise<{ datos: Uint8Array; tipo: string } | null> {
  if (!/^[a-z0-9][a-z0-9-]{0,60}$/.test(catalogoSlug)) return null;
  const db = await bd();
  const [c] = await db.select({ llave: configuracion.logoLlave, tipo: configuracion.logoTipo }).from(configuracion).where(eq(configuracion.catalogoSlug, catalogoSlug));
  if (!c?.llave) return null;
  const datos = await almacen().leer(c.llave);
  return datos ? { datos, tipo: c.tipo ?? "image/webp" } : null;
}

export interface ColoresMarca {
  primario: string;
  secundario: string;
  acento: string;
}

export async function guardarColores(empresaId: string, colores: ColoresMarca): Promise<void> {
  const limpios = {} as ColoresMarca;
  for (const clave of ["primario", "secundario", "acento"] as const) {
    const valor = String(colores?.[clave] ?? "").trim().toLowerCase();
    if (!/^#[0-9a-f]{6}$/.test(valor)) throw new Error("Cada color debe ser como #c0392b.");
    limpios[clave] = valor;
  }
  await guardarEnConfiguracion(empresaId, { marcaColores: limpios });
}

/** Guarda la tipografía de la marca. Solo una fuente de la lista permitida; vacío o desconocida deja la de Machea (null). */
export async function guardarFuente(empresaId: string, fuente: unknown): Promise<void> {
  await guardarEnConfiguracion(empresaId, { marcaFuente: tipografiaPermitida(fuente) });
}
