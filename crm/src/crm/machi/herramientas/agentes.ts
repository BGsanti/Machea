import { z } from "zod";
import { obtenerConfiguracion } from "../../servidor/consultas";
import { ConVista, corto, definir, type HerramientaMachi } from "../nucleo";
import type { Vista } from "../tipos";

const lista = (max: number) => z.array(corto(300)).min(1).max(max);
const guiones = (x: string[]) => x.map((l) => `- ${l}`).join("\n");

/** Los agentes de voz y de texto los arma el equipo de Machea: Machi deja el encargo listo para mandarlo. No crea nada. */
export const AGENTES: HerramientaMachi[] = [
  definir({
    nombre: "preparar_agente",
    titulo: "Preparar un agente",
    descripcion: "Escribe el encargo completo de un agente de voz o de WhatsApp (a quién le habla, saludo, preguntas, qué hace según la respuesta) para mandárselo al equipo de Machea. NO crea el agente. Antes de usarla pregunta, todo en un solo mensaje, lo que falte: para qué es, a quién le habla, qué tiene que averiguar y qué hace si le interesa.",
    entrada: z.object({
      nombre: corto(60).describe("Cómo se llama el agente."),
      tipo: z.enum(["voz", "whatsapp"]),
      objetivo: corto(400),
      a_quien: corto(400).describe("A quién le habla y por qué lo llama o le escribe."),
      tono: corto(200),
      saludo: corto(500).describe("Lo primero que dice. Tiene que decir de qué empresa habla y que es un asistente virtual."),
      preguntas: lista(12),
      si_le_interesa: corto(400),
      si_no_le_interesa: corto(400),
      respuestas: z.array(z.object({ pregunta: corto(200), respuesta: corto(400) })).max(10).optional().describe("Solo con datos que la persona dio."),
      no_debe: lista(8).optional(),
      falta_definir: lista(8).optional().describe("Lo que la persona todavía tiene que contestar."),
    }),
    grupo: "agentes",
    async hacer(a) {
      const { nombreEmpresa } = await obtenerConfiguracion();
      const secciones = [
        { titulo: "Para qué es", texto: a.objetivo },
        { titulo: "A quién le habla", texto: a.a_quien },
        { titulo: "Cómo habla", texto: a.tono },
        { titulo: "Saludo", texto: a.saludo },
        { titulo: "Qué pregunta", texto: a.preguntas.map((p, i) => `${i + 1}. ${p}`).join("\n") },
        { titulo: "Si le interesa", texto: a.si_le_interesa },
        { titulo: "Si no le interesa", texto: a.si_no_le_interesa },
        ...(a.respuestas?.length ? [{ titulo: "Lo que le pueden preguntar", texto: a.respuestas.map((r) => `- ${r.pregunta}\n  ${r.respuesta}`).join("\n") }] : []),
        { titulo: "Lo que no hace", texto: guiones([...(a.no_debe ?? []), "No llama ni escribe fuera del horario que permite la ley.", "Si le piden no volver a contactar, lo respeta y lo deja anotado."]) },
        ...(a.falta_definir?.length ? [{ titulo: "Falta por definir", texto: guiones(a.falta_definir) }] : []),
      ];
      const vista: Vista = { tipo: "documento", titulo: `${a.nombre} · agente de ${a.tipo === "voz" ? "voz" : "WhatsApp"} de ${nombreEmpresa}`, nota: "Cópialo y mándalo a equipo@machea.co. El equipo de Machea lo arma y lo prueba contigo antes de encenderlo.", secciones };
      return new ConVista({ listo: true, instruccion: "El encargo ya se ve al lado. No lo repitas: di en una o dos líneas qué dejaste, qué falta definir y que lo copie y lo mande a Machea. El agente NO está creado." }, vista);
    },
  }),
];
