import type { Canal } from "./secuencia";

/** Los mensajes aprobados para prospectar. Salen llenos con el nombre y la empresa, y se pueden cambiar antes de enviarlos. */

export interface DatosMensaje {
  /** Nombre de pila de la persona, o null si no la conocemos. */
  nombre: string | null;
  empresa: string;
  constructora: boolean;
  /** Quien escribe. */
  yo: string;
}
export interface Mensaje {
  id: string;
  titulo: string;
  asunto?: string;
  texto: string;
}

const RETIRO = "Si prefiere que no le escriba más, respóndame «no» y lo retiro de la lista.";
/** LinkedIn corta las invitaciones más largas. */
export const MAX_INVITACION = 300;

export function mensajesDe(canal: Canal, d: DatosMensaje, paso = 0): Mensaje[] {
  const hola = d.nombre ? `Hola, ${d.nombre}` : "Hola";
  const equipo = d.nombre ? `Hola, ${d.nombre}:` : `Hola, equipo de ${d.empresa}:`;
  const firma = `${d.yo}\nMachea · www.machea.co`;
  if (canal === "linkedin") {
    const invitacion: Mensaje = {
      id: "invitacion",
      titulo: "Invitación",
      texto: `${hola}. Soy ${d.yo}, de Machea. Ayudamos a inmobiliarias y constructoras a que ningún lead de su pauta se quede sin llamar. Me gustaría conectar.`,
    };
    const primero: Mensaje = {
      id: "primero",
      titulo: "Ya nos sigue",
      texto: `${hola}. Soy ${d.yo}, de Machea. Gracias por seguirnos. Ayudamos a constructoras e inmobiliarias a que ningún lead se quede sin llamar: los llamamos con IA, los filtramos y su asesor de ventas recibe la ficha con la cita.\n\nEn enero vamos a realizar demos gratis de 25 minutos para revisar cada caso. ¿Le interesaría ser parte?\nGracias, muy amable.`,
    };
    const seguimiento: Mensaje = {
      id: "seguimiento",
      titulo: "Seguimiento",
      texto: `${d.nombre ? `${d.nombre}, le` : "Le"} dejo un dato: contactar un lead a los 5 minutos, y no a los 30, multiplica por 21 la probabilidad de calificarlo (Oldroyd, 2007). ¿Quiere que miremos cómo están en ${d.empresa}? Si no es el momento, no hay problema.`,
    };
    return paso >= 1 ? [seguimiento, primero, invitacion] : [invitacion, primero, seguimiento];
  }
  if (canal === "correo") {
    const general: Mensaje = {
      id: "general",
      titulo: "Primer correo",
      asunto: `leads de ${d.empresa}`,
      texto: `${equipo}\n\n¿Cuánto tardan en ${d.empresa} en llamar a una persona que deja sus datos por un inmueble?\n\nEn Machea atendemos esos leads: los llamamos con una asistente virtual, los filtramos y su asesor recibe la ficha con la cita.\n\n¿Le sirve una demo gratis de 25 minutos en enero? Miramos su caso y le decimos con franqueza si le sirve o no.\n\n${firma}\n\n${RETIRO}`,
    };
    const proyectos: Mensaje = {
      id: "proyectos",
      titulo: "Constructoras",
      asunto: "los leads de sus proyectos",
      texto: `${equipo}\n\nUna campaña de un proyecto puede traer muchos registros, pero no todos buscan de verdad ni pueden comprar. Mientras el asesor los filtra, los buenos se enfrían.\n\nEn Machea hacemos ese primer filtro: los llamamos con una asistente virtual y al asesor le llega la ficha de cada interesado, con la cita.\n\n¿Lo vemos con uno de sus proyectos en una demo gratis de 25 minutos?\n\n${firma}\n\n${RETIRO}`,
    };
    const corto: Mensaje = {
      id: "corto",
      titulo: "Corto",
      asunto: "una pregunta",
      texto: `${equipo}\n\n¿Alcanzan a llamar a todos los leads que les entran en ${d.empresa}?\n\nSi la respuesta es «no siempre», me gustaría mostrarle cómo lo resolvemos. Son 25 minutos, gratis, en enero.\n\n¿Le interesa?\n\n${firma}\n\n${RETIRO}`,
    };
    return d.constructora ? [proyectos, general, corto] : [general, corto];
  }
  if (canal === "llamada") {
    return [
      {
        id: "guion",
        titulo: "Guion de 20 segundos",
        texto: `Buenas${d.nombre ? `, ${d.nombre}` : ""}. Soy ${d.yo}, de Machea. Lo llamo porque trabajamos con el primer contacto de los leads: los llamamos con IA, los filtramos y su asesor recibe la ficha con la cita. Quiero saber si eso hoy es un problema en ${d.empresa} o si ya lo tienen resuelto.`,
      },
      { id: "recepcion", titulo: "Si contesta recepción", texto: "¿Con quién puedo hablar del manejo de los leads de ventas? ¿A qué hora lo encuentro?" },
      { id: "objeciones", titulo: "Si pregunta el precio", texto: "Desde $690.000 al mes, con IVA. La demo es gratis: son 25 minutos y miramos su caso." },
    ];
  }
  if (canal === "whatsapp") {
    return [
      {
        id: "whatsapp",
        titulo: "Después de hablar",
        texto: `${hola}. Soy ${d.yo}, de Machea. Le escribo por lo que hablamos: llamamos a sus leads con IA, los filtramos y su asesor recibe la ficha con la cita. La demo gratis dura 25 minutos. ¿Qué día le sirve?`,
      },
    ];
  }
  return [];
}

export const nombreDePila = (n: string | null | undefined) => n?.trim().split(/\s+/)[0] || null;
