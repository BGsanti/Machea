import type { Metadata } from "next";
import { puede } from "@/auth/permisos";
import { requerirUsuario } from "@/auth/sesion";
import { consumoDeCreditos } from "@/crm/creditos/datos";
import { PaginaMachi } from "@/crm/machi/ui/pagina";
import { obtenerConfiguracion } from "@/crm/servidor/consultas";

export const metadata: Metadata = { title: "Machi" };

/** La pestaña de Machi. La charla la lleva `ProveedorMachi`, en el layout: es la misma del panel de al lado. */
export default async function Pagina() {
  const u = await requerirUsuario();
  const [{ perfil }, creditos] = await Promise.all([obtenerConfiguracion(), puede(u.rol, "configurar") ? consumoDeCreditos().catch(() => null) : null]);
  return <PaginaMachi perfil={perfil} creditos={creditos && { usados: creditos.saldo.usados, tope: creditos.saldo.tope }} />;
}
