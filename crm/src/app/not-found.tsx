import { EnlaceBoton } from "@/ui/boton";
import { PantallaAviso } from "@/ui/pantalla-aviso";

export default function NoEncontrado() {
  return (
    <PantallaAviso icono="Search" titulo="No encontramos esta página" texto="El enlace puede estar incompleto o ya no estar publicado. Pídele uno nuevo a quien te lo envió.">
      <EnlaceBoton href="/" variante="primario">
        Ir a Machea
      </EnlaceBoton>
    </PantallaAviso>
  );
}
