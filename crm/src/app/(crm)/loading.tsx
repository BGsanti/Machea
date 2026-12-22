import { PantallaCarga } from "@/ui/cargando-machea";
import { EsqueletoPagina } from "@/ui/esqueletos";

export default function Cargando() {
  return (
    <PantallaCarga>
      <div className="p-6">
        <EsqueletoPagina />
      </div>
    </PantallaCarga>
  );
}
