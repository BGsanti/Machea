"use server";

import { revalidatePath } from "next/cache";
import { requerirUsuario } from "@/auth/sesion";
import { conParteDeLaEmpresa, DEFINICION, esPaso, normalizarNumeroCo } from "../alta/pasos";
import { altaDe, guardarAlta, nombreDeLaEmpresa } from "./alta-bd";
import { avisarAlEquipo, textoAviso } from "./alta-aviso";

export interface ResultadoAlta {
  ok: boolean;
  error?: string;
}

/** La empresa avisa que ya hizo su parte (por ejemplo, conectar su WhatsApp). Pasa a «revisión»: Machea lo comprueba. Solo el dueño. */
export async function avisarParteHecha(paso: string): Promise<ResultadoAlta> {
  const usuario = await requerirUsuario();
  if (usuario.rol !== "admin") return { ok: false, error: "Solo quien creó la cuenta puede hacer este paso." };
  if (!esPaso(paso)) return { ok: false, error: "Ese paso no existe." };
  const alta = await altaDe(usuario.empresaId);
  const nueva = conParteDeLaEmpresa(alta, paso, new Date());
  if (!nueva) return { ok: false, error: "Este paso ya no necesita nada de tu parte." };
  await guardarAlta(usuario.empresaId, nueva);
  await avisarAlEquipo(textoAviso(await nombreDeLaEmpresa(usuario.empresaId), DEFINICION[paso].titulo));
  revalidatePath("/", "layout");
  return { ok: true };
}

/** La empresa escribe el número desde el que quiere que salgan las llamadas. Queda en «revisión»: Machea la llama para verificarlo. */
export async function enviarNumero(texto: string): Promise<ResultadoAlta> {
  const usuario = await requerirUsuario();
  if (usuario.rol !== "admin") return { ok: false, error: "Solo quien creó la cuenta puede hacer este paso." };
  const numero = normalizarNumeroCo(String(texto ?? ""));
  if (!numero) return { ok: false, error: "Escribe un número de Colombia: un celular de 10 dígitos (300 123 4567) o una línea fija con indicativo." };
  const alta = await altaDe(usuario.empresaId);
  const nueva = conParteDeLaEmpresa(alta, "numero", new Date(), numero);
  if (!nueva) return { ok: false, error: "Tu número ya está en revisión o verificado." };
  await guardarAlta(usuario.empresaId, nueva);
  await avisarAlEquipo(textoAviso(await nombreDeLaEmpresa(usuario.empresaId), DEFINICION.numero.titulo, numero));
  revalidatePath("/", "layout");
  return { ok: true };
}
