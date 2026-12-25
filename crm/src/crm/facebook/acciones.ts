"use server";

import { revalidatePath } from "next/cache";
import { requerirPermiso } from "@/auth/sesion";
import type { EstadoAccion } from "../servidor/acciones";
import { textoDeError } from "../servidor/errores";
import { encender, quitar, reintentarYa } from "./datos";
import { ErrorFacebook } from "./graph";

export async function cambiarPagina(id: string, que: "encender" | "quitar"): Promise<EstadoAccion> {
  try {
    const u = await requerirPermiso("importar");
    if (que === "encender") {
      await encender(u.empresaId, id);
      await reintentarYa(u.empresaId);
    } else await quitar(u.empresaId, id);
    revalidatePath("/conexiones");
    return { ok: true, mensaje: que === "encender" ? "Lista: los leads de esa página entran solos desde ahora." : "Página quitada. Los leads que ya entraron se quedan." };
  } catch (e) {
    return { ok: false, mensaje: e instanceof ErrorFacebook ? e.message : textoDeError(e) };
  }
}
