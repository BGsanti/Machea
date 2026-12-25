import { and, count, eq, isNull } from "drizzle-orm";
import { bd } from "@/db/cliente";
import { candidatos, empresas } from "@/db/esquema";

/**
 * La prueba gratis de los pilotos: hasta 30 leads y 25 días, lo que ocurra primero (reunión del 22-dic-2026).
 * Los límites se guardan en la empresa (`prueba_leads_max`, `prueba_vence_en`); null en los dos es una empresa sin prueba
 * (cliente de pago o cuenta del equipo) y nada se topa. Para pasar un piloto a un plan:
 *   update crm.empresas set prueba_leads_max = null, prueba_vence_en = null where id = '<empresa>';
 * Los contactos que se traen de otro CRM o de un archivo viejo (`migrado_de`) no gastan esos 30: solo cuentan los leads nuevos.
 */
export const LEADS_DE_PRUEBA = 30;
export const DIAS_DE_PRUEBA = 25;

const DIA_MS = 86_400_000;

export type MotivoCierre = "leads" | "vencida";

export interface EstadoPrueba {
  enPrueba: boolean;
  leadsMax: number | null;
  leadsUsados: number;
  venceEn: Date | null;
  /** Días que quedan (redondeado hacia arriba; 0 si ya venció). Null si no vence. */
  diasRestantes: number | null;
  /** Por qué ya no admite leads nuevos; null mientras siga abierta. */
  motivoCierre: MotivoCierre | null;
}

/** Cuándo vence una prueba que empieza en `desde`. */
export function fechaDeVencimiento(desde: Date): Date {
  return new Date(desde.getTime() + DIAS_DE_PRUEBA * DIA_MS);
}

/** Función pura (sin base de datos): con los límites de la empresa y lo gastado, en qué punto va la prueba. */
export function evaluarPrueba(e: { leadsMax: number | null; venceEn: Date | null; leadsUsados: number; ahora: Date }): EstadoPrueba {
  const enPrueba = e.leadsMax !== null || e.venceEn !== null;
  const diasRestantes = e.venceEn ? Math.max(0, Math.ceil((e.venceEn.getTime() - e.ahora.getTime()) / DIA_MS)) : null;
  let motivoCierre: MotivoCierre | null = null;
  if (e.venceEn && e.ahora.getTime() >= e.venceEn.getTime()) motivoCierre = "vencida";
  else if (e.leadsMax !== null && e.leadsUsados >= e.leadsMax) motivoCierre = "leads";
  return { enPrueba, leadsMax: e.leadsMax, leadsUsados: e.leadsUsados, venceEn: e.venceEn, diasRestantes, motivoCierre };
}

/** Lo que se le dice a la persona cuando la prueba ya no admite leads nuevos. */
export function mensajeDeCierre(estado: EstadoPrueba): string {
  if (estado.motivoCierre === "vencida") return `Tu prueba gratis de ${DIAS_DE_PRUEBA} días terminó. Escríbenos a Machea para pasar a un plan y seguir recibiendo leads.`;
  return `Tu prueba gratis llegó a sus ${estado.leadsMax ?? LEADS_DE_PRUEBA} leads. Escríbenos a Machea para pasar a un plan y seguir recibiendo leads.`;
}

export class ErrorPrueba extends Error {
  constructor(public estado: EstadoPrueba) {
    super(mensajeDeCierre(estado));
    this.name = "ErrorPrueba";
  }
}

export function esErrorPrueba(e: unknown): e is ErrorPrueba {
  return e instanceof Error && e.name === "ErrorPrueba";
}

/** En qué punto va la prueba de la empresa. Una consulta a la empresa y, solo si tiene tope de leads, una cuenta de sus leads nuevos. */
export async function estadoDePrueba(empresaId: string, ahora: Date = new Date()): Promise<EstadoPrueba> {
  const db = await bd();
  const [fila] = await db
    .select({ leadsMax: empresas.pruebaLeadsMax, venceEn: empresas.pruebaVenceEn })
    .from(empresas)
    .where(eq(empresas.id, empresaId))
    .limit(1);
  const leadsMax = fila?.leadsMax ?? null;
  const venceEn = fila?.venceEn ?? null;
  let leadsUsados = 0;
  if (leadsMax !== null) {
    const [c] = await db.select({ n: count() }).from(candidatos).where(and(eq(candidatos.empresaId, empresaId), isNull(candidatos.migradoDe)));
    leadsUsados = Number(c?.n ?? 0);
  }
  return evaluarPrueba({ leadsMax, venceEn, leadsUsados, ahora });
}

/**
 * Lanza `ErrorPrueba` si la empresa ya no puede recibir un lead más. Se llama antes de crear cada lead. Uno `migrado` entra aunque
 * se hayan gastado los 30, pero no con la prueba vencida.
 */
export async function exigirCupoDeLeads(empresaId: string, migrado = false): Promise<void> {
  const estado = await estadoDePrueba(empresaId);
  if (estado.motivoCierre === "vencida" || (estado.motivoCierre && !migrado)) throw new ErrorPrueba(estado);
}

/** Pone los límites de la prueba a una empresa recién creada. */
export async function iniciarPrueba(empresaId: string, desde: Date = new Date()): Promise<void> {
  const db = await bd();
  await db
    .update(empresas)
    .set({ pruebaLeadsMax: LEADS_DE_PRUEBA, pruebaVenceEn: fechaDeVencimiento(desde) })
    .where(eq(empresas.id, empresaId));
}
