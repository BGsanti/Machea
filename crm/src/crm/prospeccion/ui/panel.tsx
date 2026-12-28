"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { Icono } from "@/ui/icono";

const BOTON = "inline-flex size-8 items-center justify-center rounded-full text-slate-600 transition-colors hover:bg-slate-100 disabled:opacity-30";

/**
 * La ficha al lado de la lista. En pantallas grandes no tapa ni bloquea nada: se puede tocar otra empresa y el panel cambia.
 * Se pasa de una a otra con los botones o con las teclas J y K; Esc la cierra.
 */
export function Panel({ titulo, puesto, total, alMover, alCerrar, children }: { titulo: string; puesto: number; total: number; alMover: (paso: 1 | -1) => void; alCerrar: () => void; children: ReactNode }) {
  const caja = useRef<HTMLElement>(null);
  const acciones = useRef({ alMover, alCerrar });
  useEffect(() => {
    acciones.current = { alMover, alCerrar };
  });
  useEffect(() => {
    const antes = document.activeElement as HTMLElement | null;
    caja.current?.focus({ preventScroll: true });
    const tecla = (e: KeyboardEvent) => {
      // Con una ventana encima, las teclas son de ella; escribiendo, J y K son letras.
      if (e.metaKey || e.ctrlKey || e.altKey || document.querySelector("[role=dialog][aria-modal=true]")) return;
      if (e.key === "Escape") return acciones.current.alCerrar();
      if ((e.target as HTMLElement | null)?.closest?.("input,textarea,select")) return;
      if (e.key === "j" || e.key === "J") acciones.current.alMover(1);
      if (e.key === "k" || e.key === "K") acciones.current.alMover(-1);
    };
    window.addEventListener("keydown", tecla);
    return () => {
      window.removeEventListener("keydown", tecla);
      antes?.focus?.({ preventScroll: true });
    };
  }, []);
  return (
    <aside ref={caja} tabIndex={-1} aria-label={titulo} className="animate-entra-lado fixed inset-y-0 right-0 z-40 flex w-full flex-col border-l border-slate-200 bg-white shadow-2xl outline-none sm:max-w-xl">
      <div className="flex h-14 shrink-0 items-center gap-2 border-b border-slate-200 px-4">
        <p className="flex-1 text-sm text-slate-600 tabular-nums">
          <strong className="font-semibold text-slate-800">{puesto}</strong> de {total}
        </p>
        <button type="button" onClick={() => alMover(-1)} disabled={puesto <= 1} aria-label="Empresa anterior" title="Anterior (K)" className={BOTON}>
          <Icono nombre="ArrowUp" />
        </button>
        <button type="button" onClick={() => alMover(1)} disabled={puesto >= total} aria-label="Empresa siguiente" title="Siguiente (J)" className={BOTON}>
          <Icono nombre="ArrowDown" />
        </button>
        <button type="button" onClick={alCerrar} aria-label="Cerrar" title="Cerrar (Esc)" className={BOTON}>
          <Icono nombre="X" />
        </button>
      </div>
      <div aria-hidden className="h-0.5 shrink-0 bg-slate-100">
        <div className="h-full bg-marca-600 transition-[width] duration-200" style={{ width: `${(puesto / total) * 100}%` }} />
      </div>
      <div className="desplazable min-h-0 flex-1 overflow-y-auto p-5">{children}</div>
    </aside>
  );
}
