"use client";

import { avisar } from "@/ui/avisos";
import { Boton } from "@/ui/boton";

/** Copia al portapapeles la dirección pública. `ruta` empieza con "/" y va sobre el sitio de quien mira (machea.co en producción). */
export function CopiarEnlace({ ruta, etiqueta = "Copiar enlace" }: { ruta: string; etiqueta?: string }) {
  return (
    <Boton
      tamano="sm"
      icono="Link2"
      onClick={async () => {
        const url = /^https?:/.test(ruta) ? ruta : `${window.location.origin}${ruta}`;
        await navigator.clipboard.writeText(url).catch(() => undefined);
        avisar("Enlace copiado.");
      }}
    >
      {etiqueta}
    </Boton>
  );
}
