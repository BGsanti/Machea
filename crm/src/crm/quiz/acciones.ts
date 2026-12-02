"use server";

import { revalidatePath } from "next/cache";
import { requerirPermiso } from "@/auth/sesion";
import type { EstadoAccion } from "../servidor/acciones";
import { textoDeError } from "../servidor/errores";
import { guardarAjustesMatch } from "./panel";

/** Guarda lo que la empresa cambió de las preguntas del formulario de match (CRM › Formularios › Match). */
export async function guardarPreguntasMatch(json: string): Promise<EstadoAccion> {
  try {
    const usuario = await requerirPermiso("formularios");
    if (json.length > 50_000) return { ok: false, mensaje: "Los cambios son demasiado largos." };
    let entrada: unknown;
    try {
      entrada = JSON.parse(json);
    } catch {
      return { ok: false, mensaje: "Los cambios no son válidos." };
    }
    await guardarAjustesMatch(usuario.empresaId, entrada);
    revalidatePath("/formularios");
    revalidatePath("/formularios/match");
    return { ok: true, mensaje: "Preguntas guardadas. El formulario de match ya las usa." };
  } catch (e) {
    return { ok: false, mensaje: textoDeError(e) };
  }
}
