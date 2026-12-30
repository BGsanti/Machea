/**
 * La lista de papeles que un comprador junta para que el banco le preapruebe el crédito. Solo se anota qué llegó: aquí
 * NO se suben ni se guardan los archivos, que traen datos sensibles.
 */
export type TipoIngreso = "empleado" | "independiente";
export type EstadoDocumento = "recibido" | "no_aplica";
export interface DocumentosLead {
  tipo: TipoIngreso;
  /** Lo que no está aquí está pendiente. */
  estados: Record<string, EstadoDocumento>;
}
export interface Documento {
  clave: string;
  nombre: string;
}

const CEDULA = { clave: "cedula", nombre: "Cédula de ciudadanía" };
const CAJA = { clave: "caja", nombre: "Certificado de afiliación a la caja de compensación" };
const CESANTIAS = { clave: "cesantias", nombre: "Certificado de cesantías o ahorros para la cuota inicial" };
const PREAPROBACION = { clave: "preaprobacion", nombre: "Carta de preaprobación del banco" };

export const DOCUMENTOS: Record<TipoIngreso, Documento[]> = {
  empleado: [
    CEDULA,
    { clave: "certificado_laboral", nombre: "Certificado laboral de menos de 30 días" },
    { clave: "nomina", nombre: "Últimos 3 desprendibles de nómina" },
    { clave: "extractos", nombre: "Extractos bancarios de los últimos 3 meses" },
    { clave: "renta", nombre: "Declaración de renta o certificado de ingresos y retenciones" },
    CESANTIAS,
    CAJA,
    PREAPROBACION,
  ],
  independiente: [
    CEDULA,
    { clave: "rut", nombre: "RUT" },
    { clave: "renta", nombre: "Declaración de renta" },
    { clave: "extractos", nombre: "Extractos bancarios de los últimos 6 meses" },
    { clave: "ingresos_contador", nombre: "Certificado de ingresos firmado por contador" },
    { clave: "camara_comercio", nombre: "Certificado de Cámara de Comercio" },
    CESANTIAS,
    CAJA,
    PREAPROBACION,
  ],
};

export function leerDocumentos(crudo: unknown): DocumentosLead {
  const o = crudo && typeof crudo === "object" ? (crudo as { tipo?: unknown; estados?: unknown }) : {};
  const tipo: TipoIngreso = o.tipo === "independiente" ? "independiente" : "empleado";
  const estados: Record<string, EstadoDocumento> = {};
  const dados = o.estados && typeof o.estados === "object" ? (o.estados as Record<string, unknown>) : {};
  for (const [clave, valor] of Object.entries(dados)) if (valor === "recibido" || valor === "no_aplica") estados[clave] = valor;
  return { tipo, estados };
}

export function avanceDocumentos(d: DocumentosLead): { recibidos: number; total: number; faltan: Documento[] } {
  const aplican = DOCUMENTOS[d.tipo].filter((x) => d.estados[x.clave] !== "no_aplica");
  const faltan = aplican.filter((x) => d.estados[x.clave] !== "recibido");
  return { recibidos: aplican.length - faltan.length, total: aplican.length, faltan };
}

/** El mensaje para copiar y mandarle a la persona con lo que falta. */
export function mensajeFaltantes(nombre: string | null, d: DocumentosLead): string {
  const { faltan } = avanceDocumentos(d);
  const saludo = nombre ? `Hola ${nombre}` : "Hola";
  if (!faltan.length) return `${saludo}, ya tenemos todos tus documentos. ¡Gracias!`;
  return `${saludo}, para avanzar con tu crédito de vivienda todavía nos faltan estos documentos:\n${faltan.map((x) => `• ${x.nombre}`).join("\n")}\n¿Nos ayudas con ellos?`;
}
