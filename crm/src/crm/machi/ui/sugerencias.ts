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
    puede(rol, "escribir") && { texto: "Llamar a los leads nuevos", icono: "PhoneCall", atajo: "nuevos" },
    { texto: "Reporte de la semana", icono: "BarChart3", atajo: "semana" },
    { texto: "¿Qué leads puedo retomar?", icono: "RotateCcw", atajo: "reactivar" },
    conIa && puede(rol, "formularios") && { texto: "¿Qué canal nos trajo más citas este mes?", icono: "Share2" },
    !conIa && puede(rol, "formularios") && { texto: "¿Cómo creo un formulario?", icono: "ClipboardList", atajo: "ayuda:formularios" },
    !conIa && puede(rol, "importar") && { texto: "¿Cómo subo un Excel con leads?", icono: "Upload", atajo: "ayuda:importar" },
    { texto: "¿Cómo encuentro algo rápido?", icono: "Search", atajo: "ayuda:buscar" },
  ];
  return s.filter((x) => x !== false).slice(0, 6);
}

/** Los botones de una charla nueva. Se tocan y pasan: no hay que escribir ni saber cómo se pide. */
export interface Accion extends Sugerencia {
  /** Qué va a pasar al tocarlo. */
  que: string;
}
export function acciones(rol: string, conIa: boolean): Accion[] {
  const a: (Accion | false)[] = [
    puede(rol, "escribir") && { texto: "Llamar a los leads nuevos", que: "Los que nadie ha llamado, en fila", icono: "PhoneCall", atajo: "nuevos" },
    { texto: puede(rol, "ver_todo") ? "Reporte de la semana" : "Cómo me fue esta semana", que: "Leads, citas y cómo van", icono: "BarChart3", atajo: "semana" },
    puede(rol, "automatizar") && { texto: "Crear un flujo para mis clientes", que: "Que el CRM haga cosas solo", icono: "Workflow", atajo: "flujo" },
    puede(rol, "formularios") && { texto: "Empezar de cero", que: "Qué me falta y en qué orden", icono: "Rocket", atajo: "empezar" },
    puede(rol, "importar") && { texto: "Subir mi lista de Excel", que: "Te guío mientras la subes", icono: "Upload", atajo: "abrir:importar" },
    conIa && puede(rol, "formularios") ? { texto: "Crear un formulario", que: "Para recibir interesados", icono: "ClipboardList" } : puede(rol, "escribir") && { texto: "Crear un lead", que: "Con nombre y teléfono", icono: "UserPlus", atajo: "abrir:nuevo_lead" },
    { texto: "Cómo va mi día", que: "Citas, tareas y pendientes", icono: "CalendarCheck", atajo: "hoy" },
    { texto: "A quién puedo retomar", que: "Los que nadie ha vuelto a llamar", icono: "RotateCcw", atajo: "reactivar" },
  ];
  return a.filter((x) => x !== false).slice(0, 6);
}

export interface Encargo {
  titulo: string;
  icono: string;
  /** Con lo que empieza la frase en la caja: la persona solo la termina. */
  empieza: string;
}
/** Lo que necesita un dato más: se toca y la frase queda empezada. */
export function encargos(rol: string, perfil: string): Encargo[] {
  const e: (Encargo | false)[] = [
    puede(rol, "escribir") && { titulo: "Llamar a un número", icono: "Phone", empieza: "Quiero llamar al " },
    puede(rol, "escribir") && { titulo: "Agendar una cita", icono: "CalendarPlus", empieza: "Agéndame una visita con " },
    puede(rol, "escribir") && { titulo: "Escribir un WhatsApp", icono: "MessageSquare", empieza: "Escríbele un WhatsApp a " },
    puede(rol, "repartir") && { titulo: "Repartir leads", icono: "ArrowRightLeft", empieza: "Asigna los leads sin asesor a " },
    perfil === "machea" && puede(rol, "repartir") && { titulo: "Mover la prospección", icono: "Target", empieza: "Reparte las mejores constructoras de Bogotá: " },
    puede(rol, "equipo") && { titulo: "Invitar a alguien", icono: "Users", empieza: "Invita al equipo a " },
    puede(rol, "escribir") && { titulo: "Preparar un agente de voz", icono: "Bot", empieza: "Prepárame un agente de voz para " },
  ];
  return e.filter((x) => x !== false).slice(0, 6);
}
