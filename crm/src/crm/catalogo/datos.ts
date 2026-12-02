import { and, asc, count, desc, eq, isNull } from "drizzle-orm";
import { bd } from "@/db/cliente";
import { empresaActual } from "@/db/empresa";
import { configuracion, formularios, fotosProyecto, proyectos } from "@/db/esquema";
import { contarEnvios } from "../formularios/datos";
import { tipografiaPermitida } from "./tipografias";

/** Un proyecto del catálogo, como lo muestra el panel de Formularios. */
export interface ProyectoDelPanel {
  id: string;
  nombre: string;
  slug: string | null;
  ciudad: string | null;
  localidad: string | null;
  precioDesde: number | null;
  tipoVivienda: string | null;
  habitaciones: number[];
  areaDesde: number | null;
  operacion: string;
  activo: boolean;
  motivoFueraDelMatch: string | null;
  fotos: number;
}

/** El catálogo de la empresa de quien mira: activos primero, luego por nombre. */
export async function listarCatalogo(): Promise<ProyectoDelPanel[]> {
  const db = await bd();
  const empresaId = await empresaActual();
  const [filas, conteo] = await Promise.all([
    db.select().from(proyectos).where(eq(proyectos.empresaId, empresaId)).orderBy(desc(proyectos.activo), asc(proyectos.nombre)),
    db.select({ proyectoId: fotosProyecto.proyectoId, n: count() }).from(fotosProyecto).where(eq(fotosProyecto.empresaId, empresaId)).groupBy(fotosProyecto.proyectoId),
  ]);
  const fotos = new Map(conteo.map((c) => [c.proyectoId, c.n]));
  return filas.map((p) => ({
    id: p.id,
    nombre: p.nombre,
    slug: p.slug,
    ciudad: p.ciudad,
    localidad: p.localidad,
    precioDesde: p.precioDesde,
    tipoVivienda: p.tipoVivienda,
    habitaciones: p.habitaciones ?? [],
    areaDesde: p.areaDesde,
    operacion: p.operacion,
    activo: p.activo,
    motivoFueraDelMatch: p.motivoFueraDelMatch,
    fotos: fotos.get(p.id) ?? 0,
  }));
}

/** El formulario que sale en la página de cada proyecto (se crea solo al subir el catálogo): para editarlo y ver sus respuestas. */
export async function formularioDeProyectos(): Promise<{ id: string; estado: string; envios: number } | null> {
  const db = await bd();
  const empresaId = await empresaActual();
  const [c] = await db.select({ id: configuracion.formularioProyectoId }).from(configuracion).where(eq(configuracion.empresaId, empresaId));
  if (!c?.id) return null;
  const [f] = await db.select({ id: formularios.id, estado: formularios.estado }).from(formularios).where(and(eq(formularios.id, c.id), eq(formularios.empresaId, empresaId)));
  if (!f) return null;
  return { id: f.id, estado: f.estado, envios: await contarEnvios(f.id, new Date(0)) };
}

/** La marca y el slug del catálogo público de la empresa de quien mira. */
export async function marcaDeLaEmpresa() {
  const db = await bd();
  const [c] = await db
    .select({ colores: configuracion.marcaColores, fuente: configuracion.marcaFuente, logoLlave: configuracion.logoLlave, catalogoSlug: configuracion.catalogoSlug, nombre: configuracion.nombreEmpresa, preguntas: configuracion.matchPreguntas })
    .from(configuracion)
    .where(eq(configuracion.empresaId, await empresaActual()));
  // `guardado`: la empresa guardó su formulario de match, que es lo que crea sus enlaces públicos.
  return { colores: c?.colores ?? null, fuente: tipografiaPermitida(c?.fuente), tieneLogo: Boolean(c?.logoLlave), catalogoSlug: c?.catalogoSlug ?? null, nombre: c?.nombre ?? "", guardado: c?.preguntas != null };
}

/** Lo que muestra el indicador de pasos: qué está hecho y un resumen corto de cada paso. */
export async function estadoDePasos(): Promise<{ proyectos?: string; marca?: string; match?: string }> {
  const db = await bd();
  const empresaId = await empresaActual();
  const [[activos], [enMatch], marca] = await Promise.all([
    db.select({ n: count() }).from(proyectos).where(and(eq(proyectos.empresaId, empresaId), eq(proyectos.activo, true))),
    db.select({ n: count() }).from(proyectos).where(and(eq(proyectos.empresaId, empresaId), eq(proyectos.activo, true), isNull(proyectos.motivoFueraDelMatch))),
    marcaDeLaEmpresa(),
  ]);
  const n = activos?.n ?? 0;
  const m = enMatch?.n ?? 0;
  return {
    proyectos: n ? `${n} ${n === 1 ? "proyecto" : "proyectos"}` : undefined,
    marca: marca.colores && marca.tieneLogo ? "Colores y logo listos" : undefined,
    // Listo cuando la empresa guardó su formulario de match: ahí se crean sus enlaces.
    match: m && marca.guardado ? `${m} ${m === 1 ? "proyecto puntúa" : "proyectos puntúan"}` : undefined,
  };
}
