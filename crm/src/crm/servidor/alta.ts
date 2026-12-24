"use server";

import { revalidatePath } from "next/cache";
import { requerirUsuario } from "@/auth/sesion";
import { conParteDeLaEmpresa, conPaso, conReintentoDeAgentes, DEFINICION, esPaso, normalizarNumeroCo } from "../alta/pasos";
import { altaDe, guardarAlta, nombreDeLaEmpresa } from "./alta-bd";
import { avisarAlEquipo, textoAviso } from "./alta-aviso";
import { pedirAgentes } from "./agentes";
import { obtenerConfiguracion } from "./consultas";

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

/** Vuelve a pedir los agentes cuando no se pudieron crear. El backend no repite los que ya existan. Solo el dueño. */
export async function reintentarAgentes(): Promise<ResultadoAlta> {
  const usuario = await requerirUsuario();
  if (usuario.rol !== "admin") return { ok: false, error: "Solo quien creó la cuenta puede hacer este paso." };
  const alta = await altaDe(usuario.empresaId);
  if (alta.agentes?.estado !== "error") return { ok: false, error: "Tus agentes ya están en preparación o listos." };
  const nueva = conReintentoDeAgentes(alta, new Date());
  if (!nueva) return { ok: false, error: "Espera unos 10 minutos desde el último intento y vuelve a probar." };
  // Primero queda «en preparación»: el backend puede avisar que terminó antes de que responda este pedido.
  await guardarAlta(usuario.empresaId, nueva);
  const config = await obtenerConfiguracion();
  const previo = (config.onboarding ?? {}) as { sitio?: string | null; ciudad?: string | null };
  const pedidos = await pedirAgentes({ cuentaId: usuario.empresaId, nombre: config.nombreEmpresa, sitio: previo.sitio, ciudad: previo.ciudad });
  if (!pedidos) {
    // La fecha del intento anterior se conserva: si el pedido ni siquiera salió, puede repetirlo enseguida.
    await guardarAlta(usuario.empresaId, conPaso(await altaDe(usuario.empresaId), "agentes", "error", new Date(alta.agentes.en), "No se pudieron pedir."));
    return { ok: false, error: "No pudimos comunicarnos con el servicio de agentes. Inténtalo de nuevo en un momento." };
  }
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
