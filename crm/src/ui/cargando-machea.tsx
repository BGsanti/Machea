import type { ReactNode } from "react";

/**
 * El símbolo de Machea cargando: los tres trazos se dibujan en cadena sobre un halo coral que respira
 * (los estilos están en globals.css, «carga-logo»). Aparece con un retraso de ~0,5 s: si la página llega antes,
 * ni se ve.
 */
export function CargandoMachea({ etiqueta = "Cargando" }: { etiqueta?: string }) {
  return (
    <div role="status" aria-live="polite" className="carga-logo flex flex-col items-center gap-3">
      <span className="relative grid size-20 place-items-center">
        <span aria-hidden className="halo absolute inset-0 rounded-full bg-marca-500/20 blur-md" />
        <span className="relative grid size-16 place-items-center rounded-full border border-slate-200 bg-white shadow-md">
          <svg viewBox="3 3 50.5 33.7" className="w-8" aria-hidden>
            <g fill="none" strokeWidth="6" strokeLinejoin="miter" strokeMiterlimit="10" stroke="#ff6259">
              <path className="trazo" pathLength={1} d="M6 25.6 24.4 7.2 33.6 16.4" />
              <path className="trazo" pathLength={1} d="M12 19.6V36.7" />
              <path className="trazo" pathLength={1} d="M20.5 23.3 26.7 29.5 47.6 11.6" />
            </g>
            <path fill="#ff6259" d="M41.25 7.9 53.3 6 51 18.75Z M40 25 45.8 20.9V36.7H40Z" />
          </svg>
        </span>
      </span>
      <span className="text-xs font-medium tracking-wide text-slate-500">{etiqueta}…</span>
    </div>
  );
}

/** El esqueleto de la pantalla, con el logo de Machea encima si la espera se alarga. */
export function PantallaCarga({ children, etiqueta }: { children: ReactNode; etiqueta?: string }) {
  return (
    <div className="relative">
      {children}
      <div className="pointer-events-none fixed inset-0 z-30 grid place-items-center">
        <CargandoMachea etiqueta={etiqueta} />
      </div>
    </div>
  );
}
