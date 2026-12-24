"use server";

import { revalidatePath } from "next/cache";
import { requerirPermiso } from "@/auth/sesion";
import type { EstadoAccion } from "../servidor/acciones";
import { obtenerConfiguracion } from "../servidor/consultas";
import { textoDeError } from "../servidor/errores";
import { borrarProyecto, borrarTodosLosProyectos } from "./borrar";
import { agregarFoto, borrarFoto, fotosDe, guardarColores, guardarFuente, guardarLogo, hacerPortada, type ColoresMarca, type FotoDelPanel } from "./fotos";
import { ErrorMarcaWeb, marcaDelSitio, permitirConsulta } from "./marca-web";
import { asegurarSlugCatalogo, guardarCatalogo, type ResumenGuardado } from "./guardar";
import { ErrorImagen } from "./imagenes";
import { COLUMNAS, ErrorArchivo, leerArchivo, proyectosDelArchivo, type ClaveColumna, type Mapeo, type Tabla } from "./importar";
import { publicarFormularioGeneral } from "../quiz/panel";
import { asegurarFormularioProyecto, COLORES_POR_DEFECTO } from "./publico";

/** Lo que ve la empresa antes de cargar: cómo se leyó cada columna, qué proyectos salen y qué filas tienen problemas. */
export interface ResultadoAnalisis extends EstadoAccion {
  columnas?: string[];
  mapeo?: Mapeo;
  proyectos?: { fila: number; nombre: string; ciudad: string | null; localidad: string | null; precioDesde: number | null; tipoVivienda: string | null; fueraDelMatch: string | null; avisos: string[] }[];
  erroresFila?: { fila: number; mensaje: string }[];
}

export interface ResultadoImportacion extends EstadoAccion {
  resumen?: ResumenGuardado & { fueraDelMatch: number; filasConError: number };
}

async function tablaDe(formData: FormData): Promise<Tabla> {
  const archivo = formData.get("archivo");
  if (!(archivo instanceof File)) throw new ErrorArchivo("Elige un archivo.");
  return leerArchivo(archivo.name, new Uint8Array(await archivo.arrayBuffer()));
}

/** El mapeo que eligió la persona, validado contra las columnas reales del archivo. Lo que no cuadra queda automático. */
function mapeoDe(formData: FormData, tabla: Tabla): Mapeo | undefined {
  const crudo = formData.get("mapeo");
  if (typeof crudo !== "string" || !crudo) return undefined;
  let datos: unknown;
  try {
    datos = JSON.parse(crudo);
  } catch {
    return undefined;
  }
  if (!datos || typeof datos !== "object") return undefined;
  const mapeo = {} as Mapeo;
  for (const c of COLUMNAS) {
    const v = (datos as Record<string, unknown>)[c.clave];
    mapeo[c.clave as ClaveColumna] = Number.isInteger(v) && (v as number) >= 0 && (v as number) < tabla.columnas.length ? (v as number) : null;
  }
  return mapeo;
}

export async function analizarArchivo(formData: FormData): Promise<ResultadoAnalisis> {
  try {
    await requerirPermiso("formularios");
    const tabla = await tablaDe(formData);
    const r = proyectosDelArchivo(tabla, mapeoDe(formData, tabla));
    return {
      ok: true,
      columnas: tabla.columnas,
      mapeo: r.mapeo,
      proyectos: r.proyectos.map(({ fila, proyecto: p, fueraDelMatch, avisos }) => ({
        fila,
        nombre: p.nombre,
        ciudad: p.ciudad,
        localidad: p.localidad,
        precioDesde: p.precioDesde,
        tipoVivienda: p.tipoVivienda,
        fueraDelMatch,
        avisos,
      })),
      erroresFila: r.errores,
    };
  } catch (e) {
    return { ok: false, mensaje: e instanceof ErrorArchivo ? e.message : textoDeError(e) };
  }
}

/** Vuelve a leer el archivo aquí (lo del navegador no se cree) y guarda el catálogo de la empresa de la sesión. */
export async function importarCatalogo(formData: FormData): Promise<ResultadoImportacion> {
  try {
    const usuario = await requerirPermiso("formularios");
    const tabla = await tablaDe(formData);
    const r = proyectosDelArchivo(tabla, mapeoDe(formData, tabla));
    if (r.proyectos.length === 0) return { ok: false, mensaje: r.errores[0]?.mensaje ?? "El archivo no tiene proyectos para cargar." };
    const guardado = await guardarCatalogo(usuario.empresaId, usuario.id, r.proyectos);
    const config = await obtenerConfiguracion();
    await asegurarSlugCatalogo(usuario.empresaId, config.nombreEmpresa);
    await asegurarFormularioProyecto(usuario.empresaId, usuario.id, config.nombreEmpresa);
    await publicarFormularioGeneral(usuario.empresaId);
    revalidatePath("/formularios");
    revalidatePath("/formularios/proyectos");
    const fueraDelMatch = r.proyectos.filter((p) => p.fueraDelMatch).length;
    return {
      ok: true,
      mensaje: `Listo: ${guardado.creados} nuevos, ${guardado.actualizados} actualizados${guardado.desactivados ? ` y ${guardado.desactivados} desactivados porque ya no venían en el archivo` : ""}.`,
      resumen: { ...guardado, fueraDelMatch, filasConError: new Set(r.errores.map((e) => e.fila)).size },
    };
  } catch (e) {
    return { ok: false, mensaje: e instanceof ErrorArchivo ? e.message : textoDeError(e) };
  }
}

/**
 * Crea la dirección de la empresa (su «slug») sin necesidad de subir proyectos: el formulario nativo la necesita para saber
 * a qué CRM mandar cada lead. Solo la pide quien tiene permiso sobre los formularios, con un clic.
 */
export async function activarCaptacion(): Promise<EstadoAccion> {
  try {
    const usuario = await requerirPermiso("formularios");
    const config = await obtenerConfiguracion();
    await asegurarSlugCatalogo(usuario.empresaId, config.nombreEmpresa);
    revalidatePath("/formularios");
    return { ok: true };
  } catch (e) {
    return { ok: false, mensaje: textoDeError(e) };
  }
}

/** Borra un proyecto (y sus fotos) de la empresa de la sesión. */
export async function eliminarProyecto(proyectoId: string): Promise<EstadoAccion> {
  try {
    const usuario = await requerirPermiso("formularios");
    const ok = await borrarProyecto(usuario.empresaId, String(proyectoId));
    revalidatePath("/formularios");
    revalidatePath("/formularios/proyectos");
    return ok ? { ok: true, mensaje: "Proyecto borrado." } : { ok: false, mensaje: "Ese proyecto ya no existe." };
  } catch (e) {
    return { ok: false, mensaje: textoDeError(e) };
  }
}

/** Borra todos los proyectos (y sus fotos) de la empresa de la sesión, para volver a empezar. */
export async function eliminarTodosLosProyectos(): Promise<EstadoAccion> {
  try {
    const usuario = await requerirPermiso("formularios");
    const n = await borrarTodosLosProyectos(usuario.empresaId);
    revalidatePath("/formularios");
    revalidatePath("/formularios/proyectos");
    return { ok: true, mensaje: n ? `${n} ${n === 1 ? "proyecto borrado" : "proyectos borrados"}.` : "No había proyectos que borrar." };
  } catch (e) {
    return { ok: false, mensaje: textoDeError(e) };
  }
}

// ---------------------------------------------------------------------------
// Fotos de los proyectos
// ---------------------------------------------------------------------------

const mensajeDe = (e: unknown) => (e instanceof ErrorImagen || e instanceof ErrorArchivo ? e.message : textoDeError(e));

export async function verFotos(proyectoId: string): Promise<EstadoAccion & { fotos?: FotoDelPanel[] }> {
  try {
    const usuario = await requerirPermiso("formularios");
    return { ok: true, fotos: await fotosDe(usuario.empresaId, proyectoId) };
  } catch (e) {
    return { ok: false, mensaje: mensajeDe(e) };
  }
}

/** Una foto por llamada: así cada una cabe en el tope de tamaño y una mala no tumba a las demás. */
export async function subirFoto(proyectoId: string, formData: FormData): Promise<EstadoAccion & { foto?: FotoDelPanel }> {
  try {
    const usuario = await requerirPermiso("formularios");
    const archivo = formData.get("foto");
    if (!(archivo instanceof File)) return { ok: false, mensaje: "Elige una imagen." };
    const foto = await agregarFoto(usuario.empresaId, proyectoId, new Uint8Array(await archivo.arrayBuffer()));
    revalidatePath("/formularios/proyectos");
    return { ok: true, foto };
  } catch (e) {
    return { ok: false, mensaje: mensajeDe(e) };
  }
}

export async function quitarFoto(fotoId: string): Promise<EstadoAccion> {
  try {
    const usuario = await requerirPermiso("formularios");
    const ok = await borrarFoto(usuario.empresaId, fotoId);
    revalidatePath("/formularios/proyectos");
    return ok ? { ok: true, mensaje: "Foto eliminada." } : { ok: false, mensaje: "Esa foto ya no existe." };
  } catch (e) {
    return { ok: false, mensaje: mensajeDe(e) };
  }
}

export async function ponerDePortada(fotoId: string): Promise<EstadoAccion> {
  try {
    const usuario = await requerirPermiso("formularios");
    await hacerPortada(usuario.empresaId, fotoId);
    return { ok: true, mensaje: "Ahora es la portada." };
  } catch (e) {
    return { ok: false, mensaje: mensajeDe(e) };
  }
}

// ---------------------------------------------------------------------------
// Marca de la empresa
// ---------------------------------------------------------------------------

export interface ResultadoMarcaWeb extends EstadoAccion {
  sitio?: string;
  colores?: ColoresMarca;
  paleta?: string[];
  /** La tipografía del sitio, si es una de la lista permitida. */
  fuente?: string | null;
  logo?: { base64: string; tipo: string } | null;
  avisos?: string[];
}

/** Sugiere colores y logo a partir del sitio web de la empresa. No guarda nada: la persona lo revisa y lo guarda ella. */
export async function traerMarcaDelSitio(sitio: string): Promise<ResultadoMarcaWeb> {
  try {
    const usuario = await requerirPermiso("formularios");
    if (!permitirConsulta(usuario.empresaId)) return { ok: false, mensaje: "Hizo muchas consultas seguidas. Inténtalo de nuevo en una hora." };
    const r = await marcaDelSitio(String(sitio ?? ""), COLORES_POR_DEFECTO);
    return { ok: true, mensaje: "Revisa lo que encontramos y guarda si te gusta.", ...r };
  } catch (e) {
    return { ok: false, mensaje: e instanceof ErrorMarcaWeb ? e.message : textoDeError(e) };
  }
}

/** Guarda los 3 colores y, si viene, el logo. Deja listo el slug del catálogo público. */
export async function guardarMarca(formData: FormData): Promise<EstadoAccion> {
  try {
    const usuario = await requerirPermiso("formularios");
    await guardarColores(usuario.empresaId, {
      primario: String(formData.get("primario") ?? ""),
      secundario: String(formData.get("secundario") ?? ""),
      acento: String(formData.get("acento") ?? ""),
    });
    await guardarFuente(usuario.empresaId, formData.get("fuente"));
    const logo = formData.get("logo");
    if (logo instanceof File && logo.size > 0) await guardarLogo(usuario.empresaId, new Uint8Array(await logo.arrayBuffer()));
    const config = await obtenerConfiguracion();
    await asegurarSlugCatalogo(usuario.empresaId, config.nombreEmpresa);
    revalidatePath("/formularios");
    revalidatePath("/formularios/marca");
    return { ok: true, mensaje: "Marca guardada." };
  } catch (e) {
    return { ok: false, mensaje: mensajeDe(e) };
  }
}
