import { and, asc, eq, ne, sql } from "drizzle-orm";
import { bd } from "@/db/cliente";
import { candidatos, conexionesExternas, type ConteoConexion } from "@/db/esquema";
import { cifrar, hayClaveDeCifrado } from "../meta/cifrado";
import { ADAPTADORES, type Claves } from "./adaptadores";
import { crearPedir, esErrorExterno } from "./pedir";
import { proveedorDe, TEXTO_AUTORIZACION } from "./proveedores";
import { limpiarContacto, type ConexionExterna } from "./sincronizar";

/** Conectar, ver y quitar los CRMs de una empresa. Las claves entran, se prueban y se guardan cifradas; nunca salen. */
export interface ConexionVisible {
  id: string;
  proveedor: string;
  estado: ConexionExterna["estado"];
  alDia: boolean;
  aMedias: boolean;
  enCurso: ConteoConexion | null;
  total: number | null;
  ultimoResultado: ConteoConexion | null;
  ultimaEn: string | null;
  ultimoError: string | null;
  /** Cuántos leads de los de hoy vinieron de ahí. */
  leads: number;
}

export async function conexionesDe(empresaId: string): Promise<ConexionVisible[]> {
  const db = await bd();
  const [filas, cuentas] = await Promise.all([
    db.select().from(conexionesExternas).where(and(eq(conexionesExternas.empresaId, empresaId), ne(conexionesExternas.estado, "quitada"))).orderBy(asc(conexionesExternas.creadoEn)),
    db.select({ de: candidatos.migradoDe, n: sql<number>`count(*)::int` }).from(candidatos).where(eq(candidatos.empresaId, empresaId)).groupBy(candidatos.migradoDe),
  ]);
  const leads = new Map(cuentas.map((c) => [c.de, c.n]));
  return filas.map((f) => ({
    id: f.id,
    proveedor: f.proveedor,
    estado: f.estado,
    alDia: f.alDia,
    aMedias: Boolean(f.cursor),
    enCurso: f.enCurso,
    total: f.total,
    ultimoResultado: f.ultimoResultado,
    ultimaEn: f.ultimaEn?.toISOString() ?? null,
    ultimoError: f.ultimoError,
    leads: leads.get(f.proveedor) ?? 0,
  }));
}

export interface Muestra {
  nombre: string;
  telefono: string | null;
  email: string | null;
  origen: string | null;
}

export type ResultadoConectar = { ok: true; conexionId: string; muestra: Muestra[]; total: number | null } | { ok: false; error: string };

/**
 * Prueba las claves pidiendo la primera página y, si sirven, guarda la conexión EN PAUSA: nada entra al CRM hasta que la persona
 * vea la muestra y confirme (`empezar`). Reconectar conserva lo ya traído.
 */
export async function conectar(empresaId: string, usuario: { id: string; nombre: string }, proveedor: string, crudas: Claves, autoriza: boolean): Promise<ResultadoConectar> {
  const p = proveedorDe(proveedor);
  const adaptador = ADAPTADORES[proveedor];
  if (!p || !adaptador) return { ok: false, error: "Elige un CRM de la lista." };
  if (!autoriza) return { ok: false, error: "Falta confirmar que esas personas autorizaron a tu empresa a contactarlas." };
  if (!hayClaveDeCifrado()) return { ok: false, error: "Al servidor le falta la clave para guardar esto cifrado. Avísale a Machea." };
  const claves: Claves = {};
  for (const c of p.campos) claves[c.id] = String(crudas[c.id] ?? "").trim().slice(0, 3000);
  const mal = adaptador.revisar(claves);
  if (mal) return { ok: false, error: mal };
  try {
    const pedir = crearPedir(p.nombre);
    const definitivas = adaptador.canjear ? await adaptador.canjear(claves, pedir) : claves;
    const listas = adaptador.preparar ? await adaptador.preparar(definitivas, pedir) : definitivas;
    const primera = await adaptador.pagina(listas, null, pedir);
    const db = await bd();
    const valores = {
      credenciales: cifrar(JSON.stringify(definitivas)),
      estado: "pausada" as const,
      cursor: null,
      enCurso: null,
      total: primera.total,
      ultimoError: null,
      proximaEn: null,
      autorizacion: { usuarioId: usuario.id, nombre: usuario.nombre, texto: TEXTO_AUTORIZACION, en: new Date().toISOString() },
      actualizadoEn: new Date(),
    };
    const [fila] = await db
      .insert(conexionesExternas)
      .values({ empresaId, proveedor, ...valores })
      .onConflictDoUpdate({ target: [conexionesExternas.empresaId, conexionesExternas.proveedor], set: valores })
      .returning({ id: conexionesExternas.id });
    const muestra = primera.contactos.flatMap((c): Muestra[] => {
      const d = limpiarContacto(c);
      return d ? [{ nombre: [d.nombre, d.apellidos].filter((x) => x && x !== "(sin apellido)").join(" ") || "Sin nombre", telefono: d.telefono, email: d.email, origen: c.origen }] : [];
    });
    return { ok: true, conexionId: fila!.id, muestra: muestra.slice(0, 5), total: primera.total };
  } catch (e) {
    if (esErrorExterno(e)) return { ok: false, error: e.message };
    throw e;
  }
}

const una = (empresaId: string, id: string) => and(eq(conexionesExternas.id, id), eq(conexionesExternas.empresaId, empresaId), ne(conexionesExternas.estado, "quitada"));

/** La persona vio la muestra y confirmó: desde aquí la conexión trabaja. */
export async function empezar(empresaId: string, id: string, alDia: boolean): Promise<boolean> {
  const db = await bd();
  const r = await db.update(conexionesExternas).set({ estado: "activa", alDia, proximaEn: new Date(), ultimoError: null, actualizadoEn: new Date() }).where(una(empresaId, id)).returning({ id: conexionesExternas.id });
  return r.length > 0;
}

export async function pausar(empresaId: string, id: string): Promise<void> {
  const db = await bd();
  await db.update(conexionesExternas).set({ estado: "pausada", proximaEn: null, actualizadoEn: new Date() }).where(una(empresaId, id));
}

/** Borra las claves. Los leads que ya entraron se quedan, y la fila recuerda quién autorizó y qué contacto es cuál. */
export async function desconectar(empresaId: string, id: string): Promise<void> {
  const db = await bd();
  await db.update(conexionesExternas).set({ estado: "quitada", credenciales: "", cursor: null, enCurso: null, proximaEn: null, ultimoError: null, actualizadoEn: new Date() }).where(una(empresaId, id));
}
