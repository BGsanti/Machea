import { and, eq } from "drizzle-orm";
import { bd } from "@/db/cliente";
import { candidatos, leadsMachea, notificaciones, usuarios } from "@/db/esquema";
import { quienRefirio } from "../automatizaciones/referidos";
import { temperaturaPorRespuestas } from "../calificacion";
import { fechaLocal } from "../fechas";
import { enviarEventoDeLead, guardarAtribucion } from "../meta/eventos";
import type { Atribucion } from "../meta/tipos";
import { registrarToque, type Entrada } from "../canales/datos";
import { avisar, elegirAsesor } from "../servidor/reparto";
import * as repo from "../servidor/repositorio";
import type { EnvioValido } from "./validar";

export interface OpcionesLead {
  /** Por dónde entró al CRM. */
  entrada: Entrada;
  /** Lo que trajo la visita (utm, identificadores del clic, cookies del píxel): de ahí sale el canal y la campaña. */
  atribucion?: Atribucion;
  /** Cuando ya se sabe el canal (un aviso de un portal). */
  canal?: { clave: string; motivo: string } | null;
  /** La IP de la persona: viaja a Meta en el aviso de Lead y no se guarda. */
  ip?: string | null;
  /** Cómo contar la llegada en la descripción, si no fue por un formulario. */
  llegada?: string;
  /** La persona no autorizó que sus datos vayan a Meta. */
  sinMeta?: boolean;
}

/**
 * Convierte lo que una persona dejó en una página pública de la empresa en un lead de esa empresa: el de un formulario
 * del constructor (enviar.ts) o el del formulario de match (src/crm/quiz/). Si la misma persona (por su celular) ya es
 * un lead, se actualiza y se le crea una tarea a quien la atiende; si no, se crea y se reparte.
 *
 * NO es "use server" a propósito: exportada desde un archivo así sería una acción que cualquiera podría invocar.
 * Debe correr dentro de `conEmpresa(empresaId, ...)`.
 */
export async function guardarLead(empresaId: string, envio: EnvioValido, fuente: string, o: OpcionesLead): Promise<{ candidatoId: string; nuevo: boolean }> {
  const db = await bd();
  const admins = await adminsDe(empresaId);
  const responsable = admins[0]?.id ?? (await db.select({ id: usuarios.id }).from(usuarios).where(eq(usuarios.empresaId, empresaId)).limit(1))[0]?.id;
  if (!responsable) throw new Error("La empresa no tiene usuarios.");

  const { lead, digitos, respuestas } = envio;
  const nombreVisible = nombreVisibleDe(envio);
  const origenExterno = `tel:${digitos}`;

  // ¿La misma persona ya es un lead de la empresa (por un formulario de Machea o por uno de la empresa)?
  let candidatoId: string | null = null;
  const [enlace] = await db.select({ id: leadsMachea.candidatoId }).from(leadsMachea).where(and(eq(leadsMachea.empresaId, empresaId), eq(leadsMachea.telefonoDigitos, digitos)));
  if (enlace && (await repo.obtener("candidatos", enlace.id))) candidatoId = enlace.id;
  if (!candidatoId) {
    const [previo] = await db.select({ id: candidatos.id }).from(candidatos).where(and(eq(candidatos.empresaId, empresaId), eq(candidatos.origenExterno, origenExterno)));
    candidatoId = previo?.id ?? null;
  }

  if (candidatoId) {
    await registrarToque(empresaId, candidatoId, o);
    const actual = await repo.obtener("candidatos", candidatoId);
    // Volvió por otro anuncio: lo que pase de aquí en adelante le cuenta a ese.
    if (o.atribucion && (o.atribucion.lead_id || o.atribucion.fbc || o.atribucion.fbclid)) await guardarAtribucion(empresaId, candidatoId, o.atribucion);
    await repo.actualizar(
      "candidatos",
      candidatoId,
      { respuestas, ...(lead.interes ? { interes: lead.interes } : {}), ...(lead.email && !actual?.email ? { email: lead.email } : {}) },
      responsable,
    );
    // La tarea y el aviso son para el asesor que ya atiende a la persona; el dueño de la cuenta solo si nadie la tiene.
    const encargado = (actual?.propietarioId as string | null | undefined) ?? responsable;
    await repo.crear("tareas", { asunto: o.llegada ? `Volvió a escribir por ${fuente}` : `Volvió a llenar «${fuente}»`, tipo: "llamada", fechaVencimiento: fechaLocal(), prioridad: "alta", quienObjeto: "candidatos", quienId: candidatoId, propietarioId: encargado }, responsable);
    if (!admins.some((a) => a.id === encargado)) {
      const cambioInteres = lead.interes && lead.interes !== actual?.interes;
      await avisar(encargado, o.llegada ? `${nombreVisible} volvió a escribir por ${fuente}` : `${nombreVisible} volvió a llenar «${fuente}»`, cambioInteres ? `Ahora le interesa ${lead.interes}` : null, `/ventas/o/candidatos/${candidatoId}`);
    }
    return { candidatoId, nuevo: false };
  }

  const asesor = await elegirAsesor(empresaId);
  const temperatura = temperaturaPorRespuestas(respuestas);
  const referente = await quienRefirio(empresaId, o.atribucion);
  const descripcion =
    `${o.llegada ?? `Llenó el formulario «${fuente}».`}${lead.interes ? ` Le interesa ${lead.interes}.` : ""}` +
    (referente ? ` Lo refirió ${referente.nombre}.` : "") +
    (temperatura ? ` Temperatura por sus respuestas: ${temperatura.valor} (${temperatura.razones.join("; ")}).` : "");
  try {
    candidatoId = await repo.crear(
      "candidatos",
      {
        ...(asesor ? { propietarioId: asesor.usuarioId } : {}),
        nombre: lead.nombre,
        apellidos: lead.apellidos,
        compania: lead.compania,
        cargo: lead.cargo,
        telefono: lead.telefono,
        email: lead.email,
        ciudad: lead.ciudad,
        pais: "Colombia",
        interes: lead.interes,
        estado: "nuevo",
        origen: referente ? "referencia_externa" : o.entrada === "portal" ? "otro" : "formulario_empresa",
        descripcion,
        respuestas,
        origenExterno,
      },
      responsable,
    );
  } catch (e) {
    // Otro envío de la misma persona entró a la vez: se usa ese lead.
    const [ya] = await db.select({ id: candidatos.id }).from(candidatos).where(and(eq(candidatos.empresaId, empresaId), eq(candidatos.origenExterno, origenExterno)));
    if (!ya) throw e;
    await registrarToque(empresaId, ya.id, o);
    return { candidatoId: ya.id, nuevo: false };
  }
  await db.insert(leadsMachea).values({ empresaId, telefonoDigitos: digitos, candidatoId }).onConflictDoNothing();
  // Directo a la tabla y no por el repositorio: así esta primera lectura, que sale de lo que contó sobre su plata, no le
  // avisa a Meta «LeadCaliente». Ese aviso sale cuando Manuela o el asesor lo confirman.
  if (temperatura) await db.update(candidatos).set({ valoracion: temperatura.valor }).where(and(eq(candidatos.id, candidatoId), eq(candidatos.empresaId, empresaId)));
  await repo.crear("tareas", { asunto: `Contactar a ${nombreVisible} (${fuente})`, tipo: "llamada", fechaVencimiento: fechaLocal(), prioridad: "alta", quienObjeto: "candidatos", quienId: candidatoId }, asesor?.usuarioId ?? responsable);
  if (asesor) await avisar(asesor.usuarioId, `Nuevo lead para ti: ${nombreVisible}`, `${o.llegada ? `Por ${fuente}` : `Por el formulario «${fuente}»`}${lead.interes ? ` · ${lead.interes}` : ""}`, `/ventas/o/candidatos/${candidatoId}`);
  if (referente?.propietarioId) await avisar(referente.propietarioId, `${referente.nombre} te refirió a ${nombreVisible}`, null, `/ventas/o/candidatos/${candidatoId}`);
  // Meta: de dónde vino y el aviso de «Lead» (con el mismo id del píxel del navegador, para que no se cuente dos veces).
  await registrarToque(empresaId, candidatoId, o);
  if (o.atribucion) await guardarAtribucion(empresaId, candidatoId, o.atribucion);
  if (!o.sinMeta) await enviarEventoDeLead(empresaId, candidatoId, "Lead", { ip: o.ip });
  return { candidatoId, nuevo: true };
}

/** El aviso a los administradores de la empresa: llegó un lead nuevo o alguien volvió a escribir. */
export async function avisarAdminsDelLead(empresaId: string, envio: EnvioValido, fuente: string, candidatoId: string, nuevo: boolean): Promise<void> {
  const db = await bd();
  const admins = await adminsDe(empresaId);
  const destino = admins.length ? admins : await db.select({ id: usuarios.id }).from(usuarios).where(eq(usuarios.empresaId, empresaId)).limit(1);
  const nombreVisible = nombreVisibleDe(envio);
  const interes = envio.lead.interes;
  for (const a of destino) {
    await db.insert(notificaciones).values({
      usuarioId: a.id,
      titulo: nuevo ? `Nuevo lead: ${nombreVisible}` : `${nombreVisible} volvió a escribir`,
      cuerpo: `Por «${fuente}»${interes ? ` · ${interes}` : ""}`,
      enlace: `/ventas/o/candidatos/${candidatoId}`,
    });
  }
}

async function adminsDe(empresaId: string) {
  const db = await bd();
  return db.select({ id: usuarios.id }).from(usuarios).where(and(eq(usuarios.empresaId, empresaId), eq(usuarios.rol, "admin")));
}

function nombreVisibleDe(envio: EnvioValido): string {
  return [envio.lead.nombre, envio.lead.apellidos].filter((x) => x && x !== "(sin apellido)").join(" ") || "Alguien";
}
