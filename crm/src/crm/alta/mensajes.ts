/**
 * Los mensajes de WhatsApp de cada empresa, ya redactados con su nombre. Meta tiene que aprobarlos antes de usarlos y
 * enviarlos a aprobación se hace en el panel de Dapta (su API no lo permite): esto deja listo el texto que se envía.
 *
 * Los nombres y las variables son los que manda el backend (backend/api/seguimiento.py). Reglas de Meta que cumplen: el
 * nombre va en minúsculas y con guiones bajos, y el texto no empieza ni termina con una variable.
 */

export interface MensajeWhatsApp {
  nombre: string;
  /** Categoría de Meta: los tres siguen una solicitud de la persona, no son publicidad. */
  categoria: "UTILITY";
  cuando: string;
  cuerpo: string;
  pie: string;
}

const PIE = "Responde NO MÁS si no quieres más mensajes.";

export function mensajesDeWhatsApp(empresa: string): MensajeWhatsApp[] {
  // Las llaves abrirían una variable que Meta no conoce.
  const nombre = empresa.replace(/[{}*_~`]/g, " ").replace(/\s+/g, " ").trim().slice(0, 60) || "nuestra empresa";
  return [
    {
      nombre: "contacto_no_logrado",
      categoria: "UTILITY",
      cuando: "Cuando no contesta la llamada",
      cuerpo: `Hola, {{nombre}}. Soy Manuela, la asistente virtual de ${nombre}. Te llamé por tu solicitud sobre {{proyecto}} y no logramos hablar. ¿Qué día y a qué hora te queda bien que te llamemos?`,
      pie: PIE,
    },
    {
      nombre: "resumen_y_ficha",
      categoria: "UTILITY",
      cuando: "Después de una llamada completa",
      cuerpo: `Hola, {{nombre}}. Gracias por hablar con ${nombre}. Esto fue lo que conversamos sobre {{proyecto}}: {{resumen}}\n\nSi algo no quedó bien, respóndenos por aquí y lo corregimos.`,
      pie: PIE,
    },
    {
      nombre: "cita_confirmada",
      categoria: "UTILITY",
      cuando: "Cuando queda una cita",
      cuerpo: `Hola, {{nombre}}. Tu cita con ${nombre} quedó para {{cita}}. Un asesor te contactará a esa hora. Si necesitas cambiarla, respóndenos por aquí.`,
      pie: PIE,
    },
  ];
}
