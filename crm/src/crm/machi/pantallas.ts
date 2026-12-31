import type { Permiso } from "@/auth/permisos";

/**
 * Las pantallas del CRM que Machi abre al lado de la charla y cómo guía en cada una. Sin base de datos ni React: lo usan el
 * servidor (qué puede abrir cada rol) y la ventana (qué señalar).
 *
 * `senala` es el texto, la etiqueta o el nombre accesible de lo que hay que tocar; si hay varias opciones, gana la primera que esté
 * en pantalla. Con `toca`, Machi puede tocarlo por la persona: solo para cosas que ABREN algo. Guardar, publicar, invitar o borrar
 * siempre lo toca la persona (hay una prueba que lo vigila).
 */
export interface PasoGuia {
  texto: string;
  senala?: string[];
  toca?: boolean;
}
export interface Pantalla {
  titulo: string;
  ruta: string;
  permiso?: Permiso;
  soloMachea?: boolean;
  /** Se abre sobre algo concreto (un lead, un formulario): su id va al final de la ruta. */
  de?: "L" | "F";
  /** Lo que Machi puede escribir ahí: nombre para la IA y la etiqueta del campo en la pantalla. */
  llena?: Record<string, string[]>;
  /** Lo que se llena está en un formulario que se abre encima: fuera de él no se escribe ni se señala nada. */
  emergente?: boolean;
  pasos: PasoGuia[];
}

export const PANTALLAS = {
  inicio: { titulo: "Inicio", ruta: "/inicio", pasos: [{ texto: "Aquí ves lo de hoy: a quién llamar, tus citas y lo que quedó pendiente." }] },
  leads: {
    titulo: "Tus leads",
    ruta: "/ventas/o/candidatos",
    pasos: [{ texto: "Estos son todos tus leads. Toca uno para ver qué contestó y en qué va." }, { texto: "Aquí buscas a alguien por su nombre o su teléfono.", senala: ["Buscar en esta lista", "Buscar"] }],
  },
  lead: { titulo: "La ficha del lead", ruta: "/ventas/o/candidatos/", de: "L", pasos: [{ texto: "Esta es su ficha: sus datos, lo que contestó y todo lo que ha pasado con esa persona." }] },
  nuevo_lead: {
    titulo: "Crear un lead",
    ruta: "/ventas/o/candidatos?nuevo=1",
    emergente: true,
    permiso: "escribir",
    llena: { nombre: ["Nombre"], telefono: ["Teléfono"], interes: ["Qué busca (opcional)", "Qué necesita (opcional)"] },
    pasos: [
      { texto: "Escribe el nombre. Si ya me lo diste, lo pongo yo.", senala: ["Nombre"] },
      { texto: "Ahora su teléfono: con ese número lo vas a llamar.", senala: ["Teléfono"] },
      { texto: "Revisa y toca este botón. Con el otro también le pones la cita.", senala: ["Crear lead", "Crear"] },
    ],
  },
  importar: {
    titulo: "Subir una lista",
    ruta: "/ventas/o/candidatos?importar=1",
    emergente: true,
    permiso: "importar",
    pasos: [
      { texto: "Elige tu archivo de Excel o CSV. La primera fila debe tener los nombres de las columnas.", senala: ["Elige un archivo"] },
      { texto: "Mira que cada columna quede con el dato que es y toca «Importar». A quien ya tengas no lo repite.", senala: ["Importar"] },
    ],
  },
  calificar: { titulo: "Calificar leads", ruta: "/calificar", permiso: "escribir", pasos: [{ texto: "Te los muestro uno por uno. Dime si te sirve, si no, o si lo retomas después; pasa solo al siguiente." }] },
  agenda: { titulo: "Tu agenda", ruta: "/ventas/p/calendario", pasos: [{ texto: "Tus citas por día o por semana. Toca una hora vacía para poner una cita ahí." }] },
  tareas: { titulo: "Tus tareas", ruta: "/ventas/o/tareas", pasos: [{ texto: "Lo que tienes pendiente. Al terminar una, márcala como completada." }] },
  formularios: { titulo: "Formularios", ruta: "/formularios", permiso: "formularios", pasos: [{ texto: "Por aquí entran tus leads. Toca un formulario para cambiarlo o copiar su enlace." }] },
  formulario: { titulo: "El formulario", ruta: "/formularios/", de: "F", permiso: "formularios", pasos: [{ texto: "Aquí cambias las preguntas y los textos. Cuando esté listo, publícalo." }] },
  marca: {
    titulo: "Tu logo y tus colores",
    ruta: "/formularios/marca",
    permiso: "formularios",
    pasos: [{ texto: "Escribe tu página web y toca «Traer mi marca»: saco los colores y el logo. Si no tienes, sigue y elígelos abajo.", senala: ["¿Tienes sitio web?"] }, { texto: "Cuando te guste cómo se ve, toca «Guardar».", senala: ["Guardar marca", "Guardar"] }],
  },
  canales: { titulo: "Canales", ruta: "/canales", permiso: "formularios", pasos: [{ texto: "De dónde llega cada lead y cuál canal trae los que sí agendan." }] },
  conexiones: { titulo: "Conexiones", ruta: "/conexiones", pasos: [{ texto: "Aquí conectas Facebook, tu CRM anterior y Claude. Cada uno te pide entrar con tu cuenta: eso lo haces tú." }] },
  reactivar: { titulo: "Reactivar leads fríos", ruta: "/conexiones/reactivar", permiso: "repartir", pasos: [{ texto: "Elige hace cuánto nadie los toca y cuántas llamadas al día por asesor." }] },
  equipo: { titulo: "Tu equipo", ruta: "/equipo", permiso: "equipo", pasos: [{ texto: "Tu gente y qué puede hacer cada quien." }, { texto: "Con este botón invitas a alguien más.", senala: ["Invitar a alguien", "Invitar"], toca: true }] },
  automatizaciones: { titulo: "Automatizaciones", ruta: "/automatizacion/o/flujos", permiso: "automatizar", pasos: [{ texto: "Tus flujos: lo que el CRM hace solo cuando pasa algo." }] },
  nuevo_proyecto: {
    titulo: "Crear un proyecto",
    ruta: "/ventas/o/proyectos?nuevo=1",
    emergente: true,
    permiso: "catalogo",
    llena: { nombre: ["Nombre del proyecto"], ciudad: ["Ciudad"], barrio: ["Barrio o zona"], precio: ["Precio desde"] },
    pasos: [{ texto: "Empieza por el nombre del proyecto.", senala: ["Nombre del proyecto"] }, { texto: "Lo demás es opcional. Al terminar, toca «Guardar».", senala: ["Guardar"] }],
  },
  proyectos: { titulo: "Tus proyectos", ruta: "/ventas/o/proyectos", permiso: "catalogo", pasos: [{ texto: "Los proyectos que vendes. Los formularios y los leads los usan." }] },
  informes: { titulo: "Análisis", ruta: "/ventas/p/analisis", pasos: [{ texto: "Tus informes guardados y sus gráficas." }] },
  configuracion: { titulo: "Configuración", ruta: "/configuracion", permiso: "configurar", pasos: [{ texto: "Los datos de tu empresa y cómo se reparten los leads." }] },
  consumo: { titulo: "Consumo", ruta: "/consumo", permiso: "configurar", pasos: [{ texto: "Los créditos que llevas este mes y en qué se fueron." }] },
  prospeccion: { titulo: "Prospección", ruta: "/prospeccion", soloMachea: true, pasos: [{ texto: "Las empresas a las que les queremos vender y qué sigue con cada una." }] },
} satisfies Record<string, Pantalla>;

export type PantallaId = keyof typeof PANTALLAS;
export const IDS_PANTALLA = Object.keys(PANTALLAS) as [PantallaId, ...PantallaId[]];
export const pantallaDe = (id: PantallaId): Pantalla => PANTALLAS[id];
