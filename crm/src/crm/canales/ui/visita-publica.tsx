"use client";

import Script from "next/script";
import type { MacheaVisita } from "../visita";

/** En las páginas públicas: recuerda de dónde vino la visita (30 días) y enciende el píxel de la empresa, si conectó uno. */
export function VisitaPublica({ clave, pixel, empresa, vio }: { clave: string; pixel: string | null; empresa: string; vio?: { id: string; nombre: string } }) {
  return (
    <Script
      src={`${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/api/visita.js`}
      onReady={() => {
        const v = (window as { MacheaVisita?: MacheaVisita }).MacheaVisita;
        v?.leer(clave);
        v?.pixel(pixel, empresa);
        if (vio) v?.vio(pixel, vio.id, vio.nombre);
      }}
    />
  );
}
