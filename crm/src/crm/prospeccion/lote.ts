import { and, asc, eq, inArray, isNotNull, sql } from "drizzle-orm";
import type { bd } from "@/db/cliente";
import type { Usuario } from "@/db/contexto";
import { prospectos } from "@/db/esquema";
import { encolar, sacarDeLaCola } from "./camila";
import { mediosDe } from "./datos";
import { PASOS, repartirDias, type Paso } from "./secuencia";

type Bd = Awaited<ReturnType<typeof bd>>;

/** Con el que se reparten los días: primero las de más prioridad. */
export const PRIMERO_LAS_MEJORES = [asc(prospectos.prioridad), sql`${prospectos.puntaje} desc nulls last`, asc(prospectos.nombre)];

/** Pone en la agenda de `quien` las que se pueden contactar por ese canal. Si alguna estaba con Camila, sale de su cola. Devuelve cuántas. */
export async function programarCanal(db: Bd, u: Usuario, ids: string[], { canal, quien, porDia, desde }: { canal: Paso["canal"]; quien: string; porDia: number; desde: string }): Promise<number> {
  const paso = PASOS.findIndex((x) => x.canal === canal);
  return db.transaction(async (tx) => {
    const filas = await tx.select().from(prospectos).where(and(inArray(prospectos.id, ids), eq(prospectos.empresaId, u.empresaId), eq(prospectos.noContactar, false), inArray(prospectos.estado, ["sin_empezar", "en_secuencia", "sin_respuesta"]))).orderBy(...PRIMERO_LAS_MEJORES).for("update");
    const medios = await mediosDe(tx, filas);
    const van = filas.filter((p) => medios.get(p.id)![canal]);
    const dias = repartirDias(van.length, porDia, desde);
    for (const [i, p] of van.entries()) await tx.update(prospectos).set({ propietarioId: quien, paso, proximoEn: dias[i]!, conCamilaEn: null, ...(p.estado === "sin_respuesta" ? { estado: "en_secuencia" } : {}), actualizadoEn: new Date() }).where(eq(prospectos.id, p.id));
    await sacarDeLaCola(tx, u.empresaId, van.filter((p) => p.conCamilaEn).flatMap((p) => p.telefonos));
    return van.length;
  });
}

/** Cambia la fecha de las que ya están programadas, también en la cola de Camila. Devuelve el día de cada una. */
export async function moverLote(db: Bd, u: Usuario, ids: string[], { porDia, desde }: { porDia: number; desde: string }): Promise<string[]> {
  return db.transaction(async (tx) => {
    const filas = await tx.select().from(prospectos).where(and(inArray(prospectos.id, ids), eq(prospectos.empresaId, u.empresaId), eq(prospectos.noContactar, false), isNotNull(prospectos.proximoEn), inArray(prospectos.estado, ["sin_empezar", "en_secuencia", "respondio"]))).orderBy(...PRIMERO_LAS_MEJORES).for("update");
    const dias = repartirDias(filas.length, porDia, desde);
    for (const [i, p] of filas.entries()) {
      await tx.update(prospectos).set({ proximoEn: dias[i]!, actualizadoEn: new Date() }).where(eq(prospectos.id, p.id));
      if (p.conCamilaEn) await encolar(tx, u.empresaId, p, dias[i]!);
    }
    return dias;
  });
}
