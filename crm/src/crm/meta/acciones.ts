"use server";

import { revalidatePath } from "next/cache";
import { requerirPermiso } from "@/auth/sesion";
import type { EstadoAccion } from "../servidor/acciones";
import { textoDeError } from "../servidor/errores";
import { cambiarActivo, guardarConexion, probarConexion, quitarConexion } from "./conexion";
import { olvidarSinConexion, reactivarFallidos } from "./eventos";

/** Las acciones de la tarjeta «Meta» de Configuración. Solo el dueño de la cuenta (permiso «configurar»). */

const texto = (d: FormData, k: string) => (typeof d.get(k) === "string" ? (d.get(k) as string) : "");

export async function guardarMeta(datos: FormData): Promise<EstadoAccion> {
  try {
    const u = await requerirPermiso("configurar");
    const r = await guardarConexion(u.empresaId, { pixelId: texto(datos, "pixelId"), token: texto(datos, "token"), codigoPrueba: texto(datos, "codigoPrueba") });
    olvidarSinConexion(u.empresaId);
    if (r.ok) await reactivarFallidos(u.empresaId);
    revalidatePath("/configuracion");
    return r.ok ? { ok: true, mensaje: "Conexión con Meta guardada. Ahora pulsa «Probar conexión»." } : { ok: false, mensaje: r.error };
  } catch (e) {
    return { ok: false, mensaje: textoDeError(e) };
  }
}

export async function probarMeta(): Promise<EstadoAccion> {
  try {
    const u = await requerirPermiso("configurar");
    const r = await probarConexion(u.empresaId);
    revalidatePath("/configuracion");
    return r.ok ? { ok: true, mensaje: r.mensaje } : { ok: false, mensaje: r.error };
  } catch (e) {
    return { ok: false, mensaje: textoDeError(e) };
  }
}

export async function encenderMeta(activo: boolean): Promise<EstadoAccion> {
  try {
    const u = await requerirPermiso("configurar");
    await cambiarActivo(u.empresaId, activo);
    olvidarSinConexion(u.empresaId);
    revalidatePath("/configuracion");
    return { ok: true, mensaje: activo ? "Conexión encendida." : "Conexión apagada: no se enviará nada a Meta." };
  } catch (e) {
    return { ok: false, mensaje: textoDeError(e) };
  }
}

export async function quitarMeta(): Promise<EstadoAccion> {
  try {
    const u = await requerirPermiso("configurar");
    await quitarConexion(u.empresaId);
    olvidarSinConexion(u.empresaId);
    revalidatePath("/configuracion");
    return { ok: true, mensaje: "Se quitó la conexión y se borró el token." };
  } catch (e) {
    return { ok: false, mensaje: textoDeError(e) };
  }
}
