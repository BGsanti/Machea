"use server";

import { eq } from "drizzle-orm";
import { requerirUsuario } from "@/auth/sesion";
import { bd } from "@/db/cliente";
import { configuracion, empresas } from "@/db/esquema";
import { validarBienvenida, type RespuestasBienvenida } from "../onboarding/datos";
import { altaInicial, leerAlta } from "../alta/pasos";
import { pedirAgentes } from "./agentes";
import { obtenerConfiguracion } from "./consultas";

export interface ResultadoBienvenida {
  ok: boolean;
  error?: string;
  /** El nombre ya limpio, para el saludo de la pantalla final. */
  nombre?: string;
}

/** Guarda lo que la empresa contó en su bienvenida y la marca como hecha. Solo el dueño (admin) la completa. */
export async function completarBienvenida(respuestas: RespuestasBienvenida): Promise<ResultadoBienvenida> {
  const usuario = await requerirUsuario();
  if (usuario.rol !== "admin") return { ok: false, error: "Solo quien creó la cuenta puede completar la bienvenida." };
  const v = validarBienvenida(respuestas);
  if (!v.ok) return { ok: false, error: v.error };
  const { datos } = v;
  const previa = await obtenerConfiguracion(); // crea la fila de configuración si todavía no existe
  const db = await bd();
  // Sus agentes de voz y de texto en Dapta, ya con su nombre y su sitio. No espera resultado: si falla, la empresa entra igual.
  const agentesPedidos = await pedirAgentes({ cuentaId: usuario.empresaId, nombre: datos.nombre, sitio: datos.sitio });
  // El estado de alta (agentes, número, WhatsApp, plantillas): si ya lo tenía de antes, no se reinicia al volver a guardar.
  const altaPrevia = leerAlta(previa.onboarding);
  const alta = Object.keys(altaPrevia).length ? altaPrevia : altaInicial(new Date(), agentesPedidos ? "pedidos" : "fallaron");
  await db
    .update(configuracion)
    .set({
      nombreEmpresa: datos.nombre,
      marcaColores: datos.colores,
      onboarding: { sitio: datos.sitio, sistema: datos.sistema, sistemaOtro: datos.sistemaOtro, dolores: datos.dolores, omitido: false, alta },
      onboardingEn: new Date(),
      actualizadoEn: new Date(),
    })
    .where(eq(configuracion.empresaId, usuario.empresaId));
  await db.update(empresas).set({ nombre: datos.nombre }).where(eq(empresas.id, usuario.empresaId));
  return { ok: true, nombre: datos.nombre };
}

/** «Hacerlo después»: la bienvenida deja de interrumpir; se puede completar más tarde desde Configuración. */
export async function omitirBienvenida(): Promise<ResultadoBienvenida> {
  const usuario = await requerirUsuario();
  const previa = await obtenerConfiguracion();
  const db = await bd();
  await db
    .update(configuracion)
    .set({ onboarding: { ...(previa.onboarding ?? {}), omitido: true }, onboardingEn: new Date(), actualizadoEn: new Date() })
    .where(eq(configuracion.empresaId, usuario.empresaId));
  return { ok: true };
}
