"use server";

import { revalidatePath } from "next/cache";
import { sql } from "drizzle-orm";
import { requerirPermiso, requerirUsuario } from "@/auth/sesion";
import { bd } from "@/db/cliente";
import { empresaActual } from "@/db/empresa";
import { campoDe, obtenerObjeto } from "../objetos";
import type { DefObjeto } from "../tipos";
import { camposFormulario, convertirValor, validarCampos, validarFormulario } from "../validacion";
import { type Conocidos, conocidosVacios, recordar, repetidoDe } from "./duplicados";
import { canalPorNombre } from "../canales/datos";
import { proveedorDe } from "../conexiones/proveedores";
import { completarFila, fechaDeLista, LIMITES_IMPORTACION, telefonoDeExcelDanado } from "../importacion";
import { textoDeError } from "./errores";
import { sinAcentos } from "./texto";
import * as repo from "./repositorio";

export interface EstadoAccion {
  ok: boolean;
  mensaje?: string;
  errores?: Record<string, string>;
  id?: string;
}

function defObjeto(objeto: string): DefObjeto {
  const def = obtenerObjeto(objeto);
  if (!def || objeto === "usuarios") throw new Error("Objeto no válido.");
  return def;
}

/** «Teléfono: Escribe un teléfono válido.»: en una importación, cada fila dice qué campo falló. */
function erroresConEtiqueta(def: DefObjeto, errores: Record<string, string>): string {
  return Object.entries(errores)
    .map(([c, m]) => `${campoDe(def, c)?.etiqueta ?? c}: ${m}`)
    .join("; ");
}

function mensajeError(e: unknown): EstadoAccion {
  if (e instanceof repo.ErrorValidacion) return { ok: false, mensaje: e.message, errores: e.errores };
  return { ok: false, mensaje: textoDeError(e) };
}

export async function guardarRegistro(objeto: string, id: string | null, formData: FormData): Promise<EstadoAccion> {
  const usuario = await requerirUsuario();
  const def = defObjeto(objeto);
  const resultado = validarFormulario(def, formData, !id);
  if (!resultado.ok) return { ok: false, mensaje: "Revisa los campos marcados.", errores: resultado.errores };
  try {
    const registroId = id ?? (await repo.crear(objeto, resultado.datos, usuario.id));
    if (id) await repo.actualizar(objeto, id, resultado.datos, usuario.id);
    revalidatePath("/", "layout");
    return { ok: true, id: registroId, mensaje: `${def.etiqueta} ${id ? "actualizado" : "creado"}.` };
  } catch (e) {
    return mensajeError(e);
  }
}

export async function eliminarRegistros(objeto: string, ids: string[]): Promise<EstadoAccion> {
  await requerirPermiso("eliminar");
  const def = defObjeto(objeto);
  try {
    const n = await repo.eliminar(objeto, ids);
    revalidatePath("/", "layout");
    return { ok: true, mensaje: n === 1 ? `${def.etiqueta} eliminado.` : `${n} ${def.etiquetaPlural.toLowerCase()}: se eliminaron.` };
  } catch (e) {
    const texto = e instanceof Error && /foreign key|violates/i.test(e.message)
      ? "No se puede eliminar: otros registros dependen de este."
      : undefined;
    return texto ? { ok: false, mensaje: texto } : mensajeError(e);
  }
}

export async function cambiarPropietario(objeto: string, ids: string[], propietarioId: string): Promise<EstadoAccion> {
  const usuario = await requerirPermiso("repartir");
  defObjeto(objeto);
  if (!propietarioId) return { ok: false, mensaje: "Elige a una persona." };
  try {
    for (const id of ids) await repo.actualizar(objeto, id, { propietarioId }, usuario.id);
    revalidatePath("/", "layout");
    const n = ids.length;
    return { ok: true, mensaje: objeto === "candidatos" ? (n === 1 ? "El lead cambió de asesor." : `${n} leads cambiaron de asesor.`) : `Propietario cambiado en ${n} registro${n === 1 ? "" : "s"}.` };
  } catch (e) {
    return mensajeError(e);
  }
}

/** Cambia un solo campo: lo usan la ruta de etapas, el Kanban y la edición rápida. */
export async function actualizarCampo(objeto: string, id: string, campo: string, valor: string): Promise<EstadoAccion> {
  const usuario = await requerirUsuario();
  const def = defObjeto(objeto);
  const c = campoDe(def, campo);
  if (!c || c.soloLectura) return { ok: false, mensaje: "Ese campo no se puede modificar." };
  const r = convertirValor(c, () => valor, () => valor.split(","));
  if ("error" in r) return { ok: false, mensaje: `${c.etiqueta}: ${r.error}` };
  try {
    await repo.actualizar(objeto, id, r.valor, usuario.id);
    revalidatePath("/", "layout");
    return { ok: true, mensaje: `${c.etiqueta} actualizado.` };
  } catch (e) {
    return mensajeError(e);
  }
}

export async function buscarOpciones(objeto: string, q: string): Promise<repo.OpcionBusqueda[]> {
  await requerirUsuario();
  if (!obtenerObjeto(objeto)) return [];
  return repo.buscarParaCampo(objeto, q.slice(0, 100));
}

export interface ResultadoImportacion extends EstadoAccion {
  creados: number;
  /** De los fallidos, cuántos se omitieron porque ya estaban. */
  repetidos: number;
  fallidos: { fila: number; mensaje: string }[];
}

/** Tablas donde importar el mismo teléfono o correo dos veces crea una persona repetida. */
const TABLAS_CON_REPETIDOS = { candidatos: "crm.candidatos", contactos: "crm.contactos" } as const;

/** Lo que ya hay en la empresa (teléfonos y correos), para no importarlo otra vez. null si el objeto no se revisa. */
async function cargarConocidos(objeto: string): Promise<Conocidos | null> {
  if (!(objeto in TABLAS_CON_REPETIDOS)) return null;
  const tabla = sql.raw(TABLAS_CON_REPETIDOS[objeto as keyof typeof TABLAS_CON_REPETIDOS]);
  const db = await bd();
  const empresaId = await empresaActual();
  const r = await db.execute<{ nombre: string | null; apellidos: string | null; telefono: string | null; email: string | null }>(
    sql`select nombre, apellidos, telefono, email from ${tabla} where empresa_id = ${empresaId} and (telefono is not null or email is not null)`,
  );
  const conocidos = conocidosVacios();
  for (const f of r.rows) recordar(conocidos, { nombre: [f.nombre, f.apellidos].filter(Boolean).join(" ") || "sin nombre", telefono: f.telefono, email: f.email });
  return conocidos;
}

/**
 * Importa un lote de filas ya asociadas a campos del objeto: [{ campo: valor }]. Las que ya existen (mismo teléfono o
 * correo) se omiten. `desde` es cuántas filas del archivo van antes de este lote, para decir el número de fila correcto.
 * `deAntes`: son contactos viejos de otro CRM (`de`), no leads que acaban de llegar: entran como «Contactado», con la fecha que
 * traía la lista en `llego`, y no cuentan para el tiempo de respuesta (src/crm/conexiones/sincronizar.ts hace lo mismo).
 */
export async function importarRegistros(objeto: string, filas: Record<string, string>[], desde = 0, deAntes?: { de: string }): Promise<ResultadoImportacion> {
  const usuario = await requerirPermiso("importar");
  const def = defObjeto(objeto);
  if (!def.acciones.importar) return { ok: false, creados: 0, repetidos: 0, fallidos: [], mensaje: "Este tipo de registro no se puede importar." };
  if (filas.length > LIMITES_IMPORTACION.porLote) return { ok: false, creados: 0, repetidos: 0, fallidos: [], mensaje: "Son demasiadas filas a la vez." };
  const campos = camposFormulario(def).filter((c) => c.tipo !== "polimorfico");
  const fallidos: ResultadoImportacion["fallidos"] = [];
  let creados = 0;
  let repetidos = 0;
  // En un CSV las búsquedas llegan por nombre ("Acme S.A.") y las listas por etiqueta ("Cliente").
  const esId = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const cacheBusqueda = new Map<string, string>();
  const conocidos = await cargarConocidos(objeto);
  for (const [i, original] of filas.entries()) {
    const numero = desde + i + 2;
    const fila = completarFila(campos, original);
    const errores: Record<string, string> = {};
    for (const c of campos) {
      const v = fila[c.nombre]?.trim();
      if (!v) continue;
      if (c.tipo === "telefono" && telefonoDeExcelDanado(v)) errores[c.nombre] = "Excel recortó este número. Pon la columna como texto y vuelve a guardar el CSV.";
      if (c.tipo === "lista") {
        const op = c.opciones?.find((o) => sinAcentos(o.valor) === sinAcentos(v) || sinAcentos(o.etiqueta) === sinAcentos(v));
        if (op) fila[c.nombre] = op.valor;
        else errores[c.nombre] = `«${v.slice(0, 40)}» no está entre las opciones.`;
      }
      if (c.tipo === "busqueda" && c.objetoDestino && !esId.test(v)) {
        const clave = `${c.objetoDestino}:${sinAcentos(v)}`;
        if (!cacheBusqueda.has(clave)) {
          // Solo el nombre exacto: con uno parecido la fila quedaría a nombre de otra persona o empresa.
          const opciones = await repo.buscarParaCampo(c.objetoDestino, v, 20);
          const exacta = opciones.find((o) => sinAcentos(o.nombre) === sinAcentos(v))?.id;
          // Un canal que no existe todavía se crea: la lista ya dice por dónde llegó la persona y no se puede perder.
          cacheBusqueda.set(clave, exacta ?? (c.objetoDestino === "canales" ? await canalPorNombre(usuario.empresaId, v) : null) ?? "");
        }
        const id = cacheBusqueda.get(clave);
        if (id) fila[c.nombre] = id;
        else errores[c.nombre] = `No encontramos «${v.slice(0, 40)}».`;
      }
    }
    const r = validarCampos(
      campos,
      (n) => fila[n] ?? "",
      (n) => (fila[n] ?? "").split(/[;,]/).map((v) => v.trim()),
    );
    if (!r.ok || Object.keys(errores).length) {
      fallidos.push({ fila: numero, mensaje: erroresConEtiqueta(def, { ...(r.ok ? {} : r.errores), ...errores }) });
      continue;
    }
    const yaExiste = conocidos ? repetidoDe(conocidos, { telefono: fila.telefono, email: fila.email }) : null;
    if (yaExiste) {
      repetidos++;
      fallidos.push({ fila: numero, mensaje: `Omitida: ${yaExiste}` });
      continue;
    }
    try {
      const viejo = deAntes && objeto === "candidatos" ? { migradoDe: proveedorDe(deAntes.de)?.id ?? "archivo", creadoEn: fechaDeLista(original.llego ?? "") ?? new Date(), ...(original.estado?.trim() ? {} : { estado: "contactado" }) } : {};
      await repo.crear(objeto, { ...r.datos, ...viejo }, usuario.id);
      creados++;
      if (conocidos) recordar(conocidos, { nombre: [fila.nombre, fila.apellidos].filter(Boolean).join(" ") || "esta misma importación", telefono: fila.telefono, email: fila.email });
    } catch (e) {
      fallidos.push({ fila: numero, mensaje: e instanceof repo.ErrorValidacion ? erroresConEtiqueta(def, e.errores) : textoDeError(e) });
    }
  }
  revalidatePath("/", "layout");
  return { ok: creados > 0 || fallidos.length === repetidos, creados, repetidos, fallidos };
}
