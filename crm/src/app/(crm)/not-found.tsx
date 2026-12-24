import { EnlaceBoton } from "@/ui/boton";
import { PantallaAviso } from "@/ui/pantalla-aviso";

export default function NoEncontrado() {
  return (
    <PantallaAviso icono="Search" titulo="No encontramos esta página" texto="Puedes que el registro se haya eliminado, que sea de otra persona o que el enlace esté incompleto.">
      <EnlaceBoton href="/inicio" variante="primario" icono="House">
        Ir al inicio
      </EnlaceBoton>
      <EnlaceBoton href="/ventas/o/candidatos" icono="UserPlus">
        Ver mis leads
      </EnlaceBoton>
    </PantallaAviso>
  );
}
