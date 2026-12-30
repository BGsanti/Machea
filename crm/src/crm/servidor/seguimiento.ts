"use server";

import { revalidatePath } from "next/cache";
import { requerirPermiso, requerirUsuario } from "@/auth/sesion";
import { leerEstadoLista } from "../parametros";
import { obtenerObjeto } from "../objetos";
import { FILTROS_RAPIDOS, type Ocupado, type PasoLead } from "../seguimiento";
import type { EstadoAccion } from "./acciones";
import { textoDeError } from "./errores";
import {
  agendar,
  anotarResultado,
  buscarPersonas,
  crearLead,
  deshacerResultado,
  mover,
  ocupadasEl,
  opcionesDe,
  programarPaso,
  proximosPasos,
  type CampoFiltro,
  type CitaAgendada,
  type ConQuien,
  type DatosCita,
  type DatosLead,
  type DeshacerResultado,
  type OpcionFiltro,
  type ResultadoCita,
} from "./seguimiento-datos";

/** Las acciones del seguimiento. Cada una revisa el permiso; las reglas y la empresa van en seguimiento-datos.ts. */

export async function buscarConQuien(q: string): Promise<ConQuien[]> {
  const u = await requerirUsuario();
  return buscarPersonas(String(q ?? ""), u);
}

export async function horasOcupadas(dia: string, atiendeId?: string | null): Promise<Ocupado[]> {
  const u = await requerirUsuario();
  return ocupadasEl(String(dia ?? ""), atiendeId ?? null, u);
}

export async function agendarCita(d: DatosCita): Promise<CitaAgendada> {
  const u = await requerirPermiso("escribir");
  try {
    const r = await agendar({ ...d, inicio: String(d?.inicio ?? ""), tipo: String(d?.tipo ?? "") }, u);
    if (r.ok) revalidatePath("/", "layout");
    return r;
  } catch (e) {
    return { ok: false, mensaje: textoDeError(e) };
  }
}

export async function moverCita(id: string, inicio: string, minutos: number, aunqueSeCruce = false): Promise<EstadoAccion & { cruce?: boolean }> {
  const u = await requerirPermiso("escribir");
  try {
    const r = await mover(String(id), String(inicio), Number(minutos), aunqueSeCruce === true, u);
    if (r.ok) revalidatePath("/", "layout");
    return r;
  } catch (e) {
    return { ok: false, mensaje: textoDeError(e) };
  }
}

export type LeadRapido = { ok: true; id: string; nombre: string } | { ok: false; mensaje: string; campo?: string; existe?: { id: string; nombre: string } };

export async function crearLeadRapido(d: DatosLead): Promise<LeadRapido> {
  const u = await requerirPermiso("escribir");
  try {
    const r = await crearLead(d ?? { nombre: "" }, u);
    if ("error" in r) return { ok: false, mensaje: r.error, campo: r.campo };
    if ("existe" in r) return { ok: false, mensaje: `${r.existe.nombre} ya está en tus leads.`, campo: "telefono", existe: r.existe };
    revalidatePath("/", "layout");
    return { ok: true, id: r.id, nombre: r.nombre };
  } catch (e) {
    return { ok: false, mensaje: textoDeError(e) };
  }
}

export async function programarSeguimiento(leadId: string, fecha: string, asunto?: string | null): Promise<EstadoAccion> {
  const u = await requerirPermiso("escribir");
  try {
    await programarPaso(String(leadId), String(fecha), typeof asunto === "string" ? asunto : null, u);
    revalidatePath("/", "layout");
    return { ok: true };
  } catch (e) {
    return { ok: false, mensaje: textoDeError(e) };
  }
}

export async function comoSalioLaCita(eventoId: string, resultado: ResultadoCita): Promise<EstadoAccion & { deshacer?: DeshacerResultado }> {
  const u = await requerirPermiso("escribir");
  if (resultado !== "asistio" && resultado !== "no_asistio") return { ok: false, mensaje: "Elige si asistió o no." };
  try {
    const deshacer = await anotarResultado(String(eventoId), resultado, u);
    revalidatePath("/", "layout");
    return { ok: true, deshacer };
  } catch (e) {
    return { ok: false, mensaje: textoDeError(e) };
  }
}

export async function deshacerComoSalio(d: DeshacerResultado): Promise<EstadoAccion> {
  const u = await requerirPermiso("escribir");
  try {
    await deshacerResultado(d, u);
    revalidatePath("/", "layout");
    return { ok: true, mensaje: "Listo, quedó como estaba." };
  } catch (e) {
    return { ok: false, mensaje: textoDeError(e) };
  }
}

/** Lo que sigue con un lead: lo pide la vista rápida al abrirse y después de cada cambio. */
export async function pasoDeLead(id: string): Promise<PasoLead | null> {
  await requerirUsuario();
  return /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id) ? ((await proximosPasos([id]))[id] ?? null) : null;
}

export async function opcionesDeFiltro(campo: string, estado: { vista: string; q: string; f: string }): Promise<OpcionFiltro[]> {
  const u = await requerirUsuario();
  if (!FILTROS_RAPIDOS.some((x) => x.campo === campo)) return [];
  const limpio = leerEstadoLista(obtenerObjeto("candidatos")!, { vista: estado.vista, q: estado.q, f: estado.f });
  return opcionesDe(campo as CampoFiltro, limpio, u.id);
}
