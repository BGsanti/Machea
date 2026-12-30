"use server";

import { and, count, eq, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { requerirPermiso } from "@/auth/sesion";
import { bd } from "@/db/cliente";
import { canales, candidatos, configuracion, gastosCanal } from "@/db/esquema";
import type { EstadoAccion } from "../servidor/acciones";
import { obtenerConfiguracion } from "../servidor/consultas";
import { textoDeError } from "../servidor/errores";
import { leerAviso, type AvisoLeido } from "./aviso";
import { MAX_CANALES } from "./datos";
import { numeroWhatsapp } from "./enlaces";
import { ErrorPauta, leerPauta, LIMITE_BYTES } from "./pauta";
import { guardarPauta } from "./pauta-datos";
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

/** El CSV que se descarga de Ads Manager: inversión, impresiones, alcance y clics de cada anuncio. */
export async function importarPauta(datos: FormData): Promise<EstadoAccion> {
  return correr(async (u) => {
    const archivo = datos.get("archivo");
    if (!(archivo instanceof File) || !archivo.size) return falla("Elige el archivo.");
    if (!/\.csv$/i.test(archivo.name)) return falla("Descárgalo de Ads Manager como CSV. Excel daña los números de identificación de los anuncios.");
    if (archivo.size > LIMITE_BYTES) return falla("El archivo pesa más de 2 MB. Descarga un periodo más corto.");
    const bytes = new Uint8Array(await archivo.arrayBuffer());
    // «Exportar para Excel» de Meta sale en UTF-16; el CSV normal, en UTF-8.
    const csv = new TextDecoder(bytes[0] === 0xff && bytes[1] === 0xfe ? "utf-16le" : "utf-8").decode(bytes);
    try {
      const { filas, descartadas } = leerPauta(csv, (await obtenerConfiguracion()).moneda);
      const r = await guardarPauta(u.empresaId, u.id, filas);
      const partes = [`Listo: ${r.filas} filas del ${r.desde} al ${r.hasta}.`];
      if (descartadas) partes.push(`${descartadas} sin campaña, fecha o gasto no se guardaron.`);
      if (r.manualesEnEsasFechas) partes.push("Ojo: también tienes inversión de Meta anotada a mano en esas fechas. Bórrala para no contarla dos veces.");
      return { ok: true, mensaje: partes.join(" ") };
    } catch (e) {
      if (e instanceof ErrorPauta) return falla(e.message);
      throw e;
    }
  });
}

export async function borrarPautaImportada(): Promise<EstadoAccion> {
  return correr(async (u) => {
    const db = await bd();
    await db.delete(gastosCanal).where(and(eq(gastosCanal.empresaId, u.empresaId), eq(gastosCanal.origen, "meta_csv")));
    return { ok: true, mensaje: "Se borró lo importado de Ads Manager." };
  });
}

/** Qué parte de cada venta gana la empresa. Vacío: no se calcula el retorno de la pauta. */
export async function guardarComision(datos: FormData): Promise<EstadoAccion> {
  return correr(async (u) => {
    const escrito = texto(datos, "comision", 8).replace("%", "").replace(",", ".").trim();
    const comision = escrito ? Number(escrito) : null;
    if (comision !== null && !(comision > 0 && comision <= 100)) return falla("Escribe un porcentaje entre 0 y 100.");
    await obtenerConfiguracion();
    const db = await bd();
    await db.update(configuracion).set({ comisionVentas: comision }).where(eq(configuracion.empresaId, u.empresaId));
    return { ok: true, mensaje: "Guardado." };
  });
}
