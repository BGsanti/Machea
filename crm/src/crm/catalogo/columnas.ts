/**
 * Las columnas que se leen del archivo de proyectos. Módulo liviano a propósito: lo usan el servidor (importar.ts) y
 * la pantalla del navegador, que no debe cargar el lector de Excel.
 */

export type ClaveColumna =
  | "nombre"
  | "ciudad"
  | "localidad"
  | "barrio"
  | "direccion"
  | "precio_desde"
  | "segmento"
  | "habitaciones"
  | "banos"
  | "area_desde"
  | "amenidades"
  | "operacion"
  | "descripcion"
  | "url";

export interface DefColumna {
  clave: ClaveColumna;
  etiqueta: string;
  /** Sin esta columna no se puede cargar nada. */
  obligatoria: boolean;
  /** Cómo suele llamarla la gente (se comparan normalizados). */
  sinonimos: string[];
  ejemplo: string;
  ayuda: string;
}

export const COLUMNAS: DefColumna[] = [
  { clave: "nombre", etiqueta: "Nombre", obligatoria: true, sinonimos: ["nombre", "nombre del proyecto", "proyecto", "nombre proyecto", "titulo", "inmueble"], ejemplo: "Proyecto de ejemplo", ayuda: "Cómo se llama el proyecto o el inmueble." },
  { clave: "ciudad", etiqueta: "Ciudad", obligatoria: false, sinonimos: ["ciudad", "municipio"], ejemplo: "Bogotá", ayuda: "El match solo cubre Bogotá." },
  { clave: "localidad", etiqueta: "Localidad", obligatoria: false, sinonimos: ["localidad", "zona"], ejemplo: "Suba", ayuda: "Una de las 20 localidades de Bogotá." },
  { clave: "barrio", etiqueta: "Barrio", obligatoria: false, sinonimos: ["barrio", "sector"], ejemplo: "Gratamira", ayuda: "" },
  { clave: "direccion", etiqueta: "Dirección", obligatoria: false, sinonimos: ["direccion", "ubicacion"], ejemplo: "Calle 145 # 91-19", ayuda: "" },
  { clave: "precio_desde", etiqueta: "Precio desde", obligatoria: false, sinonimos: ["precio desde", "precio", "valor", "valor desde", "precio cop", "precio de venta"], ejemplo: "350000000", ayuda: "En pesos. Sirve «$ 350.000.000» o «350 millones»." },
  { clave: "segmento", etiqueta: "Segmento (VIS / VIP / No VIS)", obligatoria: false, sinonimos: ["segmento", "vis no vis", "tipo de vivienda", "tipo vivienda", "vis", "tipo vis"], ejemplo: "VIS", ayuda: "VIS, VIP o No VIS." },
  { clave: "habitaciones", etiqueta: "Habitaciones", obligatoria: false, sinonimos: ["habitaciones", "alcobas", "cuartos", "numero de habitaciones", "hab"], ejemplo: "2;3", ayuda: "Una o varias: «2;3» o «2 y 3»." },
  { clave: "banos", etiqueta: "Baños", obligatoria: false, sinonimos: ["banos", "numero de banos"], ejemplo: "2", ayuda: "" },
  { clave: "area_desde", etiqueta: "Área desde (m²)", obligatoria: false, sinonimos: ["area desde", "area", "area m2", "area desde m2", "metros", "m2", "area construida"], ejemplo: "54", ayuda: "En metros cuadrados." },
  { clave: "amenidades", etiqueta: "Amenidades", obligatoria: false, sinonimos: ["amenidades", "zonas comunes", "amenities", "areas comunes"], ejemplo: "Piscina;Gimnasio;Zona BBQ", ayuda: "Separadas por «;»." },
  { clave: "operacion", etiqueta: "Venta o arriendo", obligatoria: false, sinonimos: ["operacion", "venta o arriendo", "tipo de negocio", "negocio"], ejemplo: "venta", ayuda: "«venta» o «arriendo». Si no se dice, venta." },
  { clave: "descripcion", etiqueta: "Descripción", obligatoria: false, sinonimos: ["descripcion", "detalle", "observaciones"], ejemplo: "Apartamentos cerca al portal de Suba.", ayuda: "" },
  { clave: "url", etiqueta: "Página web", obligatoria: false, sinonimos: ["url", "link", "enlace", "sitio web", "pagina web", "pagina"], ejemplo: "https://www.su-empresa.com/proyecto", ayuda: "La ficha del proyecto en tu sitio, si tienes." },
];

export type Mapeo = Record<ClaveColumna, number | null>;
