import { redirect } from "next/navigation";
import { requerirUsuario } from "@/auth/sesion";
import { esEsquemaIncompleto } from "@/db/esquema-listo";
import { Actualizando } from "@/ui/actualizando";
import { obtenerConfiguracion } from "@/crm/servidor/consultas";
import { DIAS_DE_PRUEBA, LEADS_DE_PRUEBA } from "@/crm/servidor/prueba";
import { Bienvenida } from "@/crm/onboarding/bienvenida";

export const metadata = { title: "Bienvenida" };

export default async function PaginaBienvenida() {
  let usuario;
  let config;
  try {
    usuario = await requerirUsuario();
    config = await obtenerConfiguracion();
  } catch (e) {
    if (esEsquemaIncompleto(e)) return <Actualizando error={e} />;
    throw e;
  }
  // Ya la hizo (o la saltó): al panel. Quien no es el dueño tampoco la ve.
  if (config.onboardingEn || usuario.rol !== "admin") redirect("/inicio");
  return (
    <Bienvenida
      nombreInicial={config.nombreEmpresa === "Mi empresa" ? "" : config.nombreEmpresa}
      persona={usuario.nombre.split(" ")[0] ?? ""}
      dias={DIAS_DE_PRUEBA}
      leads={LEADS_DE_PRUEBA}
    />
  );
}
