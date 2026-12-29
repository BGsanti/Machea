import { and, eq } from "drizzle-orm";
import { bd } from "@/db/cliente";
import type { Usuario } from "@/db/contexto";
import { mcpAcciones } from "@/db/esquema";
import { ErrorHerramienta } from "../mcp/herramientas";
import { textoDeError } from "../servidor/errores";
import { enlaceTras, herramientasDeMachi } from "./herramientas";
import { esquemaPropuesta, type Enlace } from "./tipos";

export interface Confirmada {
  ok: boolean;
  mensaje: string;
  enlace?: Enlace;
}

const HECHO: Record<string, string> = {
  crear_lead: "Listo, creé el lead.",
  actualizar_lead: "Listo, actualicé el lead.",
  crear_tarea: "Listo, quedó la tarea.",
  agendar_cita: "Listo, quedó en tu agenda.",
  calificar_lead: "Listo, quedó anotado.",
  crear_formulario: "Listo, quedó en borrador.",
};

/**
 * Hace lo que la persona confirmó. Lo que llega del navegador se revisa otra vez completo (rol, datos y de quién es el lead):
 * confirmar no da más poder que las pantallas. Queda en la misma bitácora que lo que hace Claude.
 */
export async function ejecutarPropuesta(cruda: unknown, u: Usuario): Promise<Confirmada> {
  const p = esquemaPropuesta.safeParse(cruda);
  const h = p.success ? herramientasDeMachi(u).find((x) => x.escribe && x.nombre === p.data.herramienta) : undefined;
  if (!p.success || !h) return { ok: false, mensaje: "Eso ya no se puede hacer, o tu rol no lo permite." };
  const a = h.entrada.safeParse(p.data.args);
  if (!a.success) return { ok: false, mensaje: "A esa propuesta le faltan datos. Pídemela de nuevo." };
  const db = await bd();
  const detalle = `machi:${p.data.id}`;
  const [ya] = await db
    .select({ id: mcpAcciones.id })
    .from(mcpAcciones)
    .where(and(eq(mcpAcciones.empresaId, u.empresaId), eq(mcpAcciones.usuarioId, u.id), eq(mcpAcciones.detalle, detalle), eq(mcpAcciones.ok, true)))
    .limit(1);
  if (ya) return { ok: true, mensaje: "Eso ya estaba hecho." };
  let r: Confirmada;
  try {
    const dato = await h.hacer(a.data as never, u);
    const enlace = enlaceTras({ herramienta: h.nombre, args: a.data }, dato);
    r = { ok: true, mensaje: HECHO[h.nombre] ?? "Listo.", ...(enlace ? { enlace } : {}) };
  } catch (e) {
    r = { ok: false, mensaje: e instanceof ErrorHerramienta ? e.message : textoDeError(e) };
  }
  await db.insert(mcpAcciones).values({ empresaId: u.empresaId, usuarioId: u.id, accesoId: null, herramienta: `machi:${h.nombre}`, detalle, ok: r.ok });
  return r;
}
