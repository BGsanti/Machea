import { puede } from "@/auth/permisos";

export interface Sugerencia {
  texto: string;
  icono: string;
  atajo?: string;
}
/** Preguntas de un toque. Las que tienen `atajo` no gastan IA. */
export function sugerencias(rol: string, conIa: boolean, enLead: boolean): Sugerencia[] {
  const s: (Sugerencia | false)[] = [
    conIa && enLead && { texto: "Resúmeme este lead", icono: "UserRound" },
    { texto: "¿Cómo va mi día?", icono: "CalendarCheck", atajo: "hoy" },
    { texto: "¿A quién llamo primero?", icono: "Phone", atajo: "llamar" },
    { texto: "¿Qué leads puedo retomar?", icono: "RotateCcw", atajo: "reactivar" },
    conIa && puede(rol, "formularios") && { texto: "¿Qué canal nos trajo más citas este mes?", icono: "Share2" },
    !conIa && puede(rol, "formularios") && { texto: "¿Cómo creo un formulario?", icono: "ClipboardList", atajo: "ayuda:formularios" },
    !conIa && puede(rol, "importar") && { texto: "¿Cómo subo un Excel con leads?", icono: "Upload", atajo: "ayuda:importar" },
    { texto: "¿Cómo encuentro algo rápido?", icono: "Search", atajo: "ayuda:buscar" },
  ];
  return s.filter((x) => x !== false).slice(0, 6);
}

export interface Encargo {
  titulo: string;
  ejemplo: string;
  icono: string;
  /** Con lo que empieza la frase en la caja: la persona solo la termina. */
  empieza: string;
}
/** Lo que más se le encarga, según lo que esta persona puede hacer. */
export function encargos(rol: string, perfil: string): Encargo[] {
  const e: (Encargo | false)[] = [
    puede(rol, "escribir") && { titulo: "Agendar una cita", ejemplo: "Visita con Laura el jueves a las 3", icono: "CalendarPlus", empieza: "Agéndame una visita con " },
    puede(rol, "escribir") && { titulo: "Registrar un lead", ejemplo: "Nombre, celular y qué busca", icono: "UserPlus", empieza: "Crea un lead: " },
    puede(rol, "repartir") && { titulo: "Repartir leads", ejemplo: "Los que no tienen asesor, entre dos", icono: "ArrowRightLeft", empieza: "Asigna los leads sin asesor a " },
    perfil === "machea" && puede(rol, "repartir") && { titulo: "Mover la prospección", ejemplo: "15 constructoras de Bogotá al día", icono: "Target", empieza: "Reparte las mejores constructoras de Bogotá: " },
    puede(rol, "formularios") && { titulo: "Crear un formulario", ejemplo: "Para un proyecto o una feria", icono: "ClipboardList", empieza: "Créame un formulario para " },
    puede(rol, "equipo") && { titulo: "Invitar a alguien", ejemplo: "Un asesor o un gerente nuevo", icono: "Users", empieza: "Invita al equipo a " },
    puede(rol, "escribir") && { titulo: "Preparar un agente", ejemplo: "El encargo listo para Machea", icono: "Bot", empieza: "Prepárame un agente de voz para " },
  ];
  return e.filter((x) => x !== false).slice(0, 6);
}
