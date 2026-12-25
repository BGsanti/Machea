"use server";

import { headers } from "next/headers";
import { bd } from "@/db/cliente";
import { conEmpresa } from "@/db/contexto";
import { enviosFormulario } from "@/db/esquema";
import { avisarAdminsDelLead, guardarLead } from "./lead";
import { llamadaDesdeFormulario } from "../quiz/match";
import { limpiarAtribucion, type Atribucion } from "../meta/tipos";
import { contarEnvios, edadDelToken, formularioPorSlug, huellaDe, ipDelVisitante, type FormularioPublico } from "./datos";
import { validarEnvio, type EnvioValido } from "./validar";

export interface ResultadoEnvio {
  ok: boolean;
  mensaje?: string;
  errores?: Record<string, string>;
}

const HORA = 3_600_000;
const POR_IP_POR_HORA = 6;
const POR_FORMULARIO_POR_DIA = 400;

/**
 * Recibe lo que una persona llenó en la página pública de un formulario y lo convierte en un lead de la empresa dueña.
 * Se defiende de lo que pueda mandar cualquiera: valida todo contra la configuración guardada, rechaza robots
 * (campo trampa y envío demasiado rápido), limita los envíos por persona y por formulario, y exige la autorización de datos.
 */
export async function enviarFormulario(
  slug: string,
  token: string,
  valores: Record<string, string>,
  autoriza: boolean,
  trampa: string,
  /** De dónde vino la visita (src/crm/canales/visita.ts). Es del navegador: se limpia y nunca decide si el lead entra. */
  visita?: unknown,
): Promise<ResultadoEnvio> {
  // Un robot llena el campo escondido: se le responde que todo salió bien y no se guarda nada.
  if (trampa) return { ok: true };

  const edad = edadDelToken(slug, token);
  if (edad === null || edad > 6 * HORA) return { ok: false, mensaje: "La página estuvo abierta mucho tiempo. Recárguela e inténtalo de nuevo." };
  if (edad < 2500) return { ok: false, mensaje: "Un momento: revisa tus respuestas y envía de nuevo." };

  const form = await formularioPorSlug(slug);
  if (!form || form.estado !== "activo") return { ok: false, mensaje: "Este formulario no está disponible." };

  const ip = await ipDelVisitante();
  const ipHash = huellaDe(ip);
  const ahora = Date.now();
  if ((await contarEnvios(form.id, new Date(ahora - HORA), ipHash)) >= POR_IP_POR_HORA) return { ok: false, mensaje: "Ya enviaste varias solicitudes. Intenta de nuevo más tarde." };
  if ((await contarEnvios(form.id, new Date(ahora - 24 * HORA))) >= POR_FORMULARIO_POR_DIA) return { ok: false, mensaje: "Estamos recibiendo muchas solicitudes. Intenta de nuevo en unas horas." };

  const r = validarEnvio(form.config, valores, autoriza);
  if (r.errores) return { ok: false, mensaje: "Revisa las preguntas marcadas.", errores: r.errores };

  const atribucion = limpiarAtribucion({ ...(visita && typeof visita === "object" ? visita : {}), agente: (await headers()).get("user-agent") });
  try {
    await conEmpresa(form.empresaId, () => registrar(form, r.envio, ipHash, autoriza, atribucion, ip));
  } catch (e) {
    console.error("[formularios] no se pudo guardar un envío:", e);
    return { ok: false, mensaje: "No pudimos guardar tus datos. Intenta de nuevo en un momento." };
  }
  // La casilla "Quiero que me llamen ahora" (página de un proyecto): Manuela llama. Un fallo no deshace el lead.
  await llamadaDesdeFormulario(form.empresaId, r.envio, ip);
  return { ok: true };
}

async function registrar(form: FormularioPublico, envio: EnvioValido, ipHash: string, autoriza: boolean, atribucion: Atribucion, ip: string): Promise<string> {
  const db = await bd();
  const { candidatoId, nuevo } = await guardarLead(form.empresaId, envio, form.nombre, { entrada: "formulario", atribucion, ip });
  await db.insert(enviosFormulario).values({
    empresaId: form.empresaId,
    formularioId: form.id,
    candidatoId,
    respuestas: envio.respuestas,
    consentimiento: autoriza ? { version: form.config.consentimiento.version, texto: form.config.consentimiento.texto, aceptadaEn: new Date().toISOString() } : null,
    ipHash,
  });
  await avisarAdminsDelLead(form.empresaId, envio, form.nombre, candidatoId, nuevo);
  return candidatoId;
}
