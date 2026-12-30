import type { EnlaceNav } from "./apps";

/**
 * Qué cambia según el tipo de empresa. El CRM es el mismo para todas; cada perfil decide qué ve en la barra
 * lateral, qué catálogo tiene, qué columnas muestran sus leads, cómo se saluda el inicio y con qué plantillas de
 * formulario empieza.
 *
 * - inmobiliaria: vende y arrienda inmuebles de terceros. Catálogo: inmuebles (venta o arriendo, con su dueño).
 * - constructora: vende unidades de sus propios proyectos. Catálogo: proyectos (etapa, entrega, precios, subsidio).
 * - machea: Machea vendiéndole a inmobiliarias y constructoras. Sus leads son empresas, no compradores: la primera
 *   «empresa cliente» del producto somos nosotros.
 *
 * Los perfiles no cambian la base de datos: todas las empresas tienen las mismas tablas.
 */

export type PerfilId = "inmobiliaria" | "constructora" | "machea";

export interface EnlaceRapido {
  etiqueta: string;
  href: string;
  icono: string;
  primario?: boolean;
}

export interface Perfil {
  id: PerfilId;
  etiqueta: string;
  descripcion: string;
  /** El catálogo propio de este tipo de empresa, o null si no tiene. */
  catalogo: { objeto: "proyectos" | "inmuebles"; etiqueta: string; etiquetaPlural: string; icono: string } | null;
  /** Barra lateral, sin «Más herramientas». */
  nav: EnlaceNav[];
  leads: {
    columnas: string[];
    resaltados: string[];
    /** Cómo se llama a quien aparece en esta lista, en singular y plural. */
    singular: string;
    plural: string;
  };
  inicio: {
    /** Frase de apoyo bajo el saludo. */
    resumen: string;
    acciones: EnlaceRapido[];
  };
  /** Qué suele querer saber una persona de este tipo de empresa al llegar. */
  formulario: { plantillaInicial: string };
}

const inicio: EnlaceNav = { id: "inicio", etiqueta: "Inicio", icono: "House", href: "/inicio", prefijos: ["/inicio"] };
// El asistente en su propia pestaña. Desde cualquier otra pantalla se abre al lado con ⌘J.
const machi: EnlaceNav = { id: "machi", etiqueta: "Machi", icono: "Sparkles", href: "/machi", prefijos: ["/machi"] };
const leads = (etiqueta = "Leads"): EnlaceNav => ({ id: "leads", etiqueta, icono: "UserPlus", href: "/ventas/o/candidatos", prefijos: ["/ventas/o/candidatos", "/calificar"] });
const citas = (etiqueta = "Agenda"): EnlaceNav => ({
  id: "citas",
  etiqueta,
  icono: "CalendarDays",
  href: "/ventas/p/calendario",
  prefijos: ["/ventas/p/calendario", "/ventas/o/eventos"],
});
// Formularios es el corazón del producto: este botón NO se quita (hay una prueba que lo vigila).
const formularios: EnlaceNav = { id: "formularios", etiqueta: "Formularios", icono: "ClipboardList", href: "/formularios", prefijos: ["/formularios"] };
// De dónde llega cada lead: portales, pauta, WhatsApp…
const canales: EnlaceNav = { id: "canales", etiqueta: "Canales", icono: "Share2", href: "/canales", prefijos: ["/canales"] };
// Otros CRMs, Facebook y Claude, con un botón cada uno.
const conexiones: EnlaceNav = { id: "conexiones", etiqueta: "Conexiones", icono: "Plug", href: "/conexiones", prefijos: ["/conexiones"] };
const configuracion: EnlaceNav = { id: "configuracion", etiqueta: "Configuración", icono: "Settings", href: "/configuracion", prefijos: ["/configuracion", "/equipo", "/consumo", "/contrato"] };

// Solo Machea: las empresas a las que le queremos vender, antes de que sean leads.
const prospeccion: EnlaceNav = { id: "prospeccion", etiqueta: "Prospección", icono: "Target", href: "/prospeccion", prefijos: ["/prospeccion"] };

/** La barra de esta versión del CRM: la misma para toda empresa, sin catálogo, negocios, análisis ni automatización. */
const barra = (etiquetaCitas?: string): EnlaceNav[] => [inicio, machi, leads(), citas(etiquetaCitas), formularios, canales, conexiones, configuracion];

// El teléfono va debajo del nombre, no en su propia columna: así la tabla cabe entera y las acciones quedan a la vista.
const columnasCompradores = ["nombre", "interes", "estado", "valoracion", "canalId", "creadoEn", "propietarioId"];
const resaltadosCompradores = ["telefono", "email", "interes", "valoracion", "canalId"];

export const PERFILES: Record<PerfilId, Perfil> = {
  inmobiliaria: {
    id: "inmobiliaria",
    etiqueta: "Inmobiliaria",
    descripcion: "Vende y arrienda inmuebles de sus propietarios.",
    catalogo: { objeto: "inmuebles", etiqueta: "Inmueble", etiquetaPlural: "Inmuebles", icono: "Building2" },
    nav: barra(),
    leads: { columnas: columnasCompradores, resaltados: resaltadosCompradores, singular: "Lead", plural: "Leads" },
    inicio: {
      resumen: "Los interesados que llegaron, las visitas de la semana y lo que hay que llamar hoy.",
      acciones: [
        { etiqueta: "Nuevo lead", href: "/ventas/o/candidatos?nuevo=1", icono: "UserPlus", primario: true },
        { etiqueta: "Formularios", href: "/formularios", icono: "ClipboardList" },
        { etiqueta: "Ver agenda", href: "/ventas/p/calendario", icono: "CalendarDays" },
      ],
    },
    formulario: { plantillaInicial: "comprador" },
  },
  constructora: {
    id: "constructora",
    etiqueta: "Constructora",
    descripcion: "Vende las unidades de sus propios proyectos.",
    catalogo: { objeto: "proyectos", etiqueta: "Proyecto", etiquetaPlural: "Proyectos", icono: "HardHat" },
    nav: barra(),
    leads: { columnas: columnasCompradores, resaltados: resaltadosCompradores, singular: "Lead", plural: "Leads" },
    inicio: {
      resumen: "Los interesados por cada proyecto, las visitas a la sala de ventas y lo que hay que llamar hoy.",
      acciones: [
        { etiqueta: "Nuevo lead", href: "/ventas/o/candidatos?nuevo=1", icono: "UserPlus", primario: true },
        { etiqueta: "Formularios", href: "/formularios", icono: "ClipboardList" },
        { etiqueta: "Ver agenda", href: "/ventas/p/calendario", icono: "CalendarDays" },
      ],
    },
    formulario: { plantillaInicial: "proyecto" },
  },
  machea: {
    id: "machea",
    etiqueta: "Machea (ventas B2B)",
    descripcion: "Machea vendiéndole a inmobiliarias y constructoras: sus leads son empresas.",
    catalogo: null,
    nav: [inicio, machi, prospeccion, ...barra().slice(2)],
    leads: {
      columnas: ["nombre", "compania", "cargo", "estado", "valoracion", "canalId", "creadoEn"],
      resaltados: ["compania", "cargo", "telefono", "email", "valoracion"],
      singular: "Lead",
      plural: "Leads",
    },
    inicio: {
      resumen: "Las empresas que Camila llamó, las demos que pidieron en la web y lo que hay que atender hoy.",
      acciones: [
        { etiqueta: "Contactar empresas", href: "/prospeccion", icono: "Target", primario: true },
        { etiqueta: "Nuevo lead", href: "/ventas/o/candidatos?nuevo=1", icono: "UserPlus" },
        { etiqueta: "Formularios", href: "/formularios", icono: "ClipboardList" },
        { etiqueta: "Ver agenda", href: "/ventas/p/calendario", icono: "CalendarDays" },
      ],
    },
    formulario: { plantillaInicial: "demo" },
  },
};

export const PERFIL_POR_DEFECTO: PerfilId = "inmobiliaria";

export function esPerfil(valor: unknown): valor is PerfilId {
  return typeof valor === "string" && Object.hasOwn(PERFILES, valor);
}

/** El perfil de un valor guardado; si no se reconoce, el de por defecto. */
export function perfilDe(valor: unknown): Perfil {
  return PERFILES[esPerfil(valor) ? valor : PERFIL_POR_DEFECTO];
}
