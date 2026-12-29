"use server";

import { revalidatePath } from "next/cache";
import { requerirUsuario } from "@/auth/sesion";
import { ejecutarPropuesta, type Confirmada } from "./confirmar";
import { esAtajo, responderAtajo } from "./atajos";
import { bovedaVacia, esquemaBoveda, type Respuesta } from "./tipos";
import { textoDeError } from "../servidor/errores";

/** Un botón de Machi: respuesta directa del CRM, sin IA. */
export async function pedirAtajo(id: unknown, boveda: unknown): Promise<{ ok: true; respuesta: Respuesta } | { ok: false; mensaje: string }> {
  const u = await requerirUsuario();
  if (!esAtajo(id)) return { ok: false, mensaje: "Ese botón ya no existe." };
  try {
    return { ok: true, respuesta: await responderAtajo(id, u, esquemaBoveda.safeParse(boveda).data ?? bovedaVacia()) };
  } catch (e) {
    return { ok: false, mensaje: textoDeError(e) };
  }
}

/** La persona tocó «Confirmar». */
export async function confirmarPropuesta(propuesta: unknown): Promise<Confirmada> {
  const u = await requerirUsuario();
  const r = await ejecutarPropuesta(propuesta, u);
  if (r.ok) revalidatePath("/", "layout");
  return r;
}
