import { pixelPublico } from "../meta/conexion";
import { and, asc, eq, inArray } from "drizzle-orm";
import { bd } from "@/db/cliente";
import { configuracion, formularios, fotosProyecto, proyectos } from "@/db/esquema";
import { configDe, firmarToken, slugUnico } from "../formularios/datos";
import { plantillaFormulario, textoAutorizacionProyecto, VERSION_AUTORIZACION_PROYECTO } from "../formularios/plantillas";
import type { ConfigFormulario } from "../formularios/tipos";
import { tipografiaPermitida } from "./tipografias";

/**
 * Lo que ven las páginas públicas: el catálogo de una empresa (/c/<slug>) y la página de un proyecto (/p/<slug>).
 * Sin sesión, así que solo sale lo activo y solo lo que una persona de afuera debe ver: nada de dueños, notas ni ids
 * internos de la empresa.
 */

export interface MarcaPublica {
  nombre: string;
  catalogoSlug: string;
  colores: { primario: string; secundario: string; acento: string };
  tieneLogo: boolean;
  /** La tipografía de la marca (de la lista permitida), o null para la del sistema. */
  fuente: string | null;
}

export interface TarjetaProyecto {
  nombre: string;
  slug: string;
  ciudad: string | null;
  localidad: string | null;
  barrio: string | null;
  precioDesde: number | null;
  tipoVivienda: string | null;
  habitaciones: number[];
  areaDesde: number | null;
  operacion: string;
  portada: string | null;
}

export interface ProyectoPublico extends TarjetaProyecto {
  direccion: string | null;
  banos: number | null;
  amenidades: string[];
  descripcion: string | null;
  sitioWeb: string | null;
  fotos: string[];
}

export const COLORES_POR_DEFECTO = { primario: "#ff6259", secundario: "#1f2e42", acento: "#f5b041" };
export const esSlug = (s: string) => /^[a-z0-9][a-z0-9-]{0,60}$/.test(s);

async function marcaPorEmpresa(empresaId: string): Promise<MarcaPublica | null> {
  const db = await bd();
  const [c] = await db.select().from(configuracion).where(eq(configuracion.empresaId, empresaId));
  // Los enlaces se crean al guardar el formulario de match (CRM › Formularios › Match): antes de eso no hay nada público.
  if (!c?.catalogoSlug || c.matchPreguntas == null) return null;
  return { nombre: c.nombreEmpresa, catalogoSlug: c.catalogoSlug, colores: c.marcaColores ?? COLORES_POR_DEFECTO, tieneLogo: Boolean(c.logoLlave), fuente: tipografiaPermitida(c.marcaFuente) };
}

/** Las fotos de cada proyecto (la primera es la portada), en una sola consulta. */
export async function fotosPorProyecto(ids: string[]): Promise<Map<string, string[]>> {
  const mapa = new Map<string, string[]>();
  if (!ids.length) return mapa;
  const db = await bd();
  const filas = await db
    .select({ id: fotosProyecto.id, proyectoId: fotosProyecto.proyectoId })
    .from(fotosProyecto)
    .where(inArray(fotosProyecto.proyectoId, ids))
    .orderBy(asc(fotosProyecto.orden), asc(fotosProyecto.creadoEn));
  for (const f of filas) mapa.set(f.proyectoId, [...(mapa.get(f.proyectoId) ?? []), f.id]);
  return mapa;
}

function tarjeta(p: typeof proyectos.$inferSelect, fotos: string[]): TarjetaProyecto {
  return {
    nombre: p.nombre,
    slug: p.slug!,
    ciudad: p.ciudad,
    localidad: p.localidad,
    barrio: p.barrio,
    precioDesde: p.precioDesde,
    tipoVivienda: p.tipoVivienda,
    habitaciones: p.habitaciones ?? [],
    areaDesde: p.areaDesde,
    operacion: p.operacion,
    portada: fotos[0] ?? null,
  };
}

export async function catalogoPublico(slug: string): Promise<{ marca: MarcaPublica; proyectos: TarjetaProyecto[]; pixel: string | null } | null> {
  if (!esSlug(slug)) return null;
  const db = await bd();
  const [c] = await db.select({ empresaId: configuracion.empresaId }).from(configuracion).where(eq(configuracion.catalogoSlug, slug));
  if (!c) return null;
  const marca = await marcaPorEmpresa(c.empresaId);
  if (!marca) return null;
  const filas = await db
    .select()
    .from(proyectos)
    .where(and(eq(proyectos.empresaId, c.empresaId), eq(proyectos.activo, true)))
    .orderBy(asc(proyectos.nombre));
  const conSlug = filas.filter((p) => p.slug);
  const fotos = await fotosPorProyecto(conSlug.map((p) => p.id));
  return { marca, proyectos: conSlug.map((p) => tarjeta(p, fotos.get(p.id) ?? [])), pixel: await pixelPublico(c.empresaId) };
}

export interface FormularioDeProyecto {
  slug: string;
  token: string;
  config: ConfigFormulario;
}

export async function proyectoPublico(slug: string): Promise<{ marca: MarcaPublica; proyecto: ProyectoPublico; formulario: FormularioDeProyecto | null; pixel: string | null } | null> {
  if (!esSlug(slug)) return null;
  const db = await bd();
  const [p] = await db.select().from(proyectos).where(and(eq(proyectos.slug, slug), eq(proyectos.activo, true)));
  if (!p) return null;
  const marca = await marcaPorEmpresa(p.empresaId);
  if (!marca) return null;
  const fotos = (await fotosPorProyecto([p.id])).get(p.id) ?? [];
  const proyecto: ProyectoPublico = {
    ...tarjeta(p, fotos),
    direccion: p.direccion,
    banos: p.banos,
    amenidades: p.amenidades ?? [],
    descripcion: p.descripcion,
    sitioWeb: p.sitioWeb,
    fotos,
  };

  // El formulario de la página: el de la plantilla «apartamento» de la empresa, solo si está publicado.
  const [c] = await db.select({ id: configuracion.formularioProyectoId }).from(configuracion).where(eq(configuracion.empresaId, p.empresaId));
  let formulario: FormularioDeProyecto | null = null;
  if (c?.id) {
    const [f] = await db.select().from(formularios).where(and(eq(formularios.id, c.id), eq(formularios.empresaId, p.empresaId)));
    const config = f && f.estado === "activo" ? configDe(f.config) : null;
    if (f && config) formulario = { slug: f.slug, token: firmarToken(f.slug), config };
  }
  return { marca, proyecto, formulario, pixel: await pixelPublico(p.empresaId) };
}

/**
 * Cuando la empresa cambia su nombre, el formulario de proyectos (que lo lleva copiado en la marca y en el texto de
 * autorización) debe seguirlo. Solo se reemplaza lo que sigue siendo el texto automático con el nombre anterior: si la
 * empresa ya escribió otro nombre de marca u otra autorización, se respeta.
 */
export async function renombrarEnFormularioProyecto(empresaId: string, anterior: string, nuevo: string): Promise<void> {
  const antes = anterior.trim();
  const ahora = nuevo.trim();
  if (!ahora || antes === ahora) return;
  const db = await bd();
  const [c] = await db.select({ id: configuracion.formularioProyectoId }).from(configuracion).where(eq(configuracion.empresaId, empresaId));
  if (!c?.id) return;
  const [f] = await db.select().from(formularios).where(and(eq(formularios.id, c.id), eq(formularios.empresaId, empresaId)));
  const config = f ? configDe(f.config) : null;
  if (!f || !config) return;
  const marcaNombre = config.marca.nombre?.trim() ?? "";
  const siguiente = {
    ...config,
    marca: marcaNombre === "" || marcaNombre === antes ? { ...config.marca, nombre: ahora } : config.marca,
    consentimiento: config.consentimiento.texto === textoAutorizacionProyecto(antes) ? { ...config.consentimiento, texto: textoAutorizacionProyecto(ahora) } : config.consentimiento,
  };
  if (siguiente.marca === config.marca && siguiente.consentimiento === config.consentimiento) return;
  await db.update(formularios).set({ config: siguiente, actualizadoEn: new Date() }).where(and(eq(formularios.id, f.id), eq(formularios.empresaId, empresaId)));
}

/**
 * Crea, una sola vez, el formulario de las páginas de proyecto (plantilla «apartamento») y lo deja PUBLICADO: la empresa
 * no arma formularios, los obtiene al subir su catálogo. Puede editarlo después en Formularios.
 *
 * Los que una versión anterior dejó en borrador con la autorización a medias (con corchetes) se terminan aquí: se
 * publican con el texto nuevo. Uno que la empresa ya editó o pausó no se toca.
 */
export async function asegurarFormularioProyecto(empresaId: string, usuarioId: string | null, nombreEmpresa: string): Promise<string> {
  const db = await bd();
  const [c] = await db.select({ id: configuracion.formularioProyectoId }).from(configuracion).where(eq(configuracion.empresaId, empresaId));
  if (c?.id) {
    const [f] = await db.select().from(formularios).where(and(eq(formularios.id, c.id), eq(formularios.empresaId, empresaId)));
    const config = f ? configDe(f.config) : null;
    if (f && config && f.estado === "borrador" && config.consentimiento.version === "borrador-1") {
      const texto = textoAutorizacionProyecto(nombreEmpresa);
      await db
        .update(formularios)
        .set({ estado: "activo", config: { ...config, consentimiento: { ...config.consentimiento, texto, version: VERSION_AUTORIZACION_PROYECTO } }, actualizadoEn: new Date() })
        .where(eq(formularios.id, f.id));
    }
    return c.id;
  }
  const p = plantillaFormulario("apartamento", nombreEmpresa);
  const [f] = await db
    .insert(formularios)
    .values({ empresaId, nombre: p.nombre, slug: await slugUnico(p.nombre), estado: "activo", config: p.config, propietarioId: usuarioId, creadoPorId: usuarioId })
    .returning({ id: formularios.id });
  await db
    .insert(configuracion)
    .values({ empresaId, nombreEmpresa, formularioProyectoId: f!.id })
    .onConflictDoUpdate({ target: configuracion.empresaId, set: { formularioProyectoId: f!.id } });
  return f!.id;
}
