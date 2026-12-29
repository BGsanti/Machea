"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { bd } from "@/db/cliente";
import { empresas } from "@/db/esquema";
import type { EstadoAccion } from "../servidor/acciones";
import { textoDeError } from "../servidor/errores";
import { exigirMachea } from "./permiso";
import { PLANES, type PlanId } from "./tarifas";

const Entrada = z.object({
  empresaId: z.uuid(),
  plan: z.enum(Object.keys(PLANES) as [PlanId, ...PlanId[]]).nullable(),
  creditosMes: z.number().int().min(0).max(100_000_000).nullable(),
});

/** Le pone plan y tope a un cliente. Solo el dueño de la cuenta de Machea. */
export async function asignarPlan(entrada: z.input<typeof Entrada>): Promise<EstadoAccion> {
  try {
    await exigirMachea();
    const d = Entrada.safeParse(entrada);
    if (!d.success) return { ok: false, mensaje: "Revisa el plan y los créditos: deben ser un número entero, sin letras." };
    const db = await bd();
    const r = await db.update(empresas).set({ plan: d.data.plan, creditosMes: d.data.creditosMes }).where(eq(empresas.id, d.data.empresaId)).returning({ nombre: empresas.nombre });
    if (!r[0]) return { ok: false, mensaje: "Esa empresa ya no existe." };
    revalidatePath("/", "layout");
    return { ok: true, mensaje: `Listo: quedó guardado el plan de ${r[0].nombre}.` };
  } catch (e) {
    return { ok: false, mensaje: textoDeError(e) };
  }
}
