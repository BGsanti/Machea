import { puede, type Permiso } from "@/auth/permisos";

/** Cómo se hace cada cosa en el CRM. Lo usan los botones de Machi y la IA: si cambia una pantalla, se cambia aquí. */
export interface TemaAyuda {
  titulo: string;
  texto: string;
  enlace?: { texto: string; href: string };
  permiso?: Permiso;
  /** Palabras con las que se encuentra sin IA. */
  claves: string[];
}

export const AYUDA = {
  calificar: {
    titulo: "¿Cómo califico mis leads?",
    texto: "Abre «Calificar leads». Te los muestra uno por uno: dices si califica, si no, si lo retomas más adelante o si no contestó, y pasa solo al siguiente. Si te equivocas, puedes deshacer.",
    enlace: { texto: "Calificar leads", href: "/calificar" },
    permiso: "escribir",
    claves: ["calificar", "califico", "calificado"],
  },
  crear_lead: {
    titulo: "¿Cómo creo un lead?",
    texto: "Con «Crear», arriba en cualquier pantalla: basta el nombre y el teléfono. Si quieres, con «Crear y agendar» le pones la cita de una vez. También me lo puedes dictar y yo te lo dejo listo para confirmar.",
    enlace: { texto: "Nuevo lead", href: "/ventas/o/candidatos?nuevo=1" },
    permiso: "escribir",
    claves: ["crear", "nuevo", "agregar", "lead"],
  },
  importar: {
    titulo: "¿Cómo subo un Excel con leads?",
    texto: "En Leads, con «Importar». Recibe Excel o CSV, hasta 5.000 filas por archivo, y la primera fila debe tener los nombres de las columnas. A quien ya tengas no lo duplica.",
    enlace: { texto: "Importar leads", href: "/ventas/o/candidatos?importar=1" },
    permiso: "importar",
    claves: ["importar", "excel", "csv", "subir", "archivo"],
  },
  formularios: {
    titulo: "¿Cómo creo un formulario?",
    texto: "En Formularios. Si subes tus proyectos (CSV, Excel o JSON) se crean solos el formulario general y el de cada proyecto. También puedes empezar desde una plantilla: queda en borrador hasta que lo revises y lo publiques.",
    enlace: { texto: "Ir a Formularios", href: "/formularios" },
    permiso: "formularios",
    claves: ["formulario", "formularios", "proyecto", "proyectos", "catalogo", "publicar"],
  },
  sitio_web: {
    titulo: "¿Cómo conecto el formulario de mi página web?",
    texto: "En Formularios, en «Conecta el formulario que ya tienes en tu sitio». Ahí están los pasos.",
    enlace: { texto: "Ir a Formularios", href: "/formularios" },
    permiso: "formularios",
    claves: ["sitio", "web", "pagina", "conectar"],
  },
  marca: {
    titulo: "¿Cómo pongo mi logo y mis colores?",
    texto: "En Formularios, en «Tu marca». Se aplican a tus formularios y a las páginas de tus proyectos.",
    enlace: { texto: "Tu marca", href: "/formularios/marca" },
    permiso: "formularios",
    claves: ["logo", "marca", "color", "colores", "tipografia"],
  },
  canales: {
    titulo: "¿De dónde vienen mis leads?",
    texto: "Canales te muestra por dónde llegó cada uno y qué campaña trae los que sí agendan. Si anotas cuánto invertiste, también ves cuánto te cuesta cada lead y cada cita.",
    enlace: { texto: "Ir a Canales", href: "/canales" },
    permiso: "formularios",
    claves: ["canal", "canales", "campana", "pauta", "portal", "portales", "inversion", "vienen"],
  },
  facebook: {
    titulo: "¿Cómo conecto Facebook?",
    texto: "En Conexiones, en «Facebook e Instagram». Te lleva a Facebook, eliges tus páginas y vuelves. Necesitas ser administrador de la página. Desde ahí los leads de tus formularios instantáneos entran solos.",
    enlace: { texto: "Ir a Conexiones", href: "/conexiones" },
    permiso: "configurar",
    claves: ["facebook", "instagram", "meta", "anuncios"],
  },
  otro_crm: {
    titulo: "¿Cómo traigo los leads de mi CRM anterior?",
    texto: "En Conexiones, en «Tu CRM anterior»: pegas una clave una sola vez, o exportas tu lista a Excel o CSV y la subes. No se duplica a nadie y nadie recibe llamadas ni mensajes por esto.",
    enlace: { texto: "Ir a Conexiones", href: "/conexiones" },
    permiso: "importar",
    claves: ["crm", "anterior", "hubspot", "traer", "migrar"],
  },
  reactivar: {
    titulo: "¿Cómo retomo leads viejos?",
    texto: "En «Reactivar leads fríos» eliges hace cuánto nadie los toca y los repartes como llamadas para tu equipo. No incluye a quien pidió que no lo contacten.",
    enlace: { texto: "Reactivar leads", href: "/conexiones/reactivar" },
    permiso: "repartir",
    claves: ["reactivar", "viejos", "frios", "retomar"],
  },
  equipo: {
    titulo: "¿Cómo invito a mi equipo?",
    texto: "En Equipo, con «Invitar a alguien». Eliges su rol y te da un enlace para mandarle; se muestra una sola vez. Ahí mismo decides si los leads nuevos se reparten por turnos entre los asesores.",
    enlace: { texto: "Ir a Equipo", href: "/equipo" },
    permiso: "equipo",
    claves: ["equipo", "invitar", "asesor", "asesores", "rol", "repartir", "reparto", "usuario"],
  },
  meta_pixel: {
    titulo: "¿Para qué sirve el píxel de Meta?",
    texto: "Para contarle a Meta quién llegó, quién agendó y quién compró, y que tus anuncios busquen más personas así. Se conecta en Canales, en «Meta: píxel y eventos». Ahí también creas tus propios eventos (por ejemplo, cuando un lead pasa a una etapa) y ves cuáles recibió Meta.",
    enlace: { texto: "Ir a Meta", href: "/canales/meta" },
    permiso: "configurar",
    claves: ["pixel", "conversiones", "evento", "eventos", "senal"],
  },
  agenda: {
    titulo: "¿Dónde veo mis citas?",
    texto: "En Agenda, por día o por semana. Si me dices con quién y a qué hora, te dejo la cita lista para confirmar. El CRM no le avisa a la persona: eso lo haces tú.",
    enlace: { texto: "Ir a la Agenda", href: "/ventas/p/calendario" },
    claves: ["agenda", "cita", "citas", "visita", "calendario"],
  },
  creditos: {
    titulo: "¿Cómo funcionan los créditos?",
    texto: "Las llamadas, los WhatsApp, las automatizaciones y mis respuestas con IA gastan créditos. En Consumo ves cuántos llevas y en qué se fueron. El contador vuelve a cero el primer día de cada mes. Mis botones no gastan.",
    enlace: { texto: "Ver el consumo", href: "/consumo" },
    permiso: "configurar",
    claves: ["credito", "creditos", "consumo", "gasto", "plan"],
  },
  buscar: {
    titulo: "¿Cómo encuentro algo rápido?",
    texto: "Con el buscador de arriba (Ctrl + K; en Mac, ⌘ + K) llegas a cualquier lead o pantalla. Con «?» ves todos los atajos y con Ctrl + J (en Mac, ⌘ + J) me abres a mí.",
    claves: ["buscar", "buscador", "encontrar", "atajo", "atajos"],
  },
  empezar: {
    titulo: "¿Por dónde empiezo?",
    texto: "Toca «Empezar de cero» en una charla nueva: miro qué te falta (marca, formulario, tu lista de gente, equipo) y lo hacemos paso a paso, en orden.",
    claves: ["empezar", "comenzar", "primero", "cero", "inicio"],
  },
  llamar: {
    titulo: "¿Cómo llamo a mis leads?",
    texto: "Toca «Llamar a los leads nuevos» en una charla nueva. Te los pongo en fila con su botón para llamar y para WhatsApp. Al colgar me dices cómo te fue y yo lo anoto. Desde el celular marca directo; desde el computador se abre el programa con el que llames.",
    claves: ["llamar", "llamo", "llamadas", "telefono", "marcar"],
  },
  flujos: {
    titulo: "¿Qué es un flujo?",
    texto: "Algo que el CRM hace solo cuando pasa algo. Por ejemplo: cuando llega un lead, le deja al asesor la tarea de llamarlo ese día. No le escribe ni llama al lead. Los ves en Automatización.",
    enlace: { texto: "Ver las automatizaciones", href: "/automatizacion/o/flujos" },
    permiso: "automatizar",
    claves: ["flujo", "flujos", "automatico", "automatizacion", "automatizar"],
  },
  reportes: {
    titulo: "¿Dónde veo mis números?",
    texto: "Toca «Reporte de la semana» en una charla nueva: leads, citas, demora en llamar, canales y asesores, comparado con la semana anterior. Tus informes guardados están en Análisis.",
    enlace: { texto: "Ir a Análisis", href: "/ventas/p/analisis" },
    claves: ["reporte", "reportes", "informe", "informes", "numeros", "graficas"],
  },
  agentes: {
    titulo: "¿El agente de voz puede llamar a mis contactos?",
    texto: "Desde esta charla todavía no: las llamadas del agente las arma y las enciende el equipo de Machea. Lo que sí hago ya: ponerte a tus leads en fila para que los llames tú con un botón, y dejar escrito el encargo del agente (para qué es, a quién le habla y qué tiene que averiguar) para que lo mandes a equipo@machea.co.",
    claves: ["agente", "agentes", "voz", "guion", "robot", "bot"],
  },
} satisfies Record<string, TemaAyuda>;

export type TemaId = keyof typeof AYUDA;
export const TEMAS = Object.keys(AYUDA) as [TemaId, ...TemaId[]];
export const temaDe = (id: TemaId): TemaAyuda => AYUDA[id];

/** El enlace de un tema, solo si su rol puede abrir esa pantalla. */
export const enlaceDe = (id: TemaId, rol: string) => {
  const t = temaDe(id);
  return t.enlace && (!t.permiso || puede(rol, t.permiso)) ? [t.enlace] : [];
};

const palabras = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .split(/[^a-z0-9]+/)
    .filter(Boolean);

/** Sin IA: los temas que más se parecen a lo que escribió, el mejor primero. */
export function buscarAyuda(pregunta: string, max = 3): TemaId[] {
  const q = new Set(palabras(pregunta));
  return TEMAS.map((id) => ({ id, n: temaDe(id).claves.filter((c) => q.has(c)).length }))
    .filter((x) => x.n)
    .sort((a, b) => b.n - a.n)
    .slice(0, max)
    .map((x) => x.id);
}
