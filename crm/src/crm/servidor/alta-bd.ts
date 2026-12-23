import { eq } from "drizzle-orm";
import { bd } from "@/db/cliente";
import { configuracion } from "@/db/esquema";
import { conPaso, leerAlta, type Alta, type EstadoPaso, type PasoAlta } from "../alta/pasos";

/** El estado de alta de una empresa, leído de `configuracion.onboarding.alta`. Vacío si todavía no terminó la bienvenida. */
export async function altaDe(empresaId: string): Promise<Alta> {
  const db = await bd();
  const [f] = await db.select({ onboarding: configuracion.onboarding }).from(configuracion).where(eq(configuracion.empresaId, empresaId)).limit(1);
  return leerAlta(f?.onboarding);
}

/** Guarda el alta sin tocar el resto de lo que contó la empresa en su bienvenida. false si la empresa no tiene configuración. */
export async function guardarAlta(empresaId: string, alta: Alta): Promise<boolean> {
  const db = await bd();
  const [f] = await db.select({ onboarding: configuracion.onboarding }).from(configuracion).where(eq(configuracion.empresaId, empresaId)).limit(1);
  if (!f) return false;
  const previo = f.onboarding && typeof f.onboarding === "object" ? f.onboarding : {};
  await db
    .update(configuracion)
    .set({ onboarding: { ...previo, alta }, actualizadoEn: new Date() })
    .where(eq(configuracion.empresaId, empresaId));
  return true;
}

/** Lo que hace Machea: cambia un paso de una empresa (por la ruta protegida con secreto). false si la empresa no existe. */
export async function cambiarPasoDeEmpresa(empresaId: string, paso: PasoAlta, estado: EstadoPaso, nota?: string): Promise<boolean> {
  const alta = await altaDe(empresaId);
  return guardarAlta(empresaId, conPaso(alta, paso, estado, new Date(), nota));
}

/** El nombre de la empresa, para los avisos al equipo. Vacío si no se encuentra. */
export async function nombreDeLaEmpresa(empresaId: string): Promise<string> {
  const db = await bd();
  const [f] = await db.select({ nombre: configuracion.nombreEmpresa }).from(configuracion).where(eq(configuracion.empresaId, empresaId)).limit(1);
  return f?.nombre ?? "";
}
