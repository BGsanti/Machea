import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { puede } from "@/auth/permisos";
import { requerirUsuario } from "@/auth/sesion";
import { fechaLocal } from "@/crm/fechas";
import { listarProspectos, resultadosDe } from "@/crm/prospeccion/datos";
import { Prospeccion } from "@/crm/prospeccion/ui/prospeccion";
import { obtenerConfiguracion } from "@/crm/servidor/consultas";
import { personasAsignables } from "@/crm/servidor/equipo-consultas";

export const metadata: Metadata = { title: "Prospección" };

/** Las empresas a las que Machea le quiere vender: a quién contactar hoy, por dónde y qué ha pasado. */
export default async function PaginaProspeccion() {
  const usuario = await requerirUsuario("/prospeccion");
  const configuracion = await obtenerConfiguracion();
  if (configuracion.perfil !== "machea") redirect("/inicio");
  const [prospectos, resultados, equipo] = await Promise.all([listarProspectos(usuario), resultadosDe(usuario), personasAsignables()]);
  return (
    <Prospeccion
      prospectos={prospectos}
      resultados={resultados}
      equipo={equipo.filter((p) => puede(p.rol, "escribir")).map(({ id, nombre }) => ({ id, nombre }))}
      yo={{ id: usuario.id, nombre: usuario.nombre }}
      hoy={fechaLocal()}
      responsables={configuracion.prospeccion ?? {}}
      puede={{ escribir: puede(usuario.rol, "escribir"), repartir: puede(usuario.rol, "repartir"), importar: puede(usuario.rol, "importar"), eliminar: puede(usuario.rol, "eliminar") }}
    />
  );
}
