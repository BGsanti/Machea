"use server";

import { revalidatePath } from "next/cache";
import { requerirPermiso, requerirUsuario } from "@/auth/sesion";
import { colaDe, DECISIONES, esPlazo, type Cola, type Decision } from "../calificacion";
import { perfilDe } from "../perfiles";
import type { EstadoAccion } from "./acciones";
import { aplicarDecision, resumenCalificacion, revertirDecision, siguientesPorCalificar, type Deshacer, type LeadPorCalificar, type ResumenCalificacion } from "./calificacion-datos";
import { obtenerConfiguracion } from "./consultas";
import { textoDeError } from "./errores";
import { obtener } from "./repositorio";

export interface ResultadoCalificar extends EstadoAccion {
  deshacer?: Deshacer;
}

const MENSAJE: Record<Decision, string> = {
  si: "calificó",
  no: "no califica",
  seguimiento: "queda para más adelante",
  no_contesto: "no contestó: vuelve mañana",
};

export interface ExtraDecision {
  motivo?: string | null;
  nota?: string | null;
  dias?: number;
}

const limpio = (x: ExtraDecision): ExtraDecision => ({
  motivo: typeof x.motivo === "string" ? x.motivo.slice(0, 40) : null,
  nota: typeof x.nota === "string" ? x.nota : null,
  dias: esPlazo(x.dias) ? x.dias : 3,
});

export async function calificarLead(id: string, decision: Decision, extra: ExtraDecision = {}): Promise<ResultadoCalificar> {
  const usuario = await requerirPermiso("escribir");
  if (!DECISIONES.includes(decision)) return { ok: false, mensaje: "Decisión no válida." };
  try {
    const deEmpresas = perfilDe((await obtenerConfiguracion()).perfil).id === "machea";
    const deshacer = await aplicarDecision(id, decision, { ...limpio(extra), deEmpresas }, usuario.id);
    revalidatePath("/", "layout");
    return { ok: true, mensaje: MENSAJE[decision], deshacer };
  } catch (e) {
    return { ok: false, mensaje: textoDeError(e) };
  }
}

export async function deshacerCalificacion(d: Deshacer): Promise<EstadoAccion> {
  const usuario = await requerirPermiso("escribir");
  try {
    await revertirDecision(d, usuario.id);
    revalidatePath("/", "layout");
    return { ok: true, mensaje: "Listo, quedó como estaba." };
  } catch (e) {
    return { ok: false, mensaje: textoDeError(e) };
  }
}

/** La misma decisión para varios leads marcados en la lista. Una página de la lista como mucho. */
export async function calificarVarios(ids: string[], decision: Decision, extra: ExtraDecision = {}): Promise<EstadoAccion & { deshacer?: Deshacer[] }> {
  const usuario = await requerirPermiso("escribir");
  if (!DECISIONES.includes(decision) || !Array.isArray(ids) || ids.length === 0) return { ok: false, mensaje: "Marca al menos un lead." };
  if (ids.length > 50) return { ok: false, mensaje: "Califica máximo 50 leads a la vez." };
  const deEmpresas = perfilDe((await obtenerConfiguracion()).perfil).id === "machea";
  const hechos: Deshacer[] = [];
  let fallos = 0;
  let ultimo = "";
  // De a cinco: cada uno puede avisarle a Meta y no conviene ni esperar uno por uno ni lanzarlos todos juntos.
  for (let i = 0; i < ids.length; i += 5) {
    const lote = await Promise.allSettled(ids.slice(i, i + 5).map((id) => aplicarDecision(id, decision, { ...limpio(extra), deEmpresas }, usuario.id)));
    for (const r of lote) {
      if (r.status === "fulfilled") hechos.push(r.value);
      else {
        fallos++;
        ultimo = textoDeError(r.reason);
      }
    }
  }
  revalidatePath("/", "layout");
  if (hechos.length === 0) return { ok: false, mensaje: ultimo || "No se pudo calificar." };
  const n = `${hechos.length} lead${hechos.length === 1 ? "" : "s"}`;
  const texto = decision === "si" ? `${n}: sí califica${hechos.length === 1 ? "" : "n"}` : decision === "no" ? `${n}: no califica${hechos.length === 1 ? "" : "n"}` : `${n} para más adelante`;
  return { ok: true, mensaje: fallos ? `${texto}. ${fallos} no se pudo cambiar: ${ultimo}` : `${texto}.`, deshacer: hechos };
}

export async function deshacerVarios(lista: Deshacer[]): Promise<EstadoAccion> {
  const usuario = await requerirPermiso("escribir");
  let fallos = 0;
  for (const d of (Array.isArray(lista) ? lista : []).slice(0, 50)) await revertirDecision(d, usuario.id).catch(() => fallos++);
  revalidatePath("/", "layout");
  return fallos ? { ok: false, mensaje: `${fallos} no se pudieron devolver.` } : { ok: true, mensaje: "Listo, quedaron como estaban." };
}

export async function masPorCalificar(cola: Cola, excluir: string[]): Promise<LeadPorCalificar[]> {
  await requerirPermiso("escribir");
  return siguientesPorCalificar(colaDe(cola), Array.isArray(excluir) ? excluir : []);
}

/** Lo que muestra el panel lateral sobre la decisión. Solo si la persona puede ver ese lead. */
export async function calificacionDeLead(id: string): Promise<(ResumenCalificacion & { estado: string }) | null> {
  await requerirUsuario();
  const lead = await obtener("candidatos", id);
  return lead ? { ...(await resumenCalificacion(id)), estado: String(lead.estado) } : null;
}
