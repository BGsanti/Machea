"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { puede } from "@/auth/permisos";
import { requerirUsuario } from "@/auth/sesion";
import { bd } from "@/db/cliente";
import { mcpAccesos } from "@/db/esquema";
import type { EstadoAccion } from "../servidor/acciones";
import { textoDeError } from "../servidor/errores";
import { direccionDeRegreso, ErrorOAuth, leerPedido, permitir, revocar } from "./oauth";

/** La respuesta de la pantalla «Conectar con Claude». Todo se vuelve a revisar aquí: lo que manda el navegador no cuenta. */
export async function responderPedido(q: Record<string, string>, si: boolean, escribir: boolean): Promise<{ ok: true; url: string } | { ok: false; mensaje: string }> {
  try {
    const u = await requerirUsuario();
    const pedido = leerPedido(q);
    return { ok: true, url: direccionDeRegreso(pedido, si ? { code: await permitir(u, pedido, escribir === true) } : { error: "access_denied" }) };
  } catch (e) {
    return { ok: false, mensaje: e instanceof ErrorOAuth ? e.message : textoDeError(e) };
  }
}

/** Cada quien quita los suyos; el dueño, los de cualquiera de su equipo. */
export async function quitarAcceso(id: string): Promise<EstadoAccion> {
  try {
    const u = await requerirUsuario();
    const db = await bd();
    const [a] = await db
      .select({ id: mcpAccesos.id })
      .from(mcpAccesos)
      .where(and(eq(mcpAccesos.id, id), eq(mcpAccesos.empresaId, u.empresaId), puede(u.rol, "configurar") ? undefined : eq(mcpAccesos.usuarioId, u.id)));
    if (!a) return { ok: false, mensaje: "Esa conexión ya no existe." };
    await revocar(a.id);
    revalidatePath("/conexiones");
    return { ok: true, mensaje: "Listo: ese Claude ya no puede entrar al CRM." };
  } catch (e) {
    return { ok: false, mensaje: textoDeError(e) };
  }
}
