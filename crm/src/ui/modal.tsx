"use client";

import clsx from "clsx";
import { useEffect, useRef, type ReactNode } from "react";
import { Icono } from "./icono";

export function Modal({
  abierto,
  alCerrar,
  titulo,
  icono,
  children,
  pie,
  ancho = "md",
}: {
  abierto: boolean;
  alCerrar: () => void;
  titulo: ReactNode;
  /** Va antes del título: por ejemplo, el icono de la aplicación que se conecta. */
  icono?: ReactNode;
  children: ReactNode;
  pie?: ReactNode;
  ancho?: "sm" | "cita" | "md" | "lg" | "xl";
}) {
  const caja = useRef<HTMLDivElement>(null);
  const cerrar = useRef(alCerrar);
  useEffect(() => {
    cerrar.current = alCerrar;
  });
  // Al abrir, el foco entra a la ventana (si no, Esc no la cerraba y Tab recorría la página de atrás); al cerrar, vuelve a donde estaba.
  useEffect(() => {
    if (!abierto) return;
    const antes = document.activeElement as HTMLElement | null;
    if (!caja.current?.contains(antes)) caja.current?.focus();
    return () => antes?.focus?.();
  }, [abierto]);
  if (!abierto) return null;
  return (
    <div
      className="animate-aparecer fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/50 px-4 py-10"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) alCerrar();
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.stopPropagation();
          cerrar.current();
        }
        if (e.key !== "Tab" || !caja.current) return;
        const enfocables = [...caja.current.querySelectorAll<HTMLElement>("a[href],button,input:not([type=hidden]),select,textarea,[tabindex='0']")].filter((x) => !x.hasAttribute("disabled") && x.offsetParent);
        const primero = enfocables[0];
        const ultimo = enfocables.at(-1);
        if (e.shiftKey && (document.activeElement === primero || document.activeElement === caja.current)) {
          e.preventDefault();
          ultimo?.focus();
        } else if (!e.shiftKey && document.activeElement === ultimo) {
          e.preventDefault();
          primero?.focus();
        }
      }}
    >
      <div
        ref={caja}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={typeof titulo === "string" ? titulo : undefined}
        className={clsx(
          "animate-escalar relative outline-none flex max-h-[calc(100vh-5rem)] w-full flex-col rounded-xl bg-white shadow-2xl",
          { sm: "max-w-md", cita: "max-w-xl", md: "max-w-2xl", lg: "max-w-4xl", xl: "max-w-6xl" }[ancho],
        )}
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div className="flex min-w-0 items-center gap-3">
            {icono}
            <h2 className="text-lg font-semibold text-slate-800">{titulo}</h2>
          </div>
          <button type="button" onClick={alCerrar} className="rounded-md p-1 text-slate-500 hover:bg-slate-100" aria-label="Cerrar">
            <Icono nombre="X" className="size-5" />
          </button>
        </div>
        <div className="desplazable flex-1 overflow-y-auto px-6 py-5">{children}</div>
        {pie ? <div className="flex flex-wrap justify-end gap-2 border-t border-slate-200 bg-slate-50 px-4 py-3 sm:px-6">{pie}</div> : null}
      </div>
    </div>
  );
}
