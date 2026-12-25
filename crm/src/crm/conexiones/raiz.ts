import { urlMachea } from "@/auth/machea";
import { modoAuth } from "@/auth/servidor";

/**
 * La dirección pública del CRM (https://www.machea.co/crm), sin barra al final. Sale de la configuración y NO de las cabeceras de
 * la petición: con ella se arman direcciones de regreso de OAuth, y una cabecera la puede escribir cualquiera.
 */
export function raizPublica(): string {
  const base = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
  return modoAuth() === "machea" ? `${urlMachea()}${base}` : `${(process.env.BETTER_AUTH_URL ?? "http://localhost:3000").replace(/\/+$/, "")}${base}`;
}
