"use server";

import { eq } from "drizzle-orm";
import { requerirUsuario } from "@/auth/sesion";
import { bd } from "@/db/cliente";
import { configuracion, empresas } from "@/db/esquema";
import { resumenInstalacion, validarBienvenida, type RespuestasBienvenida } from "../onboarding/datos";
import { altaInicial, conPaso, leerAlta } from "../alta/pasos";
import { pedirAgentes } from "./agentes";
import { avisarAlEquipo } from "./alta-aviso";
import { altaDe, guardarAlta } from "./alta-bd";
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
  // El estado de alta (agentes, número, WhatsApp, plantillas): si ya lo tenía de antes, no se reinicia al volver a guardar.
  const altaPrevia = leerAlta(previa.onboarding);
  const alta = Object.keys(altaPrevia).length ? altaPrevia : altaInicial(new Date(), "pedidos");
  await db
    .update(configuracion)
    .set({
      nombreEmpresa: datos.nombre,
      marcaColores: datos.colores,
      onboarding: {
        sitio: datos.sitio,
        ciudad: datos.ciudad,
        sistema: datos.sistema,
        sistemaOtro: datos.sistemaOtro,
        dolores: datos.dolores,
        pauta: datos.pauta,
        businessManager: datos.businessManager,
        portales: datos.portales,
        asesores: datos.asesores,
        omitido: false,
        alta,
      },
      onboardingEn: new Date(),
      actualizadoEn: new Date(),
    })
    .where(eq(configuracion.empresaId, usuario.empresaId));
  await db.update(empresas).set({ nombre: datos.nombre }).where(eq(empresas.id, usuario.empresaId));
  await avisarAlEquipo(`Cuenta nueva en el CRM: ${datos.nombre}. ${resumenInstalacion(datos)}`);
  // Sus agentes de voz y de texto en Dapta. Se piden al final, con el alta ya guardada: si el backend avisa enseguida que
  // están listos, ese aviso no se pisa. No espera el resultado: si falla, la empresa entra igual y puede reintentar.
  if (alta.agentes?.estado !== "pendiente") return { ok: true, nombre: datos.nombre }; // ya los tiene, o los reintenta con su botón
  const pedidos = await pedirAgentes({ cuentaId: usuario.empresaId, nombre: datos.nombre, sitio: datos.sitio, ciudad: datos.ciudad });
  if (!pedidos) {
    const actual = await altaDe(usuario.empresaId);
    // Con fecha 0 el botón «Volver a intentar» sirve de inmediato: el pedido no llegó a salir.
    if (actual.agentes?.estado === "pendiente") await guardarAlta(usuario.empresaId, conPaso(actual, "agentes", "error", new Date(0), "No se pudieron pedir."));
  }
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
