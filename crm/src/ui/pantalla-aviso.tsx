import type { ReactNode } from "react";
import { Icono } from "./icono";

/** Pantalla de «no existe» o «algo falló»: qué pasó, sin tecnicismos, y qué hacer ahora. */
export function PantallaAviso({ icono, titulo, texto, children, codigo }: { icono: string; titulo: string; texto: string; children: ReactNode; codigo?: string }) {
  return (
    <main className="flex min-h-[70vh] flex-1 items-center justify-center p-6">
      <div className="animate-subir max-w-md text-center">
        <span className="inline-flex size-16 items-center justify-center rounded-2xl bg-marca-50 text-marca-700">
          <Icono nombre={icono} className="size-7" />
        </span>
        <h1 className="mt-5 text-2xl font-semibold text-slate-800">{titulo}</h1>
        <p className="mt-2 text-sm text-slate-500">{texto}</p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">{children}</div>
        {codigo ? <p className="mt-6 text-xs text-slate-400">Código para soporte: {codigo}</p> : null}
      </div>
    </main>
  );
}
