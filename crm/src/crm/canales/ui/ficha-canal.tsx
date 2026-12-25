import clsx from "clsx";
import { Icono } from "@/ui/icono";
import { FichaMarca, marcaDeCanal } from "@/ui/marca-app";
import { TIPOS_CANAL, type TipoCanal } from "../tipos";

/** El icono de un canal: el de su marca (Meta, WhatsApp, Fincaraíz) o, si no es de ninguna, el de su tipo. */
export function FichaCanal({ clave, tipo, apagado }: { clave?: string | null; tipo?: TipoCanal; apagado?: boolean }) {
  const marca = marcaDeCanal(clave);
  if (marca) return <FichaMarca marca={marca} tamano="sm" className={apagado ? "opacity-50 grayscale" : undefined} />;
  return (
    <span aria-hidden className={clsx("inline-flex size-7 shrink-0 items-center justify-center rounded-[7px]", tipo && !apagado ? "bg-marca-50 text-marca-700" : "bg-slate-100 text-slate-500")}>
      <Icono nombre={tipo ? TIPOS_CANAL[tipo].icono : "CircleHelp"} className="size-3.5" />
    </span>
  );
}
