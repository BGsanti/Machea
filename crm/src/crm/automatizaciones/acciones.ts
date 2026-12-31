"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { requerirPermiso } from "@/auth/sesion";
import { bd } from "@/db/cliente";
import { candidatos, configuracion } from "@/db/esquema";
import { fechaLocal } from "../fechas";
import type { EstadoAccion } from "../servidor/acciones";
import { textoDeError } from "../servidor/errores";
import * as repo from "../servidor/repositorio";
import { leerAjustes } from "./ajustes";
import { esDeMachea } from "./camila-llama";
import { correrEmpresa } from "./diario";
import { leerDocumentos, type DocumentosLead } from "./documentos";

export async function guardarAutomatizaciones(datos: FormData): Promise<EstadoAccion> {
  try {
    const u = await requerirPermiso("configurar");
    const db = await bd();
    const [config] = await db.select({ automatizaciones: configuracion.automatizaciones }).from(configuracion).where(eq(configuracion.empresaId, u.empresaId));
    const antes = leerAjustes(config?.automatizaciones);
    const marcado = (k: string) => datos.get(k) === "on";
    const reactivar = marcado("reactivar");
    // Quién declaró la autorización y cuándo se conserva mientras siga encendida: es la prueba de la decisión.
    const camila = reactivar && marcado("reactivarCamila") && (await esDeMachea(u.empresaId));
    const whatsapp = camila && marcado("reactivarWhatsapp");
    // Que un asistente virtual llame (o escriba) solo es otra cosa que dejar tareas: al encenderlo se declara de nuevo.
    const yaAutorizada = antes.reactivar.activo && (!camila || antes.reactivar.camila === true) && (!whatsapp || Boolean(antes.reactivar.whatsapp));
    if (reactivar && !yaAutorizada && !marcado("autoriza")) {
      return { ok: false, mensaje: "Para reactivar leads solos, confirma primero que esas personas autorizaron el contacto." };
    }
    const nuevos = leerAjustes({
      referidos: { activo: marcado("referidos"), dias: datos.get("referidosDias") },
      reactivar: {
        activo: reactivar,
        dias: datos.get("reactivarDias"),
        porDia: datos.get("reactivarPorDia"),
        autorizadoPor: reactivar ? (yaAutorizada ? antes.reactivar.autorizadoPor : u.id) : undefined,
        autorizadoEn: reactivar ? (yaAutorizada ? antes.reactivar.autorizadoEn : fechaLocal()) : undefined,
        camila,
        whatsapp: whatsapp ? datos.get("reactivarWhatsappIntento") : undefined,
      },
      resumen: { activo: marcado("resumen"), correo: marcado("resumenCorreo") },
      ultimoDia: antes.ultimoDia,
    });
    await db
      .update(configuracion)
      .set({ automatizaciones: { ...nuevos }, actualizadoEn: new Date() })
      .where(eq(configuracion.empresaId, u.empresaId));
    revalidatePath("/configuracion");
    return { ok: true, mensaje: "Automatizaciones guardadas." };
  } catch (e) {
    return { ok: false, mensaje: textoDeError(e) };
  }
}

/** Corre ya lo diario de esta empresa, sin esperar a mañana. */
export async function probarAutomatizaciones(): Promise<EstadoAccion> {
  try {
    const u = await requerirPermiso("configurar");
    const r = await correrEmpresa(u.empresaId, fechaLocal(), new Date());
    revalidatePath("/", "layout");
    const partes = [
      r.camila ? `${r.camila} ${r.camila === 1 ? "lead pasó" : "leads pasaron"} a la cola de Camila` : null,
      r.tareas ? `${r.tareas} ${r.tareas === 1 ? "llamada de reactivación creada" : "llamadas de reactivación creadas"}` : null,
      r.resumenes ? `resumen enviado a ${r.resumenes} ${r.resumenes === 1 ? "persona" : "personas"} (míralo en la campana)` : null,
    ].filter(Boolean);
    if (r.aviso) return { ok: false, mensaje: r.aviso };
    return { ok: true, mensaje: partes.length ? `Listo: ${partes.join(" y ")}.` : "Corrió bien, pero hoy no hay nada pendiente ni leads fríos." };
  } catch (e) {
    return { ok: false, mensaje: textoDeError(e) };
  }
}

export async function guardarDocumentos(candidatoId: string, documentos: DocumentosLead): Promise<EstadoAccion> {
  try {
    const u = await requerirPermiso("escribir");
    // `obtener` respeta lo que cada quien puede ver: un asesor solo sus leads.
    if (!(await repo.obtener("candidatos", candidatoId))) return { ok: false, mensaje: "No encontramos ese lead." };
    const db = await bd();
    await db
      .update(candidatos)
      .set({ documentos: leerDocumentos(documentos), actualizadoEn: new Date() })
      .where(and(eq(candidatos.id, candidatoId), eq(candidatos.empresaId, u.empresaId)));
    revalidatePath("/", "layout");
    return { ok: true };
  } catch (e) {
    return { ok: false, mensaje: textoDeError(e) };
  }
}
