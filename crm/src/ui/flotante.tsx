"use client";

import clsx from "clsx";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";

/**
 * Una caja que se abre junto a un botón. Va fija a la pantalla (dentro de una tabla o del tablero se cortaría), se acomoda si no
 * cabe hacia abajo y se cierra con Esc, al tocar fuera o al mover la página. El foco entra al abrir y vuelve al botón con Esc.
 */
export function Flotante({
  boton,
  alCerrar,
  ancho,
  etiqueta,
  alinear = "derecha",
  className,
  children,
}: {
  boton: RefObject<HTMLElement | null>;
  alCerrar: () => void;
  ancho: number;
  etiqueta: string;
  alinear?: "izquierda" | "derecha";
  className?: string;
  children: ReactNode;
}) {
  const caja = useRef<HTMLDivElement>(null);
  const cerrar = useRef(alCerrar);
  const [lugar, setLugar] = useState<{ left: number; top: number } | null>(null);
  useEffect(() => {
    cerrar.current = alCerrar;
  });

  useLayoutEffect(() => {
    const c = caja.current;
    if (!boton.current || !c) return;
    const poner = () => {
      if (!boton.current) return;
      const b = boton.current.getBoundingClientRect();
      const alto = c.offsetHeight;
      setLugar({
        left: Math.max(8, Math.min(alinear === "derecha" ? b.right - ancho : b.left, window.innerWidth - ancho - 8)),
        top: Math.max(8, b.bottom + 6 + alto > window.innerHeight ? Math.min(b.top - alto - 6, window.innerHeight - alto - 8) : b.bottom + 6),
      });
    };
    poner();
    (c.querySelector<HTMLElement>("[data-foco]") ?? c.querySelector<HTMLElement>("button,input"))?.focus({ preventScroll: true });
    // Lo de adentro puede llegar después (las opciones de un filtro) y cambiar el alto.
    const ojo = new ResizeObserver(poner);
    ojo.observe(c);
    return () => ojo.disconnect();
  }, [boton, ancho, alinear]);

  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      // Solo cierra esta caja, no el panel que pueda estar detrás.
      e.stopImmediatePropagation();
      cerrar.current();
      boton.current?.focus();
    };
    const fuera = (e: Event) => !caja.current?.contains(e.target as Node) && cerrar.current();
    const medida = () => cerrar.current();
    window.addEventListener("keydown", tecla, true);
    window.addEventListener("scroll", fuera, true);
    window.addEventListener("resize", medida);
    return () => {
      window.removeEventListener("keydown", tecla, true);
      window.removeEventListener("scroll", fuera, true);
      window.removeEventListener("resize", medida);
    };
  }, [boton]);

  return createPortal(
    <>
      <button type="button" tabIndex={-1} aria-label="Cerrar" onClick={alCerrar} className="fixed inset-0 z-[60] cursor-default" />
      <div
        ref={caja}
        role="dialog"
        aria-label={etiqueta}
        style={{ width: ancho, ...(lugar ?? { left: 0, top: 0, visibility: "hidden" as const }) }}
        className={clsx("fixed z-[61] max-w-[calc(100vw-1rem)] rounded-xl border border-slate-200 bg-white text-left shadow-xl", lugar && "animate-bajar", className)}
      >
        {children}
      </div>
    </>,
    document.body,
  );
}
