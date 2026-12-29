/**
 * El contrato de tratamiento de datos y confidencialidad que firma cada empresa cliente. Sale del anexo de
 * design/legal/CONTRATO_CLIENTE_BORRADOR.md. Puro (sin base ni React): lo usan la pantalla y el servidor, y así lo que la persona
 * lee es exactamente lo que queda guardado.
 *
 * PARA ACTIVARLO (lo decide Carlos con el abogado): 1) corregir el texto, 2) llenar MACHEA, 3) subir VERSION y 4) poner
 * TEXTO_APROBADO en true. Mientras falte algo, ningún cliente lo ve. Si el texto cambia después, sube VERSION: lo ya firmado
 * conserva su copia exacta.
 */
export const VERSION = "2026-12-borrador";
export const TEXTO_APROBADO: boolean = false;

/** Los datos de la sociedad de Machea. Null: todavía no existen. */
export const MACHEA: { razonSocial: string | null; nit: string | null; direccion: string | null; representante: string | null; correo: string } = {
  razonSocial: null,
  nit: null,
  direccion: null,
  representante: null,
  correo: "direccion@machea.co",
};

/** Lo que falta para poder ofrecérselo a un cliente, en palabras. Vacío: listo. */
export function faltantes(m = MACHEA, aprobado = TEXTO_APROBADO): string[] {
  return [
    ...(aprobado ? [] : ["El visto bueno legal del texto"]),
    ...(m.razonSocial ? [] : ["La razón social de Machea"]),
    ...(m.nit ? [] : ["El NIT de Machea"]),
    ...(m.direccion ? [] : ["La dirección de Machea"]),
    ...(m.representante ? [] : ["El representante legal de Machea"]),
  ];
}

/** «borrador» solo existe fuera de producción y con CRM_CONTRATO_BORRADOR=1, para probar el recorrido. */
export type EstadoContrato = "activo" | "borrador" | "apagado";
export function estadoContrato(env: Record<string, string | undefined> = process.env): EstadoContrato {
  if (faltantes().length === 0) return "activo";
  return env.NODE_ENV !== "production" && env.CRM_CONTRATO_BORRADOR === "1" ? "borrador" : "apagado";
}

export const DOCUMENTOS = [
  { id: "CC", etiqueta: "Cédula de ciudadanía" },
  { id: "CE", etiqueta: "Cédula de extranjería" },
  { id: "PA", etiqueta: "Pasaporte" },
] as const;

export interface DatosFirmante {
  razonSocial: string;
  /** NIT, o la cédula si es persona natural. */
  nit: string;
  direccion: string;
  representante: string;
  tipoDocumento: string;
  documento: string;
  cargo: string;
}

const limpiar = (v: unknown, largo: number) => (typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, largo) : "");

/** Limpia y revisa los datos. Devuelve el primer error de cada campo. */
export function validarDatos(d: Partial<Record<keyof DatosFirmante, unknown>>): { ok: true; datos: DatosFirmante } | { ok: false; errores: Partial<Record<keyof DatosFirmante, string>> } {
  const datos: DatosFirmante = {
    razonSocial: limpiar(d.razonSocial, 120),
    nit: limpiar(d.nit, 20).replace(/[.\s]/g, ""),
    direccion: limpiar(d.direccion, 160),
    representante: limpiar(d.representante, 100),
    tipoDocumento: limpiar(d.tipoDocumento, 4),
    documento: limpiar(d.documento, 20).replace(/[.\s-]/g, "").toUpperCase(),
    cargo: limpiar(d.cargo, 60),
  };
  const errores: Partial<Record<keyof DatosFirmante, string>> = {};
  if (datos.razonSocial.length < 3) errores.razonSocial = "Escribe la razón social completa.";
  if (!/^\d{5,12}(-\d)?$/.test(datos.nit)) errores.nit = "Escribe solo números, con el dígito de verificación si lo tiene (900123456-7).";
  if (datos.direccion.length < 5) errores.direccion = "Escribe la dirección y la ciudad.";
  if (datos.representante.split(" ").length < 2) errores.representante = "Escribe nombre y apellido.";
  if (!DOCUMENTOS.some((x) => x.id === datos.tipoDocumento)) errores.tipoDocumento = "Elige el tipo de documento.";
  if (!(datos.tipoDocumento === "PA" ? /^[A-Z0-9]{5,15}$/ : /^\d{5,12}$/).test(datos.documento)) errores.documento = "Revisa el número de documento.";
  if (datos.cargo.length < 3) errores.cargo = "Escribe tu cargo, por ejemplo Gerente.";
  return Object.keys(errores).length ? { ok: false, errores } : { ok: true, datos };
}

const falta = (v: string | null, que: string) => v ?? `[${que}: por definir]`;

/** El contrato completo con los datos de la empresa. Formato mínimo: «# » título, «## » cláusula, «- » viñeta; lo demás, párrafo. */
export function textoContrato(d: DatosFirmante, correo: string, m = MACHEA): string {
  return `# Contrato de tratamiento de datos y confidencialidad

Entre ${falta(m.razonSocial, "razón social de Machea")}, con NIT ${falta(m.nit, "NIT")} y domicilio en ${falta(m.direccion, "dirección")}, representada por ${falta(m.representante, "representante legal")} (en adelante, Machea), y ${d.razonSocial}, con NIT o documento ${d.nit} y domicilio en ${d.direccion}, representada por ${d.representante}, identificado(a) con ${d.tipoDocumento} ${d.documento}, en calidad de ${d.cargo} (en adelante, el Cliente).

## 1. Quién responde por los datos

El Cliente es el responsable de los datos personales de sus leads, contactos y usuarios. Machea es su encargado: los trata solo por cuenta del Cliente, según sus instrucciones y este contrato (Ley 1581 de 2012).

## 2. Qué datos y para qué

- Personas: interesados en los proyectos o inmuebles del Cliente, sus contactos comerciales y los usuarios del Cliente en el CRM.
- Datos: nombre, teléfono, correo, respuestas del formulario, proyecto de interés, historial de contacto, grabaciones y transcripciones de llamadas, resúmenes, calificaciones y citas.
- Finalidad: atender a los interesados y hacerles seguimiento.
- No se tratan datos sensibles ni de menores de edad.

## 3. A qué se compromete Machea

- Tratar los datos solo para lo que dice este contrato.
- No usarlos para fines propios, no venderlos y no cederlos, salvo a los proveedores del punto 5.
- Protegerlos con medidas de seguridad razonables y mantenerlos en reserva, también después de terminar.
- Ayudar al Cliente a responder a tiempo las consultas y los reclamos de las personas.
- Avisar al Cliente de cualquier incidente que afecte sus datos en máximo 72 horas desde que lo conozca.
- No volver a contactar a quien pida no ser contactado.
- Al terminar, permitir la descarga de los datos durante 30 días y después borrarlos, salvo lo que la ley obligue a conservar.

## 4. A qué se compromete el Cliente

- Tener una política de tratamiento de datos publicada y entregarle el enlace a Machea.
- Contar con la autorización de las personas para lo que Machea hace por su cuenta, incluidas las llamadas con asistente virtual, su grabación y transcripción, y los mensajes de WhatsApp.
- No pedirle a Machea tratamientos que la ley no permita.
- Responderles a las personas como responsable de los datos.

## 5. Proveedores que usa Machea

El Cliente autoriza a Machea a usar estos proveedores, que tratan los datos por encargo suyo: Supabase (base de datos), Vercel (aplicación web y CRM), Render (servidor), Dapta (llamadas, grabación, transcripción y WhatsApp) y Meta (envío de WhatsApp). Algunos tratan los datos en Estados Unidos. Machea avisará antes de agregar o cambiar uno, y el Cliente podrá oponerse con causa justificada.

## 6. Confidencialidad

Cada parte mantiene en reserva la información de la otra que no sea pública, y la usa solo para este servicio, durante la relación y dos años más.

## 7. Verificación

Una vez al año, o después de un incidente, el Cliente puede pedir información razonable para comprobar que Machea cumple, con 15 días de aviso y sin acceder a datos de otros clientes.

## 8. Vigencia

Rige desde la firma y mientras Machea trate datos por cuenta del Cliente. El plan, el precio, los créditos incluidos y el valor de los adicionales se acuerdan aparte.

## 9. Firma electrónica

Las partes aceptan firmar este documento por medios electrónicos (Ley 527 de 1999 y Decreto 2364 de 2012). Quien firma por el Cliente lo hace desde su cuenta de Machea, con su firma dibujada y un código de un solo uso enviado a ${correo}. Se guardan la fecha y hora, la dirección IP, el navegador, la versión del texto y una huella que permite comprobar que nada cambió.`;
}

/** Los datos con huecos a la vista, para enseñar el texto antes de llenarlo. */
export const DATOS_EJEMPLO: DatosFirmante = {
  razonSocial: "[razón social del Cliente]",
  nit: "[NIT]",
  direccion: "[dirección]",
  representante: "[representante legal]",
  tipoDocumento: "[tipo]",
  documento: "[documento]",
  cargo: "[cargo]",
};

export type Bloque = { tipo: "titulo" | "clausula" | "parrafo"; texto: string } | { tipo: "lista"; items: string[] };
/** El texto guardado, en bloques para pintarlo. */
export function bloques(texto: string): Bloque[] {
  const salida: Bloque[] = [];
  for (const linea of texto.split("\n").map((l) => l.trim())) {
    if (!linea) continue;
    if (linea.startsWith("- ")) {
      const ultimo = salida.at(-1);
      if (ultimo?.tipo === "lista") ultimo.items.push(linea.slice(2));
      else salida.push({ tipo: "lista", items: [linea.slice(2)] });
    } else if (linea.startsWith("## ")) salida.push({ tipo: "clausula", texto: linea.slice(3) });
    else if (linea.startsWith("# ")) salida.push({ tipo: "titulo", texto: linea.slice(2) });
    else salida.push({ tipo: "parrafo", texto: linea });
  }
  return salida;
}
