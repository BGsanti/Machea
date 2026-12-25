"use server";

import { and, count, eq, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { requerirPermiso } from "@/auth/sesion";
import { bd } from "@/db/cliente";
import { canales, candidatos, gastosCanal } from "@/db/esquema";
import type { EstadoAccion } from "../servidor/acciones";
import { textoDeError } from "../servidor/errores";
import { leerAviso, type AvisoLeido } from "./aviso";
import { MAX_CANALES } from "./datos";
import { numeroWhatsapp } from "./enlaces";
import { guardarAviso } from "./portal";
import { canalConocido, esTipoCanal } from "./tipos";

/** Las acciones de la pantalla Canales: dueño y gerente (permiso «formularios»). */

const ES_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ES_DIA = /^\d{4}-\d{2}-\d{2}$/;
const texto = (d: FormData, k: string, max: number) => (typeof d.get(k) === "string" ? (d.get(k) as string).trim().slice(0, max) : "");
const falla = (mensaje: string): EstadoAccion => ({ ok: false, mensaje });

async function correr(fn: (u: { id: string; empresaId: string }) => Promise<EstadoAccion>): Promise<EstadoAccion> {
  try {
    const r = await fn(await requerirPermiso("formularios"));
    if (r.ok) revalidatePath("/canales");
    return r;
  } catch (e) {
    return falla(textoDeError(e));
  }
}

/** Crea un canal (sin `id`) o cambia uno. */
export async function guardarCanal(datos: FormData): Promise<EstadoAccion> {
  return correr(async (u) => {
    const id = texto(datos, "id", 40);
    const nombre = texto(datos, "nombre", 80);
    const tipo = texto(datos, "tipo", 20);
    const crudo = texto(datos, "whatsapp", 30);
    const whatsapp = numeroWhatsapp(crudo);
    if (!nombre) return falla("Ponle un nombre al canal.");
    if (!esTipoCanal(tipo)) return falla("Elige de qué tipo es.");
    if (crudo && !whatsapp) return falla("Ese número de WhatsApp no parece válido. Ejemplo: 312 555 1001.");
    const valores = { nombre, tipo, whatsapp, mensaje: texto(datos, "mensaje", 300) || null, notas: texto(datos, "notas", 1000) || null };
    const db = await bd();
    if (id) {
      if (!ES_ID.test(id)) return falla("El canal ya no existe.");
      const r = await db.update(canales).set({ ...valores, actualizadoEn: new Date() }).where(and(eq(canales.id, id), eq(canales.empresaId, u.empresaId))).returning({ id: canales.id });
      return r.length ? { ok: true, mensaje: "Canal guardado." } : falla("El canal ya no existe.");
    }
    const [t] = await db.select({ n: count() }).from(canales).where(eq(canales.empresaId, u.empresaId));
    if ((t?.n ?? 0) >= MAX_CANALES) return falla(`Ya tienes ${MAX_CANALES} canales. Apaga o borra los que no uses.`);
    await db.insert(canales).values({ empresaId: u.empresaId, propietarioId: u.id, creadoPorId: u.id, ...valores });
    return { ok: true, mensaje: "Canal creado. Copia su enlace y úsalo en ese lugar." };
  });
}

export async function encenderCanal(id: string, activo: boolean): Promise<EstadoAccion> {
  return correr(async (u) => {
    if (!ES_ID.test(id)) return falla("El canal ya no existe.");
    const db = await bd();
    await db.update(canales).set({ activo: Boolean(activo), actualizadoEn: new Date() }).where(and(eq(canales.id, id), eq(canales.empresaId, u.empresaId)));
    return { ok: true, mensaje: activo ? "Canal encendido." : "Canal apagado: su enlace corto deja de funcionar y sus leads se conservan." };
  });
}

export async function borrarCanal(id: string): Promise<EstadoAccion> {
  return correr(async (u) => {
    if (!ES_ID.test(id)) return falla("El canal ya no existe.");
    const db = await bd();
    const [t] = await db.select({ n: count() }).from(candidatos).where(and(eq(candidatos.empresaId, u.empresaId), eq(candidatos.canalId, id)));
    if (t?.n) return falla(`No se puede borrar: ${t.n} ${t.n === 1 ? "lead llegó" : "leads llegaron"} por aquí. Apágalo.`);
    // Los del catálogo vuelven a crearse solos: esos se apagan.
    const [r] = await db.delete(canales).where(and(eq(canales.id, id), eq(canales.empresaId, u.empresaId), isNull(canales.clave))).returning({ id: canales.id });
    if (!r) return falla("Este canal viene con Machea: apágalo si no lo usas.");
    return { ok: true, mensaje: "Canal borrado." };
  });
}

export async function guardarGasto(datos: FormData): Promise<EstadoAccion> {
  return correr(async (u) => {
    const canalId = texto(datos, "canalId", 40);
    const desde = texto(datos, "desde", 10);
    const hasta = texto(datos, "hasta", 10);
    const valor = Number(texto(datos, "valor", 20).replace(/[^\d]/g, ""));
    if (!ES_DIA.test(desde) || !ES_DIA.test(hasta) || Number.isNaN(Date.parse(desde)) || Number.isNaN(Date.parse(hasta))) return falla("Elige las dos fechas.");
    if (hasta < desde) return falla("La fecha final va después de la inicial.");
    if (!valor || valor > 100_000_000_000) return falla("Escribe cuánto invertiste, en pesos.");
    const db = await bd();
    const [c] = ES_ID.test(canalId) ? await db.select({ id: canales.id }).from(canales).where(and(eq(canales.id, canalId), eq(canales.empresaId, u.empresaId))) : [];
    if (!c) return falla("Elige el canal.");
    await db.insert(gastosCanal).values({ empresaId: u.empresaId, canalId, campana: texto(datos, "campana", 200) || null, desde, hasta, valor, creadoPorId: u.id });
    return { ok: true, mensaje: "Inversión anotada." };
  });
}

export async function borrarGasto(id: string): Promise<EstadoAccion> {
  return correr(async (u) => {
    if (!ES_ID.test(id)) return falla("Ya no existe.");
    const db = await bd();
    await db.delete(gastosCanal).where(and(eq(gastosCanal.id, id), eq(gastosCanal.empresaId, u.empresaId)));
    return { ok: true, mensaje: "Inversión borrada." };
  });
}

/** Lee un aviso pegado y muestra lo que encontró, sin guardar nada. */
export async function leerPegado(pegado: string): Promise<{ ok: true; aviso: AvisoLeido } | { ok: false; mensaje: string }> {
  try {
    await requerirPermiso("formularios");
    const t = typeof pegado === "string" ? pegado.slice(0, 20_000) : "";
    if (!t.trim()) return { ok: false, mensaje: "Pega primero el mensaje." };
    return { ok: true, aviso: leerAviso({ texto: t }) };
  } catch (e) {
    return { ok: false, mensaje: textoDeError(e) };
  }
}

export async function guardarPegado(datos: FormData): Promise<EstadoAccion & { candidatoId?: string }> {
  return correr(async (u) => {
    const clave = texto(datos, "clave", 40);
    const r = await guardarAviso(
      u.empresaId,
      {
        nombre: texto(datos, "nombre", 120) || null,
        telefono: texto(datos, "telefono", 30) || null,
        correo: texto(datos, "correo", 160) || null,
        interes: texto(datos, "interes", 160) || null,
        mensaje: texto(datos, "mensaje", 600) || null,
        clave: canalConocido(clave) ? clave : null,
      },
      texto(datos, "original", 20_000),
      "pegado",
    );
    return r.ok ? { ok: true, mensaje: r.nuevo ? "Lead guardado." : "Ya era un lead: se actualizó y quedó la nueva llegada.", candidatoId: r.candidatoId } : falla(r.error);
  });
}
