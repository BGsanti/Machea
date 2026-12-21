import { digitosDeTelefono } from "./texto";

// Detecta leads/contactos repetidos al importar un CSV: dos registros son el mismo si comparten teléfono (solo dígitos,
// sin el 57) o correo (sin mayúsculas). Sin dependencias de base de datos: quien llama carga lo que ya existe.

export interface RegistroConocido {
  nombre: string;
  telefono?: string | null;
  email?: string | null;
}

export interface Conocidos {
  porTelefono: Map<string, string>;
  porCorreo: Map<string, string>;
}

/** Un teléfono de menos de 7 dígitos es basura de captura («1», «0»): no sirve para decir que dos filas son la misma persona. */
const MIN_DIGITOS = 7;

export function llaveTelefono(valor: string | null | undefined): string | null {
  const d = digitosDeTelefono(String(valor ?? ""));
  return d && d.length >= MIN_DIGITOS ? d : null;
}

export function llaveCorreo(valor: string | null | undefined): string | null {
  const c = String(valor ?? "").trim().toLowerCase();
  return c.includes("@") ? c : null;
}

export function conocidosVacios(): Conocidos {
  return { porTelefono: new Map(), porCorreo: new Map() };
}

/** Anota un registro (de la base o de una fila ya importada) para reconocerlo después. El primero que llega es el que se cita. */
export function recordar(conocidos: Conocidos, r: RegistroConocido): void {
  const tel = llaveTelefono(r.telefono);
  if (tel && !conocidos.porTelefono.has(tel)) conocidos.porTelefono.set(tel, r.nombre);
  const correo = llaveCorreo(r.email);
  if (correo && !conocidos.porCorreo.has(correo)) conocidos.porCorreo.set(correo, r.nombre);
}

/** Si la fila ya existe, un texto para decirle al usuario con quién coincide; si no, null. */
export function repetidoDe(conocidos: Conocidos, r: Pick<RegistroConocido, "telefono" | "email">): string | null {
  const tel = llaveTelefono(r.telefono);
  const porTel = tel ? conocidos.porTelefono.get(tel) : undefined;
  if (porTel !== undefined) return `Ya existe «${porTel}» con ese teléfono.`;
  const correo = llaveCorreo(r.email);
  const porCorreo = correo ? conocidos.porCorreo.get(correo) : undefined;
  if (porCorreo !== undefined) return `Ya existe «${porCorreo}» con ese correo.`;
  return null;
}
