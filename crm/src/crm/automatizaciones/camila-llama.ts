import { and, eq, inArray } from "drizzle-orm";
import { bd } from "@/db/cliente";
import { candidatos, empresaFuentes, leadsMachea, tareas, usuarios } from "@/db/esquema";
import { leadsFrios } from "../conexiones/reactivar";
import { pedirAlServicio, ServicioNoDisponible } from "../quiz/servicio";
import { avisar } from "../servidor/reparto";
import type { Automatizaciones } from "./ajustes";

/**
 * «Que Camila los llame sola»: los leads fríos pasan a su cola de llamadas en el backend (POST /api/servicio/reactivar).
 * Aquí no se llama: llama la cola, en horario legal, con sus topes y solo si el servidor tiene CAPTACION_REACTIVAR=true.
 * Es solo para la empresa de Machea: Camila habla en nombre de Machea y lo que pasa en la llamada vuelve a su CRM.
 */

/** ¿Es la empresa de Machea? La misma regla de `empresaEsInterna` (servidor/consultas.ts), para una empresa dada. */
export async function esDeMachea(empresaId: string): Promise<boolean> {
  if (process.env.CRM_EMPRESA_INTERNA === "1" && process.env.NODE_ENV !== "production") return true;
  const db = await bd();
  const [f] = await db
    .select({ id: empresaFuentes.id })
    .from(empresaFuentes)
    .where(and(eq(empresaFuentes.empresaId, empresaId), eq(empresaFuentes.tipo, "interna")))
    .limit(1);
  return Boolean(f);
}

const POR_QUE_NO: Record<string, string> = {
  excluido: "pidió que no lo llamen o el número no sirve",
  ya_hablo: "ya dijo que no, o ya tiene una demo agendada",
  reciente: "se le llamó hace menos de un mes",
  invalido: "el teléfono no es un número colombiano válido",
};

export interface Encolados {
  enCola: number;
  /** Por qué no se pudo: se muestra y se le avisa a quien autorizó. */
  aviso?: string;
}

type Respuesta = { activo: boolean; resultados: { ref: string; estado: string }[] };

export async function reactivarConCamila(empresaId: string, ajustes: Automatizaciones, dia: string, ahora: Date): Promise<Encolados> {
  const { reactivar: r } = ajustes;
  if (!r.activo || !r.autorizadoPor || !r.autorizadoEn) return { enCola: 0 };
  const db = await bd();
  const [quien] = await db
    .select({ id: usuarios.id, nombre: usuarios.name })
    .from(usuarios)
    .where(and(eq(usuarios.empresaId, empresaId), eq(usuarios.id, r.autorizadoPor), eq(usuarios.activo, true)));
  if (!quien) return { enCola: 0 };

  const { filas } = await leadsFrios(empresaId, { dias: r.dias, de: "todos" }, r.porDia);
  if (!filas.length) return { enCola: 0 };
  const datos = await db
    .select({ id: candidatos.id, compania: candidatos.compania, ciudad: candidatos.ciudad, email: candidatos.email, origen: candidatos.origen })
    .from(candidatos)
    .where(and(eq(candidatos.empresaId, empresaId), inArray(candidatos.id, filas.map((f) => f.id))));
  const masDe = new Map(datos.map((d) => [d.id, d]));

  const noSePudo = async (aviso: string): Promise<Encolados> => {
    console.warn("[crm] Camila no tomó los leads fríos:", aviso);
    await avisar(quien.id, "Camila no pudo llamar a tus leads fríos", aviso, "/configuracion");
    return { enCola: 0, aviso };
  };

  // Se anota de quién es cada teléfono ANTES de mandarlo: lo que vuelva de Camila (ingesta.ts busca por teléfono) tiene
  // que caer en este mismo lead y no crear uno repetido.
  const vinculos = filas.map((f) => ({ empresaId, telefonoDigitos: f.telefono.replace(/\D/g, "").slice(-10), candidatoId: f.id }));
  await db.insert(leadsMachea).values(vinculos).onConflictDoNothing();

  let respuesta;
  try {
    respuesta = await pedirAlServicio<Respuesta>("/reactivar", {
      autorizado_por: quien.nombre,
      autorizado_en: r.autorizadoEn,
      whatsapp_tras_intento: r.whatsapp ?? null,
      leads: filas.map((f) => {
        const d = masDe.get(f.id);
        return {
          ref: f.id,
          telefono: f.telefono,
          empresa: (d?.compania || f.nombre).slice(0, 200),
          nombre: f.nombre.slice(0, 120),
          ciudad: d?.ciudad?.slice(0, 120) ?? null,
          correo: d?.email?.slice(0, 254) ?? null,
          pidio_demo: d?.origen === "demo_web",
        };
      }),
    });
  } catch (e) {
    if (!(e instanceof ServicioNoDisponible)) throw e;
    return noSePudo("El servidor de llamadas no respondió. Mañana se intenta de nuevo.");
  }
  if (respuesta.status !== 200) return noSePudo("El servidor de llamadas no aceptó el pedido.");
  if (!respuesta.datos.activo) return noSePudo("Las llamadas de reactivación están apagadas en el servidor.");

  // La constancia queda en la ficha de cada lead como tarea ya hecha: nadie tiene que llamar además, y mientras cuente
  // como movimiento reciente no se le vuelve a tomar.
  const porRef = new Map(filas.map((f) => [f.id, f]));
  const notas = respuesta.datos.resultados.flatMap((x) => {
    const lead = porRef.get(x.ref);
    if (!lead) return [];
    const entra = x.estado === "en_cola";
    return [{
      empresaId,
      propietarioId: lead.propietarioId ?? quien.id,
      creadoPorId: quien.id,
      asunto: `${entra ? "Camila va a llamar a" : "Camila no llamó a"} ${lead.nombre}`,
      tipo: "llamada",
      prioridad: "normal",
      estado: "completada",
      completadaEn: ahora,
      fechaVencimiento: dia,
      comentarios: [
        entra ? "Quedó en la cola de llamadas. Lo que pase en la llamada aparece en esta ficha." : `No entró a la cola: ${POR_QUE_NO[x.estado] ?? x.estado}.`,
        `Autorización declarada por ${quien.nombre} el ${r.autorizadoEn}.`,
      ].join("\n"),
      quienObjeto: "candidatos",
      quienId: lead.id,
      origenExterno: `camila:${lead.id}:${dia}`,
    }];
  });
  if (notas.length) await db.insert(tareas).values(notas).onConflictDoNothing();
  return { enCola: respuesta.datos.resultados.filter((x) => x.estado === "en_cola").length };
}
