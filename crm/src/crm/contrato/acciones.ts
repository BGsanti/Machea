"use server";

import { headers } from "next/headers";
import { requerirUsuario } from "@/auth/sesion";
import { exigirPermiso } from "@/db/empresa";
import { empresaEsInterna } from "../servidor/consultas";
import { textoDeError } from "../servidor/errores";
import { iniciarFirma, terminarFirma, type EntradaFirma, type ResultadoContrato } from "./registro";
import { estadoContrato } from "./texto";

/** Solo el dueño de la cuenta de un cliente, y solo cuando el texto ya está aprobado. */
async function quienFirma() {
  const usuario = await requerirUsuario();
  await exigirPermiso("configurar");
  if (estadoContrato() === "apagado") throw new Error("El contrato todavía no está disponible.");
  if (await empresaEsInterna()) throw new Error("La cuenta de Machea no firma este contrato.");
  return usuario;
}

export async function pedirCodigo(entrada: EntradaFirma): Promise<ResultadoContrato> {
  try {
    return await iniciarFirma(await quienFirma(), entrada);
  } catch (e) {
    return { ok: false, mensaje: textoDeError(e) };
  }
}

export async function confirmarFirma(id: string, codigo: string): Promise<ResultadoContrato> {
  try {
    const usuario = await quienFirma();
    const h = await headers();
    const ip = (h.get("x-forwarded-for") ?? h.get("x-real-ip") ?? "desconocida").split(",")[0]!.trim().slice(0, 64);
    // Sin revalidatePath a propósito: recargaría /contrato, que ya firmado redirige, y no se alcanzaría a ver la confirmación.
    return await terminarFirma(usuario, id, codigo, { ip, navegador: (h.get("user-agent") ?? "desconocido").slice(0, 300) });
  } catch (e) {
    return { ok: false, mensaje: textoDeError(e) };
  }
}
