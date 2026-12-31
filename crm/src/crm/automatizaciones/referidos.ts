import { and, eq, inArray, like, ne, or } from "drizzle-orm";
import { bd } from "@/db/cliente";
import { candidatos, configuracion, contactos, tareas, usuarios } from "@/db/esquema";
import { asegurarSlugCatalogo } from "../catalogo/guardar";
import { raizPublica } from "../conexiones/raiz";
import { hoyMas } from "../fechas";
import { enlaceWhatsApp } from "../formato";
import type { Atribucion } from "../meta/tipos";
import { leerAjustes } from "./ajustes";

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const nombreDe = (c: { nombre: string | null; apellidos: string }) => [c.nombre, c.apellidos].filter((x) => x && x !== "(sin apellido)").join(" ") || "Sin nombre";

/**
 * Se cerró una venta: queda una tarea para pedirle referidos a quien compró, con el mensaje y SU enlace ya listos. Una
 * sola por venta. No se le escribe a nadie: la manda el asesor.
 */
export async function pedirReferidos(empresaId: string, venta: { id: string; nombre: string; propietarioId: string | null }): Promise<void> {
  const db = await bd();
  const [config] = await db
    .select({ automatizaciones: configuracion.automatizaciones, nombre: configuracion.nombreEmpresa })
    .from(configuracion)
    .where(eq(configuracion.empresaId, empresaId));
  if (!config) return;
  const { referidos } = leerAjustes(config.automatizaciones);
  if (!referidos.activo) return;

  const [lead] = await db
    .select({ id: candidatos.id, nombre: candidatos.nombre, apellidos: candidatos.apellidos, contactoId: candidatos.contactoConvertidoId })
    .from(candidatos)
    .where(and(eq(candidatos.empresaId, empresaId), eq(candidatos.oportunidadConvertidaId, venta.id)))
    .limit(1);
  const [admin] = venta.propietarioId
    ? []
    : await db.select({ id: usuarios.id }).from(usuarios).where(and(eq(usuarios.empresaId, empresaId), eq(usuarios.rol, "admin"))).limit(1);
  const encargado = venta.propietarioId ?? admin?.id;
  if (!encargado) return;

  const slug = await asegurarSlugCatalogo(empresaId, config.nombre);
  const enlace = `${raizPublica()}/c/${slug}?utm_source=referido${lead ? `&utm_content=${lead.id}` : ""}`;
  await db
    .insert(tareas)
    .values({
      empresaId,
      propietarioId: encargado,
      creadoPorId: encargado,
      asunto: lead ? `Pedir referidos a ${nombreDe(lead)}` : `Pedir referidos: ${venta.nombre}`,
      tipo: "llamada",
      prioridad: "normal",
      fechaVencimiento: hoyMas(referidos.dias),
      comentarios: [
        "Felicítalo por su compra y pídele que te recomiende. Puedes mandarle este mensaje:",
        `«¡Hola${lead?.nombre ? ` ${lead.nombre}` : ""}! Qué alegría acompañarte en la compra de tu vivienda. Si conoces a alguien que esté buscando, compártele este enlace: ${enlace}»`,
        "Quien llegue por ese enlace queda marcado como referido suyo.",
      ].join("\n"),
      quienObjeto: lead ? (lead.contactoId ? "contactos" : "candidatos") : null,
      quienId: lead ? (lead.contactoId ?? lead.id) : null,
      relacionadoObjeto: "oportunidades",
      relacionadoId: venta.id,
      origenExterno: `referidos:${venta.id}`,
    })
    .onConflictDoNothing();
}

/**
 * Para las tareas de referidos, el chat de WhatsApp de quien compró con el mensaje ya escrito (lo que está entre «» en la
 * tarea: si el asesor lo cambia, sale cambiado). No envía nada. Sin teléfono, o si pidió que no lo contacten, no hay enlace.
 */
export async function whatsappDeTareas(empresaId: string, ids: string[]): Promise<Record<string, string>> {
  if (ids.length === 0) return {};
  const db = await bd();
  const filas = await db
    .select({ id: tareas.id, comentarios: tareas.comentarios, quienObjeto: tareas.quienObjeto, quienId: tareas.quienId })
    .from(tareas)
    .where(and(eq(tareas.empresaId, empresaId), inArray(tareas.id, ids), like(tareas.origenExterno, "referidos:%"), ne(tareas.estado, "completada")));

  const enlaces = await Promise.all(
    filas.map(async (t) => {
      const mensaje = /«([^»]+)»/.exec(t.comentarios ?? "")?.[1];
      if (!mensaje || !t.quienId) return null;
      const [lead] = await db
        .select({ telefono: candidatos.telefono, noContactar: candidatos.noContactar })
        .from(candidatos)
        .where(and(eq(candidatos.empresaId, empresaId), or(eq(candidatos.id, t.quienId), eq(candidatos.contactoConvertidoId, t.quienId))))
        .limit(1);
      if (lead?.noContactar) return null;
      const [contacto] =
        t.quienObjeto === "contactos"
          ? await db.select({ telefono: contactos.telefono }).from(contactos).where(and(eq(contactos.empresaId, empresaId), eq(contactos.id, t.quienId)))
          : [];
      const url = enlaceWhatsApp(contacto?.telefono ?? lead?.telefono, mensaje);
      return url ? ([t.id, url] as const) : null;
    }),
  );
  return Object.fromEntries(enlaces.filter((e) => e !== null));
}

/** Quién recomendó a quien llega por un enlace de referido. Solo mira dentro de la misma empresa. */
export async function quienRefirio(empresaId: string, atribucion: Atribucion | undefined): Promise<{ nombre: string; propietarioId: string | null } | null> {
  const id = atribucion?.utm_content;
  if (atribucion?.utm_source?.toLowerCase() !== "referido" || !id || !UUID.test(id)) return null;
  const db = await bd();
  const [c] = await db
    .select({ nombre: candidatos.nombre, apellidos: candidatos.apellidos, propietarioId: candidatos.propietarioId })
    .from(candidatos)
    .where(and(eq(candidatos.empresaId, empresaId), eq(candidatos.id, id)));
  return c ? { nombre: nombreDe(c), propietarioId: c.propietarioId } : null;
}
