"use server";

import { revalidatePath } from "next/cache";
import { requerirPermiso } from "@/auth/sesion";
import type { EstadoAccion } from "../servidor/acciones";
import { textoDeError } from "../servidor/errores";
import * as datos from "./datos";
import { filtroDe, reactivar } from "./reactivar";
import { sincronizar, type Avance } from "./sincronizar";

/** Las acciones de la pantalla Conexiones para traer contactos de otro CRM. Exigen el mismo permiso que importar una lista. */
const refrescar = () => revalidatePath("/", "layout");

export async function conectarCrm(proveedor: string, claves: Record<string, string>, autoriza: boolean): Promise<datos.ResultadoConectar> {
  try {
    const u = await requerirPermiso("importar");
    return await datos.conectar(u.empresaId, { id: u.id, nombre: u.nombre }, proveedor, claves, autoriza === true);
  } catch (e) {
    return { ok: false, error: textoDeError(e) };
  }
}

/** Un tramo de la carga. La pantalla la llama hasta que `termino` sea true, y muestra el avance. */
export async function traerContactos(conexionId: string, empezando?: { alDia: boolean }): Promise<{ ok: true; avance: Avance } | { ok: false; mensaje: string }> {
  try {
    const u = await requerirPermiso("importar");
    if (empezando && !(await datos.empezar(u.empresaId, conexionId, empezando.alDia))) return { ok: false, mensaje: "Esa conexión ya no existe." };
    const avance = await sincronizar(u.empresaId, conexionId, 8_000);
    if (avance.termino || avance.tope || avance.error) refrescar();
    return { ok: true, avance };
  } catch (e) {
    return { ok: false, mensaje: textoDeError(e) };
  }
}

export async function cambiarConexion(conexionId: string, que: "pausar" | "reanudar" | "quitar"): Promise<EstadoAccion> {
  try {
    const u = await requerirPermiso("importar");
    if (que === "pausar") await datos.pausar(u.empresaId, conexionId);
    else if (que === "reanudar") await datos.empezar(u.empresaId, conexionId, true);
    else await datos.desconectar(u.empresaId, conexionId);
    refrescar();
    return { ok: true, mensaje: { pausar: "En pausa: no se traerá nada nuevo.", reanudar: "Encendida de nuevo.", quitar: "Conexión quitada y claves borradas. Tus leads siguen aquí." }[que] };
  } catch (e) {
    return { ok: false, mensaje: textoDeError(e) };
  }
}

/** Convierte leads fríos en tareas de llamada para el equipo. Reparte leads, así que exige ese permiso. */
export async function reactivarLeads(p: { dias: number; de: string; cuantos: number; porDia: number; autoriza: boolean }): Promise<EstadoAccion> {
  try {
    const u = await requerirPermiso("repartir");
    if (p.autoriza !== true) return { ok: false, mensaje: "Falta confirmar que esas personas autorizaron a tu empresa a contactarlas." };
    const r = await reactivar(u.empresaId, { id: u.id, nombre: u.nombre }, { ...filtroDe(p), cuantos: Number(p.cuantos), porDia: Number(p.porDia), autoriza: true });
    refrescar();
    if (!r.tareas) return { ok: false, mensaje: "Ya no hay leads para reactivar con ese filtro." };
    return { ok: true, mensaje: `${r.tareas} ${r.tareas === 1 ? "llamada quedó" : "llamadas quedaron"} en las tareas de ${r.asesores} ${r.asesores === 1 ? "persona" : "personas"}, hasta el ${new Date(`${r.hasta}T12:00:00Z`).toLocaleDateString("es-CO", { day: "numeric", month: "long", timeZone: "UTC" })}.` };
  } catch (e) {
    return { ok: false, mensaje: textoDeError(e) };
  }
}
