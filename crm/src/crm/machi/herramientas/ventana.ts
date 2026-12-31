import { z } from "zod";
import { puede } from "@/auth/permisos";
import { obtenerConfiguracion } from "../../servidor/consultas";
import { listarFormularios } from "../../formularios/datos";
import { ConVista, corto, definir, elegir, ErrorHerramienta, leadDe, type HerramientaMachi } from "../nucleo";
import { IDS_PANTALLA, pantallaDe } from "../pantallas";
import { Cosa } from "../privacidad";
import { primerosPasos, textoDePasos } from "../primeros-pasos";

/** Lo que Machi abre al lado de la charla para hacerlo juntos. Abrir no cambia nada. */
export const VENTANA: HerramientaMachi[] = [
  definir({
    nombre: "abrir_pantalla",
    titulo: "Abrir la pantalla",
    descripcion: "Abre una pantalla del CRM al lado de la charla y guía a la persona paso a paso. Úsala si quiere verlo, hacerlo ella misma, no sabe cómo, o si falta una herramienta para lo que pide.",
    entrada: z.object({
      pantalla: z.enum(IDS_PANTALLA),
      de: corto(200).optional().describe("Para «lead» y «formulario»: cuál, con su ficha."),
      nombre: corto(200).optional().describe("nuevo_lead y nuevo_proyecto: lo que ya se sabe, para dejarlo escrito."),
      telefono: corto(40).optional(),
      interes: corto(200).optional(),
      ciudad: corto(100).optional(),
    }),
    grupo: "base",
    async hacer(a, u) {
      const p = pantallaDe(a.pantalla);
      if ((p.permiso && !puede(u.rol, p.permiso)) || (p.soloMachea && (await obtenerConfiguracion()).perfil !== "machea")) throw new ErrorHerramienta("Su rol no puede abrir esa pantalla. Que se lo pida a quien administra el equipo.");
      let ruta = p.ruta;
      if (p.de) {
        if (!a.de) throw new ErrorHerramienta("Falta decir cuál. Búscalo o pregúntalo.");
        ruta += p.de === "L" ? (await leadDe(z.uuid().safeParse(a.de).data ?? "")).id : elegir(await listarFormularios(), a.de, "formularios", (x) => new Cosa("F", x.id, x.nombre)).id;
      }
      const datos = Object.entries(a).filter(([k, v]) => v && p.llena?.[k]) as [string, string][];
      return new ConVista({ abierta: p.titulo, guia: p.pasos.map((x) => x.texto), ...(datos.length ? { escrito: datos.map(([k]) => k) } : {}) }, { tipo: "pantalla", pantalla: a.pantalla, ruta, ...(datos.length ? { llenar: Object.fromEntries(datos) } : {}) }, `Aquí está «${p.titulo}». ${p.pasos[0]?.texto ?? ""}`.trim());
    },
  }),
  definir({
    nombre: "primeros_pasos",
    titulo: "Mirar qué falta por configurar",
    descripcion: "Qué tiene lista esta empresa y qué le falta, en orden. Úsala si pregunta por dónde empezar, qué hacer primero o empezar de cero.",
    entrada: z.object({}),
    grupo: "base",
    async hacer(_a, u) {
      const v = await primerosPasos(u);
      return new ConVista({ pasos: v.pasos.map((x) => ({ paso: x.titulo, listo: x.hecho, que_es: x.texto })) }, v, textoDePasos(v));
    },
  }),
];
