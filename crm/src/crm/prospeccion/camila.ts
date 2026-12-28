import { createHash } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import type { bd } from "@/db/cliente";
import { configuracion, prospectoContactos, prospectos } from "@/db/esquema";
import { fechaLocal } from "../fechas";
import { bloquearLeads } from "./registro";
import { diaHabil, PASOS, type Estado, type Responsables, type Resultado } from "./secuencia";

/**
 * Prospección ↔ Camila. La cola de llamadas vive en la base de Machea (public.prospectos): aquí se pone y se saca con las
 * funciones de supabase/migrations/20261228190000_prospeccion_camila.sql, en la misma transacción que el contacto. Lo que pasa en
 * cada llamada vuelve por la bandeja (servidor/ingesta.ts) y se anota en la empresa.
 */

type Bd = Pick<Awaited<ReturnType<typeof bd>>, "select" | "insert" | "update" | "execute">;
export type Prospecto = typeof prospectos.$inferSelect;
export type EnCola = "en_cola" | "llamando" | "excluido" | "ya_hablo" | "agotado" | "sin_telefono" | "sin_permiso" | "sin_conexion";

/** A cuál número llama: un celular si hay (a un fijo casi nunca contesta quien decide). Solo teléfonos de la empresa. */
export const telefonoDeCamila = (telefonos: string[]): string | null => telefonos.find((t) => t.startsWith("3")) ?? telefonos[0] ?? null;

let conectada = false;
/** Si la base ya tiene la cola (en un CRM local, sin la base de Machea, no la tiene). */
export async function camilaConectada(db: Bd): Promise<boolean> {
  if (!conectada) conectada = (await db.execute<{ si: boolean }>(sql`select to_regprocedure('crm.camila_encolar(uuid,uuid,text,date)') is not null as si`)).rows[0]?.si === true;
  return conectada;
}

export async function encolar(db: Bd, empresaId: string, p: Pick<Prospecto, "id" | "telefonos">, fecha: string): Promise<EnCola> {
  if (!(await camilaConectada(db))) return "sin_conexion";
  const telefono = telefonoDeCamila(p.telefonos);
  if (!telefono) return "sin_telefono";
  return (await db.execute<{ r: EnCola }>(sql`select crm.camila_encolar(${empresaId}::uuid, ${p.id}::uuid, ${telefono}, ${fecha}::date) as r`)).rows[0]!.r;
}

const lista = (telefonos: string[]) => sql`array(select jsonb_array_elements_text(${JSON.stringify(telefonos)}::jsonb))`;

/** Saca de la cola. `excluir`: además, ningún agente los vuelve a contactar. Devuelve los que quedaron excluidos ahora. */
export async function sacarDeLaCola(db: Bd, empresaId: string, telefonos: string[], excluir = false): Promise<string[]> {
  if (!telefonos.length || !(await camilaConectada(db))) return [];
  const r = await db.execute<{ r: string[] }>(sql`select to_jsonb(crm.camila_sacar(${empresaId}::uuid, ${lista(telefonos)}, ${excluir})) as r`);
  return r.rows[0]?.r ?? [];
}

export async function reincluir(db: Bd, empresaId: string, telefonos: string[]): Promise<void> {
  if (telefonos.length && (await camilaConectada(db))) await db.execute(sql`select crm.camila_reincluir(${empresaId}::uuid, ${lista(telefonos)})`);
}

/** Quién lleva cada canal en esta empresa. */
export async function responsablesDe(db: Pick<Bd, "select">, empresaId: string): Promise<Responsables> {
  const [c] = await db.select({ r: configuracion.prospeccion }).from(configuracion).where(eq(configuracion.empresaId, empresaId));
  return c?.r ?? {};
}

// ---------------------------------------------------------------------------
// Lo que vuelve de sus llamadas
// ---------------------------------------------------------------------------

type Datos = Record<string, unknown>;
const cierto = (v: unknown) => v === true || String(v).toLowerCase() === "true";

/** La empresa de Prospección que tiene ese teléfono. */
export async function prospectoDeTelefono(db: Pick<Bd, "select">, empresaId: string, digitos: string): Promise<Prospecto | null> {
  const [p] = await db
    .select()
    .from(prospectos)
    .where(and(eq(prospectos.empresaId, empresaId), sql`${prospectos.telefonos} @> ${JSON.stringify([digitos])}::jsonb`))
    .limit(1);
  return p ?? null;
}

/** Qué pasó en la llamada. Las mismas reglas de `procesar_resultado` en backend/api/captacion.py. */
export function resultadoDeLlamada(d: Datos): Resultado {
  const a = (d.analisis && typeof d.analisis === "object" ? d.analisis : {}) as Datos;
  if (cierto(a.no_contactar)) return "no_contactar";
  if (cierto(a.demo_agendada)) return "demo";
  if (d.sin_contacto === true) return "no_contesto";
  if (String(a.interes ?? "").toLowerCase() === "bajo" || ["no_interesado", "ya_tiene_solucion"].includes(String(a.motivo_no_demo ?? "").toLowerCase())) return "no_interesa";
  return "respondio";
}

/** La llamada queda en el historial de la empresa, una sola vez aunque la bandeja la repita. */
export async function anotarLlamada(db: Bd, p: Prospecto, d: Datos, callId: string): Promise<void> {
  const h = createHash("sha256").update(`${p.id}:${callId}`).digest("hex");
  const id = `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
  const nota = typeof d.resumen === "string" ? d.resumen.trim().slice(0, 1500) || null : null;
  const r = await db.insert(prospectoContactos).values({ id, empresaId: p.empresaId, prospectoId: p.id, canal: "llamada", resultado: resultadoDeLlamada(d), nota }).onConflictDoNothing().returning({ id: prospectoContactos.id });
  if (r.length) await db.update(prospectos).set({ ultimoContactoEn: new Date() }).where(eq(prospectos.id, p.id));
}

/** Cómo queda la empresa según la cola de Camila. Devuelve true si hay interés: entonces pasa a Leads. */
export async function aplicarEstadoDeCamila(db: Bd, p: Prospecto, d: Datos): Promise<boolean> {
  const cambiar = (v: Partial<typeof prospectos.$inferInsert>) => db.update(prospectos).set({ ...v, actualizadoEn: new Date() }).where(eq(prospectos.id, p.id));
  const estado = String(d.estado ?? "");
  switch (estado) {
    case "no_contactar":
      if (!p.noContactar) {
        await cambiar({ estado: "no_interesa", noContactar: true, proximoEn: null, conCamilaEn: null });
        await bloquearLeads(db, p.empresaId, p);
      }
      return false;
    case "calificado":
    case "demo_agendada": {
      if (p.noContactar) return false;
      const nuevo: Estado = estado === "calificado" ? "respondio" : "demo";
      // Lo que el equipo ya avanzó a mano no se devuelve.
      if (p.estado !== "demo" && p.estado !== nuevo && (p.estado !== "no_interesa" || nuevo === "demo")) await cambiar({ estado: nuevo, proximoEn: nuevo === "demo" ? null : diaHabil(fechaLocal()), conCamilaEn: null });
      return true;
    }
  }
  if (!p.conCamilaEn) return false;
  if (estado === "no_interesado") await cambiar({ estado: "no_interesa", proximoEn: null, conCamilaEn: null });
  else if (estado === "sin_respuesta" || estado === "numero_invalido") await cambiar({ estado: "sin_respuesta", paso: PASOS.length, proximoEn: null, conCamilaEn: null });
  else if (estado === "en_cola" && typeof d.proximo_intento === "string") {
    const cuando = new Date(d.proximo_intento);
    if (!Number.isNaN(cuando.getTime()) && fechaLocal(cuando) !== p.proximoEn) await cambiar({ proximoEn: fechaLocal(cuando) });
  }
  return false;
}
