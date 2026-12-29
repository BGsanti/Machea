"use client";

import { Boton } from "@/ui/boton";

export function Imprimir() {
  return (
    <Boton variante="primario" icono="Printer" onClick={() => window.print()}>
      Imprimir o guardar en PDF
    </Boton>
  );
}
