import { and, desc, eq, isNotNull, isNull, lt, gte } from "drizzle-orm";
import { bd } from "@/db/cliente";
import { empresaActual } from "@/db/empresa";
import { contratos, empresas } from "@/db/esquema";
import { exigirMachea } from "../creditos/permiso";
import { huellaDocumento } from "./firma";

export type Contrato = typeof contratos.$inferSelect;
export type ContratoFirmado = Contrato & { firmadoEn: Date; huella: string; ip: string; navegador: string };

const firmado = (c: Contrato | undefined): ContratoFirmado | null => (c?.firmadoEn && c.huella ? (c as ContratoFirmado) : null);

/** El contrato firmado más reciente de la empresa actual. */
export async function contratoFirmado(): Promise<ContratoFirmado | null> {
  const db = await bd();
  const [c] = await db.select().from(contratos).where(and(eq(contratos.empresaId, await empresaActual()), isNotNull(contratos.firmadoEn))).orderBy(desc(contratos.firmadoEn)).limit(1);
  return firmado(c);
}

/** Uno firmado, por id: el de la propia empresa o, si `machea`, el de cualquiera (con su permiso comprobado aquí). */
export async function contratoPorId(id: string, machea = false): Promise<ContratoFirmado | null> {
  if (machea) await exigirMachea();
  const db = await bd();
  const [c] = await db
    .select()
    .from(contratos)
    .where(and(eq(contratos.id, id), isNotNull(contratos.firmadoEn), ...(machea ? [] : [eq(contratos.empresaId, await empresaActual())])))
    .limit(1);
  return firmado(c);
}

/** ¿Sigue igual a como se firmó? */
export const integro = (c: ContratoFirmado): boolean => c.usuarioId !== null && huellaDocumento({ ...c, usuarioId: c.usuarioId }) === c.huella;

/** Solo Machea: qué empresas ya firmaron. */
export async function firmados() {
  await exigirMachea();
  const db = await bd();
  return db
    .select({ id: contratos.id, empresa: empresas.nombre, razonSocial: contratos.razonSocial, version: contratos.version, firmadoEn: contratos.firmadoEn })
    .from(contratos)
    .innerJoin(empresas, eq(empresas.id, contratos.empresaId))
    .where(isNotNull(contratos.firmadoEn))
    .orderBy(desc(contratos.firmadoEn))
    .limit(200);
}

/** Los intentos sin terminar de la última hora (para el límite de envíos). De paso borra los de más de un día: traen datos personales. */
export async function intentosRecientes(empresaId: string, ahora: Date): Promise<Contrato[]> {
  const db = await bd();
  await db.delete(contratos).where(and(eq(contratos.empresaId, empresaId), isNull(contratos.firmadoEn), lt(contratos.creadoEn, new Date(ahora.getTime() - 86_400_000))));
  return db
    .select()
    .from(contratos)
    .where(and(eq(contratos.empresaId, empresaId), isNull(contratos.firmadoEn), gte(contratos.creadoEn, new Date(ahora.getTime() - 3_600_000))))
    .orderBy(desc(contratos.creadoEn));
}
