import { and, eq } from "drizzle-orm";
import { bd } from "@/db/cliente";
import type { Usuario } from "@/db/contexto";
import { mcpAcciones } from "@/db/esquema";
import { obtenerConfiguracion } from "../servidor/consultas";
import { textoDeError } from "../servidor/errores";
import { enlaceTras, herramientasDeMachi } from "./herramientas";
import { ErrorHerramienta, nombreDe, type Hecho } from "./nucleo";
import { esquemaPropuesta, type Enlace, type LetraCosa } from "./tipos";

export interface Confirmada {
  ok: boolean;
  mensaje: string;
  enlace?: Enlace;
  /** Lo que se creó, para poder seguir hablando de eso. */
  nuevo?: { letra: LetraCosa | "L"; id: string; nombre: string };
  /** Se ve una sola vez: no se guarda en la charla. */
  copiar?: { etiqueta: string; valor: string };
}

/**
 * Hace lo que la persona confirmó. Lo que llega del navegador se revisa otra vez completo (rol, datos y de quién es el lead):
 * confirmar no da más poder que las pantallas. Queda en la misma bitácora que lo que hace Claude.
 */
export async function ejecutarPropuesta(cruda: unknown, u: Usuario): Promise<Confirmada> {
  const p = esquemaPropuesta.safeParse(cruda);
  const h = p.success ? herramientasDeMachi(u, (await obtenerConfiguracion()).perfil).find((x) => x.escribe && x.nombre === p.data.herramienta) : undefined;
  if (!p.success || !h) return { ok: false, mensaje: "Eso ya no se puede hacer, o tu rol no lo permite." };
  const a = h.entrada.safeParse(p.data.args);
  if (!a.success) return { ok: false, mensaje: "A esa propuesta le faltan datos. Pídemela de nuevo." };
  if (h.casilla && p.data.acepto !== true) return { ok: false, mensaje: "Falta marcar la casilla para poder hacerlo." };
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
    const dato = (await h.hacer(a.data as never, u)) as Hecho & { id?: string };
    const enlace = dato.enlace ?? enlaceTras({ herramienta: h.nombre, args: a.data }, dato);
    const nuevo = h.nombre === "crear_lead" && dato.id ? { letra: "L" as const, id: dato.id, nombre: nombreDe(a.data) } : dato.nuevo && { letra: dato.nuevo.letra, id: dato.nuevo.id, nombre: dato.nuevo.nombre };
    r = { ok: true, mensaje: dato.mensaje ?? h.hecho ?? "Listo.", ...(enlace ? { enlace } : {}), ...(nuevo ? { nuevo } : {}), ...(dato.copiar ? { copiar: dato.copiar } : {}) };
  } catch (e) {
    r = { ok: false, mensaje: e instanceof ErrorHerramienta ? e.message : textoDeError(e) };
  }
  await db.insert(mcpAcciones).values({ empresaId: u.empresaId, usuarioId: u.id, accesoId: null, herramienta: `machi:${h.nombre}`, detalle, ok: r.ok });
  return r;
}
