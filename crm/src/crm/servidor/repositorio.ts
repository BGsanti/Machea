import {
  and,
  asc,
  count,
  desc,
  eq,
  getTableColumns,
  inArray,
  isNotNull,
  isNull,
  like,
  ne,
  notInArray,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
import type { PgColumn, PgTable } from "drizzle-orm/pg-core";
import { esObjetoDeGestion, esObjetoPersonal as esObjetoPersonalDe } from "@/auth/permisos";
import { bd, type BaseDatos } from "@/db/cliente";
import { deLoSuyo, empresaActual, exigirPermiso, soloDe } from "@/db/empresa";
import { candidatos, contadores, eventos, oportunidades, productosOportunidad, tareas, usuarios, vistosRecientemente } from "@/db/esquema";
import { fechaLocal, inicioMes, ZONA_HORARIA } from "../fechas";
import { nombreVisible, type FilaConNombres, type NombresBusqueda } from "../formato";
import { enviarEventoDeLead, leadDelContacto } from "../meta/eventos";
import { obtenerObjeto } from "../objetos";
import { NINGUNO } from "../seguimiento";
import { tablas } from "../tablas";
import type { Condicion, DefObjeto, FilaRegistro } from "../tipos";
import { ejecutarFlujos } from "./flujos";
import { exigirCupoDeLeads } from "./prueba";
import { aplicarReglas } from "./reglas";
import { ACENTOS_A, ACENTOS_DE, digitosDeTelefono, limpiarBusqueda, patronContiene } from "./texto";

/** Lo más grande que cabe en una columna integer de PostgreSQL. */
const ENTERO_MAXIMO = 2_147_483_647;

export class ErrorValidacion extends Error {
  constructor(public errores: Record<string, string>) {
    super("Revisa los campos marcados.");
  }
}

function def(objeto: string): DefObjeto {
  const d = obtenerObjeto(objeto);
  if (!d) throw new Error(`Objeto desconocido: ${objeto}`);
  return d;
}

function tabla(objeto: string): PgTable {
  const t = tablas[objeto];
  if (!t) throw new Error(`Objeto sin tabla: ${objeto}`);
  return t;
}

function columnas(objeto: string): Record<string, PgColumn> {
  return getTableColumns(tabla(objeto)) as Record<string, PgColumn>;
}

function columna(objeto: string, campo: string): PgColumn {
  const c = columnas(objeto)[campo];
  if (!c) throw new Error(`Campo desconocido: ${objeto}.${campo}`);
  return c;
}

// ---------------------------------------------------------------------------
// Empresa. Todo lo que pasa por este archivo se limita a la empresa actual (ver db/empresa.ts).
// ---------------------------------------------------------------------------

async function deLaEmpresa(objeto: string): Promise<SQL> {
  return eq(columna(objeto, "empresaId"), await empresaActual());
}

/** La empresa y, para un asesor, solo lo suyo: el filtro de TODA lectura y escritura de registros desde una persona. */
async function visibleParaMi(objeto: string): Promise<SQL> {
  // Lo de gestión (flujos, conexiones, campañas…) no es para un asesor, ni escribiendo la dirección a mano.
  if (esObjetoDeGestion(objeto) && (await soloDe())) return sql`false`;
  const suyo = await deLoSuyo(objeto, tabla(objeto));
  return suyo ? (and(await deLaEmpresa(objeto), suyo) as SQL) : await deLaEmpresa(objeto);
}

/** El registro existe y es de la empresa actual. */
async function existeEnEmpresa(db: BaseDatos, objeto: string, id: string): Promise<boolean> {
  if (!tablas[objeto]) return false;
  const [fila] = await db
    .select({ id: columna(objeto, "id") })
    .from(tabla(objeto))
    .where(and(eq(columna(objeto, "id"), id), await deLaEmpresa(objeto)))
    .limit(1);
  return Boolean(fila);
}

/**
 * Los ids que llegan del navegador (búsquedas, polimórficos y propietario) tienen que ser de la misma
 * empresa: si no, una empresa podría colgar sus registros de los de otra o asignárselos a sus usuarios.
 */
async function validarReferencias(db: BaseDatos, objeto: string, valores: Record<string, unknown>): Promise<void> {
  const errores: Record<string, string> = {};
  const revisar = async (campo: string, destino: string, id: unknown) => {
    if (typeof id !== "string" || !id) return;
    if (!(await existeEnEmpresa(db, destino, id))) errores[campo] = "El registro elegido no existe.";
  };
  for (const c of def(objeto).campos) {
    if (c.tipo === "busqueda" && c.objetoDestino && c.nombre in valores) await revisar(c.nombre, c.objetoDestino, valores[c.nombre]);
    if (c.tipo === "polimorfico" && `${c.nombre}Id` in valores) {
      const destino = valores[`${c.nombre}Objeto`];
      const id = valores[`${c.nombre}Id`];
      if (typeof id === "string" && id && (typeof destino !== "string" || !c.objetosPermitidos?.includes(destino))) {
        errores[c.nombre] = "Tipo de registro no válido.";
      } else if (typeof destino === "string") await revisar(c.nombre, destino, id);
    }
  }
  if ("propietarioId" in valores && !errores.propietarioId) await revisar("propietarioId", "usuarios", valores.propietarioId);
  if (Object.keys(errores).length) throw new ErrorValidacion(errores);
}

/** Siguiente número de factura o caso de la empresa (FAC-1, FAC-2…), sin huecos compartidos. */
async function siguienteNumero(db: BaseDatos, objeto: string, empresaId: string): Promise<number> {
  const [r] = await db
    .insert(contadores)
    .values({ empresaId, objeto, valor: 1 })
    .onConflictDoUpdate({ target: [contadores.empresaId, contadores.objeto], set: { valor: sql`${contadores.valor} + 1` } })
    .returning({ valor: contadores.valor });
  return r!.valor;
}

// ---------------------------------------------------------------------------
// Condiciones
// ---------------------------------------------------------------------------

/** El valor (columna o expresión) contiene el texto, sin distinguir mayúsculas ni acentos: «gomez» encuentra «Gómez». */
function contieneSinAcentos(valor: SQL | PgColumn, texto: string): SQL {
  return sql`lower(translate(${valor}::text, ${ACENTOS_DE}, ${ACENTOS_A})) like ${patronContiene(texto)}`;
}

const SOLO_FECHA = /^\d{4}-\d{2}-\d{2}$/;
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** Si PostgreSQL puede comparar este texto con la columna. Un «abc» contra una fecha hace fallar toda la consulta. */
export function valorComparable(columnType: string, v: string): boolean {
  if (/Timestamp|Date/.test(columnType)) {
    const fecha = new Date(v);
    if (!/^\d{4}-\d{2}-\d{2}/.test(v) || Number.isNaN(fecha.getTime())) return false;
    // «2026-02-31» lo corrige JavaScript, pero PostgreSQL lo rechaza.
    return !SOLO_FECHA.test(v) || fecha.toISOString().slice(0, 10) === v;
  }
  if (/Integer|SmallInt|Serial/.test(columnType)) return /^-?\d+$/.test(v) && Math.abs(Number(v)) <= ENTERO_MAXIMO;
  if (/Numeric|Real|Double|BigInt/.test(columnType)) return /^-?\d{1,15}(\.\d+)?$/.test(v);
  if (/UUID/i.test(columnType)) return UUID.test(v);
  return true;
}

/**
 * Los filtros de un lead que no son una columna: qué sigue con él y cuándo llegó. «Lo que sigue» son sus tareas abiertas y sus
 * citas que no han terminado; son las mismas reglas de `pasoEnPalabras` (seguimiento.ts).
 */
function condicionDeSeguimiento(campo: string, valor: string): SQL {
  const l = candidatos;
  const hoy = sql`${fechaLocal()}::date`;
  const tarea = (cuando: SQL) => sql`exists (select 1 from crm.tareas t where t.empresa_id = ${l.empresaId} and t.quien_id = ${l.id} and t.estado <> 'completada' and ${cuando})`;
  const cita = (cuando: SQL) => sql`exists (select 1 from crm.eventos e where e.empresa_id = ${l.empresaId} and e.quien_id = ${l.id} and e.fin >= now() and ${cuando})`;
  const cualquiera = sql`true`;
  if (campo === "siguiente") {
    switch (valor) {
      case "hoy":
        return sql`(${tarea(sql`t.fecha_vencimiento <= ${hoy}`)} or ${cita(sql`(e.inicio at time zone ${ZONA_HORARIA})::date <= ${hoy}`)})`;
      case "atrasado":
        return tarea(sql`t.fecha_vencimiento < ${hoy}`);
      case "cita":
        return cita(cualquiera);
      case "despues":
        return sql`((${tarea(cualquiera)} or ${cita(cualquiera)}) and not ${tarea(sql`t.fecha_vencimiento <= ${hoy}`)} and not ${cita(sql`(e.inicio at time zone ${ZONA_HORARIA})::date <= ${hoy}`)})`;
      case "nada":
        return sql`(${l.estado} <> 'no_calificado' and not ${l.noContactar} and not ${tarea(cualquiera)} and not ${cita(cualquiera)})`;
    }
  }
  if (campo === "llego") {
    const dia = comoFecha(l.creadoEn);
    if (valor === "hoy") return sql`${dia} = ${hoy}`;
    if (valor === "7") return sql`${dia} > ${hoy} - 7`;
    if (valor === "30") return sql`${dia} > ${hoy} - 30`;
    if (valor === "antes") return sql`${dia} <= ${hoy} - 30`;
  }
  // Un valor que no existe no coincide con nada, igual que en los demás filtros.
  return sql`false`;
}

function sqlCondicion(objeto: string, c: Condicion): SQL | undefined {
  if (def(objeto).filtrosPropios?.some((f) => f.nombre === c.campo)) {
    const elegidos = [c.valor ?? []].flat();
    return elegidos.length ? or(...elegidos.map((v) => condicionDeSeguimiento(c.campo, v))) : undefined;
  }
  const cols = columnas(objeto);
  const col = Object.hasOwn(cols, c.campo) ? cols[c.campo] : undefined;
  if (!col) return undefined;
  const todos = Array.isArray(c.valor) ? c.valor : c.valor !== undefined ? [c.valor] : [];
  // «Sin asesor» se puede elegir junto con otros: es la columna vacía, no un valor que buscar.
  const sinValor = c.operador === "en" && todos.includes(NINGUNO);
  const valores = sinValor ? todos.filter((v) => v !== NINGUNO) : todos;
  const unico = valores[0];
  const esBooleano = col.dataType === "boolean";
  const convertir = (v: string): unknown => (esBooleano ? v === "true" : v);

  if (["igual", "distinto", "mayor", "menor", "en", "no_en"].includes(c.operador)) {
    // Un valor que no se puede comparar no coincide con nada: la lista sale vacía («Sin resultados»), no con un error.
    if (valores.some((v) => !valorComparable(col.columnType, String(v)))) return sql`false`;
    // Fecha y hora contra un día («creado el 2026-12-24»): se compara el día en la zona del negocio.
    if (unico !== undefined && /Timestamp/.test(col.columnType) && SOLO_FECHA.test(unico)) {
      const dia = sql`${unico}::date`;
      if (c.operador === "igual") return sql`${comoFecha(col)} = ${dia}`;
      if (c.operador === "distinto") return sql`${comoFecha(col)} is distinct from ${dia}`;
      if (c.operador === "mayor") return sql`${comoFecha(col)} > ${dia}`;
      if (c.operador === "menor") return sql`${comoFecha(col)} < ${dia}`;
    }
  }
  if ((c.operador === "verdadero" || c.operador === "falso") && !esBooleano) return undefined;

  switch (c.operador) {
    case "igual":
      return unico === undefined ? undefined : eq(col, convertir(unico));
    case "distinto":
      return unico === undefined ? undefined : or(ne(col, convertir(unico)), isNull(col));
    case "en":
      if (sinValor) return valores.length ? or(inArray(col, valores.map(convertir)), isNull(col)) : isNull(col);
      return valores.length ? inArray(col, valores.map(convertir)) : undefined;
    case "no_en":
      return valores.length ? or(notInArray(col, valores.map(convertir)), isNull(col)) : undefined;
    case "vacio":
      return isNull(col);
    case "no_vacio":
      return isNotNull(col);
    case "verdadero":
      return eq(col, true);
    case "falso":
      return eq(col, false);
    case "contiene":
      return unico ? contieneSinAcentos(col, unico) : undefined;
    case "mayor":
      return unico === undefined ? undefined : sql`${col} > ${unico}`;
    case "menor":
      return unico === undefined ? undefined : sql`${col} < ${unico}`;
    case "antes_de_hoy":
      return sql`${comoFecha(col)} < ${fechaLocal()}::date`;
    case "hoy":
      return sql`${comoFecha(col)} = ${fechaLocal()}::date`;
    case "este_mes":
      return sql`date_trunc('month', ${comoFecha(col)}) = ${inicioMes()}::date`;
  }
}

/** Para nombres de varias partes (nombre + apellidos) busca también en el nombre completo. */
function nombreCompletoContiene(objeto: string, texto: string): SQL | undefined {
  const d = def(objeto);
  if (d.camposNombre.length < 2) return undefined;
  const cols = columnas(objeto);
  const partes = d.camposNombre.map((n) => cols[n]).filter((c): c is PgColumn => Boolean(c));
  return contieneSinAcentos(sql`concat_ws(' ', ${sql.join(partes, sql`, `)})`, texto);
}

/** Fecha de una columna en la zona del negocio (las marcas de tiempo se convierten). */
function comoFecha(col: PgColumn): SQL {
  return /Timestamp/.test(col.columnType) ? sql`(${col} at time zone ${ZONA_HORARIA})::date` : sql`${col}::date`;
}

export interface OpcionesListado {
  vista?: string;
  q?: string;
  orden?: string;
  direccion?: "asc" | "desc";
  pagina?: number;
  porPagina?: number;
  filtros?: Condicion[];
  usuarioId: string;
  /** Condiciones fijas adicionales, por ejemplo para listas relacionadas. */
  donde?: Condicion[];
}

export interface Listado {
  filas: FilaConNombres[];
  total: number;
  pagina: number;
  porPagina: number;
  orden: string | null;
  direccion: "asc" | "desc";
}

async function idsRecientes(db: BaseDatos, objeto: string, usuarioId: string, limite = 100): Promise<string[]> {
  const filas = await db
    .select({ id: vistosRecientemente.registroId })
    .from(vistosRecientemente)
    .where(and(eq(vistosRecientemente.usuarioId, usuarioId), eq(vistosRecientemente.objeto, objeto)))
    .orderBy(desc(vistosRecientemente.vistoEn))
    .limit(limite);
  return filas.map((f) => f.id);
}

async function condicionesListado(db: BaseDatos, objeto: string, o: OpcionesListado) {
  const d = def(objeto);
  const cols = columnas(objeto);
  const vista =
    o.vista === SIN_VISTA
      ? undefined
      : (d.vistas.find((v) => v.id === o.vista) ?? d.vistas.find((v) => v.id === d.vistaPorDefecto));
  const partes: (SQL | undefined)[] = [await visibleParaMi(objeto)];
  let recientes: string[] | null = null;

  for (const c of [...(vista?.condiciones ?? []), ...(o.filtros ?? []), ...(o.donde ?? [])]) partes.push(sqlCondicion(objeto, c));
  if (vista?.soloMios && cols.propietarioId) partes.push(eq(cols.propietarioId, o.usuarioId));
  if (vista?.recientes) {
    recientes = await idsRecientes(db, objeto, o.usuarioId);
    partes.push(recientes.length ? inArray(cols.id!, recientes) : sql`false`);
  }
  const q = limpiarBusqueda(o.q ?? "");
  if (q) {
    const buscables = d.busqueda.map((n) => cols[n]).filter((c): c is PgColumn => Boolean(c));
    const numero = Number(q);
    // Un teléfono de corrido también es un entero, pero no cabe en la columna: compararlo haría fallar toda la consulta.
    const porNumero = cols.numero && Number.isInteger(numero) && Math.abs(numero) <= ENTERO_MAXIMO ? [eq(cols.numero, numero)] : [];
    // Un teléfono se encuentra se escriba como se escriba («300 111 2233», «+57 300 111 2233»): se compara solo por dígitos.
    const digitos = digitosDeTelefono(q);
    const porTelefono = digitos && cols.telefono ? [sql`regexp_replace(${cols.telefono}::text, '[^0-9]', '', 'g') like ${`%${digitos}%`}`] : [];
    partes.push(
      or(...buscables.map((c) => contieneSinAcentos(c, q)), ...porNumero, ...porTelefono, nombreCompletoContiene(objeto, q)) ?? sql`false`,
    );
  }
  return { where: and(...partes.filter((p): p is SQL => Boolean(p))), vista, recientes };
}

/** Vista especial que no aplica condiciones: la usan las listas relacionadas. */
export const SIN_VISTA = "__sin_vista";

function ordenDefecto(objeto: string): { campo: string; direccion: "asc" | "desc" } {
  if (["eventos", "sesiones-mensajeria", "videollamadas"].includes(objeto)) return { campo: "inicio", direccion: "desc" };
  const d = def(objeto);
  const primero = d.camposNombre[0] ?? "creadoEn";
  const tipo = d.campos.find((c) => c.nombre === primero)?.tipo;
  if (tipo === "autonumero") return { campo: primero, direccion: "desc" };
  if (tipo === "busqueda") return { campo: "creadoEn", direccion: "desc" };
  return { campo: primero, direccion: "asc" };
}

export async function listar(objeto: string, o: OpcionesListado): Promise<Listado> {
  const db = await bd();
  const d = def(objeto);
  const t = tabla(objeto);
  const cols = columnas(objeto);
  const { where, vista, recientes } = await condicionesListado(db, objeto, o);

  const porPagina = Math.min(Math.max(o.porPagina ?? 50, 1), 200);
  const pagina = Math.max(o.pagina ?? 1, 1);
  const defecto = vista?.orden ?? ordenDefecto(objeto);
  const ordenCampo = o.orden && Object.hasOwn(cols, o.orden) ? o.orden : recientes ? null : defecto.campo;
  const direccion = o.orden && ordenCampo === o.orden ? (o.direccion ?? "asc") : (vista?.orden?.direccion ?? defecto.direccion);
  const dir = direccion === "desc" ? desc : asc;
  // Si se ordena por el nombre y este tiene varias partes (nombre y apellidos), se ordena por todas.
  const camposOrden =
    ordenCampo && ordenCampo === d.camposNombre[0] && d.camposNombre.length > 1 ? d.camposNombre : ordenCampo ? [ordenCampo] : [];
  const ordenSql = camposOrden.map((c) => cols[c]).filter((c): c is PgColumn => Boolean(c)).map((c) => dir(c));

  const consulta = db.select().from(t).where(where).$dynamic();
  const filas = (await consulta
    .orderBy(...ordenSql, desc(cols.id!))
    .limit(porPagina)
    .offset((pagina - 1) * porPagina)) as FilaRegistro[];
  const [{ total } = { total: 0 }] = await db.select({ total: count() }).from(t).where(where);

  if (recientes && !ordenCampo) filas.sort((a, b) => recientes.indexOf(a.id) - recientes.indexOf(b.id));
  return {
    filas: await resolverNombres(db, d, filas),
    total: Number(total),
    pagina,
    porPagina,
    orden: ordenCampo,
    direccion,
  };
}

// ---------------------------------------------------------------------------
// Nombres de los registros relacionados
// ---------------------------------------------------------------------------

async function nombresDe(db: BaseDatos, objeto: string, ids: string[], profundidad = 0): Promise<Map<string, string>> {
  const mapa = new Map<string, string>();
  const d = obtenerObjeto(objeto);
  const t = tablas[objeto];
  if (!d || !t || ids.length === 0) return mapa;
  const cols = columnas(objeto);
  const seleccion: Record<string, PgColumn> = { id: cols.id! };
  for (const n of d.camposNombre) if (cols[n]) seleccion[n] = cols[n];
  if (objeto === "casos" && cols.asunto) seleccion.asunto = cols.asunto;
  const filas = (await db
    .select(seleccion)
    .from(t)
    .where(and(inArray(cols.id!, ids), await deLaEmpresa(objeto)))) as FilaRegistro[];
  const conNombres = profundidad < 1 ? await resolverNombres(db, d, filas, profundidad + 1) : filas;
  for (const f of conNombres) mapa.set(f.id, nombreVisible(d, f));
  return mapa;
}

export async function nombresDeIds(objeto: string, ids: string[]): Promise<Map<string, string>> {
  return nombresDe(await bd(), objeto, ids);
}

export async function resolverNombres(
  db: BaseDatos,
  d: DefObjeto,
  filas: FilaRegistro[],
  profundidad = 0,
): Promise<FilaConNombres[]> {
  const pedidos = new Map<string, Set<string>>();
  const pedir = (objeto: string | undefined, id: unknown) => {
    if (!objeto || typeof id !== "string" || !id) return;
    if (!pedidos.has(objeto)) pedidos.set(objeto, new Set());
    pedidos.get(objeto)!.add(id);
  };
  const busquedas = d.campos.filter((c) => c.tipo === "busqueda" || c.tipo === "polimorfico");
  for (const fila of filas) {
    for (const c of busquedas) {
      if (c.tipo === "busqueda") pedir(c.objetoDestino, fila[c.nombre]);
      else pedir(fila[`${c.nombre}Objeto`] as string | undefined, fila[`${c.nombre}Id`]);
    }
  }
  const mapas = new Map<string, Map<string, string>>();
  for (const [objeto, ids] of pedidos) mapas.set(objeto, await nombresDe(db, objeto, [...ids], profundidad));

  return filas.map((fila) => {
    const nombres: NombresBusqueda = {};
    for (const c of busquedas) {
      if (c.tipo === "busqueda") {
        const id = fila[c.nombre];
        nombres[c.nombre] = typeof id === "string" ? (mapas.get(c.objetoDestino ?? "")?.get(id) ?? null) : null;
      } else {
        const objeto = fila[`${c.nombre}Objeto`];
        const id = fila[`${c.nombre}Id`];
        nombres[c.nombre] =
          typeof objeto === "string" && typeof id === "string" ? (mapas.get(objeto)?.get(id) ?? null) : null;
      }
    }
    return { ...fila, __nombres: nombres };
  });
}

// ---------------------------------------------------------------------------
// Lectura y escritura
// ---------------------------------------------------------------------------

export async function obtener(objeto: string, id: string): Promise<FilaConNombres | null> {
  const db = await bd();
  const cols = columnas(objeto);
  const [fila] = (await db
    .select()
    .from(tabla(objeto))
    .where(and(eq(cols.id!, id), await visibleParaMi(objeto)))
    .limit(1)) as FilaRegistro[];
  if (!fila) return null;
  const [conNombres] = await resolverNombres(db, def(objeto), [fila]);
  return conNombres ?? null;
}

/** Ajusta los números a las columnas enteras y descarta campos que la tabla no tiene. */
function prepararDatos(objeto: string, datos: Record<string, unknown>): Record<string, unknown> {
  const cols = columnas(objeto);
  const salida: Record<string, unknown> = {};
  for (const [clave, valor] of Object.entries(datos)) {
    const col = cols[clave];
    // La empresa nunca la decide quien envía los datos.
    if (!col || clave === "id" || clave === "empresaId") continue;
    if (typeof valor === "number" && (col.columnType === "PgInteger" || col.columnType === "PgSerial")) {
      // Un entero de PostgreSQL llega a ±2.147.483.647: más allá, el guardado fallaría con un error de la base.
      if (Math.abs(valor) > ENTERO_MAXIMO) throw new ErrorValidacion({ [clave]: "El número es demasiado grande." });
      salida[clave] = Math.round(valor);
    } else salida[clave] = valor;
  }
  return salida;
}

/** Escribir exige «escribir»; lo que es de toda la empresa (catálogo, listas, textos) exige además «catalogo». */
const ELEGIDO_A_MANO = "Lo eligió alguien del equipo.";

async function exigirEscritura(objeto: string): Promise<void> {
  await exigirPermiso("escribir");
  if (!esObjetoPersonalDe(objeto)) await exigirPermiso("catalogo");
}

export async function crear(objeto: string, datos: Record<string, unknown>, usuarioId: string): Promise<string> {
  await exigirEscritura(objeto);
  const db = await bd();
  const cols = columnas(objeto);
  const errores = aplicarReglas(objeto, datos, null);
  if (errores) throw new ErrorValidacion(errores);
  const valores = prepararDatos(objeto, datos);
  await validarReferencias(db, objeto, valores);
  const empresaId = await empresaActual();
  // Prueba gratis: pasados los 30 leads o los 25 días no entra ningún lead más (la empresa sin prueba no se topa; los traídos de otro CRM no gastan los 30).
  if (objeto === "candidatos") await exigirCupoDeLeads(empresaId, Boolean(valores.migradoDe));
  // El alta rápida no pide «Empresa»: en vivienda la persona es el cliente, igual que en la ingesta de Machea.
  if (objeto === "candidatos" && !valores.compania) {
    valores.compania = [valores.nombre, valores.apellidos].filter(Boolean).join(" ") || "Persona natural";
  }
  valores.empresaId = empresaId;
  if (cols.propietarioId && !valores.propietarioId) valores.propietarioId = usuarioId;
  // Lo que crea un asesor es suyo: no puede dejárselo a otra persona (quien reparte lo reasigna después).
  if (cols.propietarioId && esObjetoPersonalDe(objeto) && (await soloDe())) valores.propietarioId = usuarioId;
  if (cols.creadoPorId) valores.creadoPorId = usuarioId;
  if (objeto === "candidatos" && valores.propietarioId) valores.asignadoEn = new Date();
  if (objeto === "candidatos" && valores.canalId) valores.canalMotivo = ELEGIDO_A_MANO;
  if (cols.numero && (objeto === "facturas" || objeto === "casos")) valores.numero = await siguienteNumero(db, objeto, empresaId);

  const [nuevo] = (await db
    .insert(tabla(objeto))
    .values(valores as never)
    .returning()) as FilaRegistro[];
  if (!nuevo) throw new Error("No se pudo crear el registro.");
  await despuesDeGuardar(db, objeto, nuevo);
  await ejecutarFlujos(objeto, "crear", nuevo, null, usuarioId);
  await avisarAMeta(objeto, empresaId, nuevo, null);
  return nuevo.id;
}

export async function actualizar(objeto: string, id: string, datos: Record<string, unknown>, usuarioId: string): Promise<void> {
  await exigirEscritura(objeto);
  const db = await bd();
  const cols = columnas(objeto);
  const where = and(eq(cols.id!, id), await visibleParaMi(objeto));
  const [anterior] = (await db.select().from(tabla(objeto)).where(where).limit(1)) as FilaRegistro[];
  if (!anterior) throw new Error("El registro ya no existe.");
  // Un asesor no se pasa un registro a otra persona ni se lo quita a sí mismo: eso lo hace quien reparte.
  if (cols.propietarioId && "propietarioId" in datos && datos.propietarioId !== anterior.propietarioId && (await soloDe())) {
    throw new Error("Solo quien reparte los leads puede cambiar el asesor.");
  }
  const errores = aplicarReglas(objeto, datos, anterior);
  if (errores) throw new ErrorValidacion(errores);
  const valores = prepararDatos(objeto, datos);
  await validarReferencias(db, objeto, valores);
  if (cols.actualizadoEn) valores.actualizadoEn = new Date();
  if (objeto === "candidatos") {
    if ("canalId" in valores && valores.canalId !== anterior.canalId) valores.canalMotivo = valores.canalId ? ELEGIDO_A_MANO : null;
    // Con estos dos momentos se mide cuánto tarda cada asesor en contactar a un lead nuevo (panel del gerente).
    if ("propietarioId" in valores && valores.propietarioId !== anterior.propietarioId) valores.asignadoEn = new Date();
    if (typeof valores.estado === "string" && valores.estado !== "nuevo" && anterior.estado === "nuevo" && !anterior.primerContactoEn) {
      valores.primerContactoEn = new Date();
    }
  }

  const [nuevo] = (await db
    .update(tabla(objeto))
    .set(valores as never)
    .where(where)
    .returning()) as FilaRegistro[];
  if (!nuevo) return;
  await despuesDeGuardar(db, objeto, nuevo, anterior);
  await ejecutarFlujos(objeto, "actualizar", nuevo, anterior, usuarioId);
  await avisarAMeta(objeto, nuevo.empresaId as string, nuevo, anterior);
  await alGanarVenta(objeto, nuevo, anterior);
}

/** Venta ganada: queda la tarea de pedir referidos (src/crm/automatizaciones/referidos.ts). Nunca hace fallar el guardado. */
async function alGanarVenta(objeto: string, nuevo: FilaRegistro, anterior: FilaRegistro | null): Promise<void> {
  if (objeto !== "oportunidades" || nuevo.etapa !== "cerrada_ganada" || anterior?.etapa === "cerrada_ganada") return;
  try {
    const { pedirReferidos } = await import("../automatizaciones/referidos");
    await pedirReferidos(nuevo.empresaId as string, {
      id: nuevo.id,
      nombre: String(nuevo.nombre ?? "Venta"),
      propietarioId: typeof nuevo.propietarioId === "string" ? nuevo.propietarioId : null,
    });
  } catch (e) {
    console.error("[crm] referidos:", e instanceof Error ? e.message : e);
  }
}

/**
 * Le avisa a Meta (src/crm/meta/) lo que pasó con un lead: se calificó, es caliente, agendó una visita o compró. Nunca
 * lanza ni retrasa más de unos segundos: lo que la persona estaba haciendo en el CRM no puede fallar por Meta.
 */
async function avisarAMeta(objeto: string, empresaId: string, nuevo: FilaRegistro, anterior: FilaRegistro | null): Promise<void> {
  try {
    if (objeto === "candidatos") {
      if (nuevo.estado === "calificado" && anterior?.estado !== "calificado") await enviarEventoDeLead(empresaId, nuevo.id, "LeadCalificado");
      if (nuevo.valoracion === "caliente" && anterior?.valoracion !== "caliente") await enviarEventoDeLead(empresaId, nuevo.id, "LeadCaliente");
    } else if (objeto === "eventos" && !anterior && typeof nuevo.quienId === "string") {
      // Si el lead ya se convirtió, la cita es de su contacto: el agendamiento igual le cuenta al anuncio que lo trajo.
      const lead = nuevo.quienObjeto === "candidatos" ? nuevo.quienId : nuevo.quienObjeto === "contactos" ? await leadDelContacto(empresaId, nuevo.quienId) : null;
      if (lead) await enviarEventoDeLead(empresaId, lead, "Schedule");
    } else if (objeto === "oportunidades" && nuevo.etapa === "cerrada_ganada" && anterior?.etapa !== "cerrada_ganada") {
      // La venta se le atribuye al lead del que nació la oportunidad (si nació de uno).
      const db = await bd();
      const [lead] = await db
        .select({ id: candidatos.id })
        .from(candidatos)
        .where(and(eq(candidatos.empresaId, empresaId), eq(candidatos.oportunidadConvertidaId, nuevo.id)))
        .limit(1);
      if (lead) await enviarEventoDeLead(empresaId, lead.id, "Purchase", { ventaId: nuevo.id, valor: typeof nuevo.importe === "number" ? nuevo.importe : Number(nuevo.importe) || null });
    }
  } catch (e) {
    console.error("[meta] aviso omitido", e instanceof Error ? e.message : e);
  }
}

export async function eliminar(objeto: string, ids: string[]): Promise<number> {
  if (ids.length === 0) return 0;
  await exigirPermiso("eliminar");
  const db = await bd();
  const cols = columnas(objeto);
  const borrados = (await db
    .delete(tabla(objeto))
    .where(and(inArray(cols.id!, ids), await visibleParaMi(objeto)))
    .returning()) as FilaRegistro[];
  for (const fila of borrados) await despuesDeGuardar(db, objeto, fila);
  if (borrados.length > 0) {
    const borradosIds = borrados.map((f) => f.id);
    await db
      .delete(vistosRecientemente)
      .where(and(eq(vistosRecientemente.objeto, objeto), inArray(vistosRecientemente.registroId, borradosIds)));
  }
  return borrados.length;
}

async function despuesDeGuardar(db: BaseDatos, objeto: string, fila: FilaRegistro, anterior?: FilaRegistro) {
  if (objeto === "productos-oportunidad") {
    const ids = new Set([fila.oportunidadId, anterior?.oportunidadId].filter((v): v is string => typeof v === "string"));
    for (const id of ids) await recalcularImporte(db, id);
  }
}

/** El importe de una oportunidad con productos es la suma de sus líneas. */
export async function recalcularImporte(db: BaseDatos, oportunidadId: string): Promise<void> {
  const empresaId = await empresaActual();
  const [r] = await db
    .select({
      lineas: count(),
      total: sql<string>`coalesce(sum(${productosOportunidad.cantidad} * ${productosOportunidad.precioUnitario} * (1 - coalesce(${productosOportunidad.descuento}, 0) / 100)), 0)`,
    })
    .from(productosOportunidad)
    .where(and(eq(productosOportunidad.oportunidadId, oportunidadId), eq(productosOportunidad.empresaId, empresaId)));
  if (!r || Number(r.lineas) === 0) return;
  await db
    .update(oportunidades)
    .set({ importe: Math.round(Number(r.total) * 100) / 100, actualizadoEn: new Date() })
    .where(and(eq(oportunidades.id, oportunidadId), eq(oportunidades.empresaId, empresaId)));
}

// ---------------------------------------------------------------------------
// Búsquedas, recientes y agregados
// ---------------------------------------------------------------------------

export interface OpcionBusqueda {
  id: string;
  nombre: string;
  objeto: string;
}

export async function buscarParaCampo(objeto: string, q: string, limite = 8): Promise<OpcionBusqueda[]> {
  const db = await bd();
  const d = def(objeto);
  const cols = columnas(objeto);
  const texto = limpiarBusqueda(q);
  const buscables = [...new Set([...d.camposNombre, ...d.busqueda])]
    .map((n) => cols[n])
    .filter((c): c is PgColumn => Boolean(c) && c!.dataType === "string");
  const coincide = texto ? or(...buscables.map((c) => contieneSinAcentos(c, texto)), nombreCompletoContiene(objeto, texto)) : undefined;
  const where = and(await visibleParaMi(objeto), coincide);
  const orden = cols.actualizadoEn ? desc(cols.actualizadoEn) : asc(cols.id!);
  const filas = (await db.select().from(tabla(objeto)).where(where).orderBy(orden).limit(limite)) as FilaRegistro[];
  const conNombres = await resolverNombres(db, d, filas);
  return conNombres.map((f) => ({ id: f.id, nombre: nombreVisible(d, f), objeto }));
}

export async function registrarVisto(usuarioId: string, objeto: string, registroId: string): Promise<void> {
  const db = await bd();
  await db
    .insert(vistosRecientemente)
    .values({ usuarioId, objeto, registroId })
    .onConflictDoUpdate({
      target: [vistosRecientemente.usuarioId, vistosRecientemente.objeto, vistosRecientemente.registroId],
      set: { vistoEn: new Date() },
    });
}

export async function recientes(usuarioId: string, limite = 10, objeto?: string): Promise<OpcionBusqueda[]> {
  const db = await bd();
  const filas = await db
    .select()
    .from(vistosRecientemente)
    .where(
      and(eq(vistosRecientemente.usuarioId, usuarioId), objeto ? eq(vistosRecientemente.objeto, objeto) : undefined),
    )
    .orderBy(desc(vistosRecientemente.vistoEn))
    .limit(limite * 2);
  const porObjeto = new Map<string, string[]>();
  for (const f of filas) porObjeto.set(f.objeto, [...(porObjeto.get(f.objeto) ?? []), f.registroId]);
  const nombres = new Map<string, string>();
  for (const [obj, ids] of porObjeto) {
    for (const [id, nombre] of await nombresDe(db, obj, ids)) nombres.set(`${obj}:${id}`, nombre);
  }
  return filas
    .filter((f) => nombres.has(`${f.objeto}:${f.registroId}`))
    .slice(0, limite)
    .map((f) => ({ id: f.registroId, objeto: f.objeto, nombre: nombres.get(`${f.objeto}:${f.registroId}`)! }));
}

export interface Grupo {
  valor: string | null;
  total: number;
  suma: number;
}

/** Agrupa por un campo; con campo "__total" devuelve un único grupo. */
export async function agruparPor(
  objeto: string,
  campo: string,
  o: OpcionesListado,
  campoSuma?: string,
): Promise<Grupo[]> {
  const db = await bd();
  const total = campo === "__total";
  const col = total ? undefined : columna(objeto, campo);
  const suma = campoSuma ? columna(objeto, campoSuma) : undefined;
  const { where } = await condicionesListado(db, objeto, o);
  // Las fechas se agrupan por mes (AAAA-MM).
  const clave = !col
    ? sql<string | null>`'Total'`
    : /Date|Timestamp/.test(col.columnType)
      ? sql<string | null>`to_char(date_trunc('month', ${comoFecha(col)}), 'YYYY-MM')`
      : sql<string | null>`${col}::text`;
  const consulta = db
    .select({
      valor: clave,
      total: count(),
      suma: suma ? sql<string>`coalesce(sum(${suma}), 0)` : sql<string>`0`,
    })
    .from(tabla(objeto))
    .where(where)
    .$dynamic();
  const filas = total ? await consulta : await consulta.groupBy(clave);
  return filas.map((f) => ({ valor: f.valor, total: Number(f.total), suma: Number(f.suma) }));
}

export async function relacionados(
  objeto: string,
  campo: string,
  id: string,
  usuarioId: string,
  limite = 6,
): Promise<Listado> {
  return listar(objeto, {
    usuarioId,
    vista: SIN_VISTA,
    donde: [{ campo, operador: "igual", valor: id }],
    porPagina: limite,
    orden: columnas(objeto).actualizadoEn ? "actualizadoEn" : undefined,
    direccion: "desc",
  });
}

export interface Actividad {
  id: string;
  objeto: "tareas" | "eventos";
  asunto: string;
  fecha: Date | string | null;
  estado: string | null;
  tipo: string;
  descripcion: string | null;
}

export async function actividadesDe(registroId: string): Promise<{ pendientes: Actividad[]; pasadas: Actividad[] }> {
  const db = await bd();
  const empresaId = await empresaActual();
  const deTareas = await db
    .select()
    .from(tareas)
    .where(and(eq(tareas.empresaId, empresaId), or(eq(tareas.relacionadoId, registroId), eq(tareas.quienId, registroId))))
    .orderBy(desc(tareas.creadoEn))
    .limit(100);
  const deEventos = await db
    .select()
    .from(eventos)
    .where(and(eq(eventos.empresaId, empresaId), or(eq(eventos.relacionadoId, registroId), eq(eventos.quienId, registroId))))
    .orderBy(desc(eventos.inicio))
    .limit(100);
  const ahora = new Date();
  const todas: (Actividad & { pendiente: boolean })[] = [
    ...deTareas.map((t) => ({
      id: t.id,
      objeto: "tareas" as const,
      asunto: t.asunto,
      fecha: t.fechaVencimiento,
      estado: t.estado,
      tipo: t.tipo,
      descripcion: t.comentarios,
      pendiente: t.estado !== "completada",
    })),
    ...deEventos.map((e) => ({
      id: e.id,
      objeto: "eventos" as const,
      asunto: e.asunto,
      fecha: e.inicio,
      estado: null,
      tipo: "evento",
      descripcion: e.descripcion,
      pendiente: e.fin >= ahora,
    })),
  ];
  const fechaNum = (a: Actividad) => (a.fecha ? new Date(a.fecha).getTime() : 0);
  return {
    pendientes: todas.filter((a) => a.pendiente).sort((a, b) => fechaNum(a) - fechaNum(b)),
    pasadas: todas.filter((a) => !a.pendiente).sort((a, b) => fechaNum(b) - fechaNum(a)),
  };
}


export interface LlamadaManuela {
  agente: "Manuela" | "Camila";
  /** Identificador de la llamada en Dapta: con él se pide el audio y la transcripción. */
  llamadaId: string;
  asunto: string;
  comentarios: string | null;
  prioridad: string;
  fecha: Date;
  cita: { inicio: Date; canal: string | null } | null;
}

/**
 * La llamada más reciente de un agente de Machea a esta persona y su cita, si la hubo. La deja la ingesta
 * (ingesta.ts) con origen `llamada:<id>` (Manuela) o `camila:<id>` (Camila).
 */
export async function ultimaLlamadaManuela(personaId: string): Promise<LlamadaManuela | null> {
  const db = await bd();
  const empresaId = await empresaActual();
  const [llamada] = await db
    .select()
    .from(tareas)
    .where(
      and(
        eq(tareas.empresaId, empresaId),
        eq(tareas.quienId, personaId),
        or(like(tareas.origenExterno, "llamada:%"), like(tareas.origenExterno, "camila:%")),
      ),
    )
    .orderBy(desc(tareas.creadoEn))
    .limit(1);
  if (!llamada) return null;
  const [prefijo, ...resto] = String(llamada.origenExterno).split(":");
  const llamadaId = resto.join(":");
  // La cita de Manuela lleva el id de la llamada; la de Camila es de la persona (puede venir de otra llamada).
  const [cita] = await db
    .select()
    .from(eventos)
    .where(
      and(
        eq(eventos.empresaId, empresaId),
        prefijo === "camila"
          ? and(eq(eventos.quienId, personaId), like(eventos.origenExterno, "cita-camila:%"))
          : eq(eventos.origenExterno, `cita:${llamadaId}`),
      ),
    )
    .orderBy(desc(eventos.creadoEn))
    .limit(1);
  return {
    agente: prefijo === "camila" ? "Camila" : "Manuela",
    llamadaId,
    asunto: llamada.asunto,
    comentarios: llamada.comentarios,
    prioridad: llamada.prioridad,
    fecha: llamada.completadaEn ?? llamada.creadoEn,
    cita: cita ? { inicio: cita.inicio, canal: cita.ubicacion } : null,
  };
}
