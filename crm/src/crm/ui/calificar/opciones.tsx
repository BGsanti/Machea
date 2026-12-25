"use client";

import clsx from "clsx";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Icono } from "@/ui/icono";
import { MOTIVOS, MOTIVOS_EMPRESA, PLAZOS, textoSugerencia, type Decision, type Sugerencia } from "../../calificacion";
import type { ExtraDecision } from "../../servidor/calificar";
import { useCalificar, type LeadBreve } from "./contexto";

export type Paso = "decidir" | "no" | "luego";

const OPCION =
  "flex w-full items-center gap-2.5 rounded-[10px] border px-3 text-left text-sm font-medium transition-[color,background-color,border-color,transform] duration-150 active:translate-y-px disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-marca-600";
const DISCRETA = "border-slate-200 bg-white text-slate-700 hover:border-slate-400 hover:bg-slate-50";

/** Tecla que hace lo mismo que el botón (solo en «Calificar leads», donde los atajos están encendidos). */
export function Tecla({ children }: { children: string }) {
  return (
    <kbd aria-hidden className="ml-auto hidden rounded border border-current/25 px-1.5 text-[11px] leading-5 font-medium opacity-70 lg:inline">
      {children}
    </kbd>
  );
}

/**
 * «¿Califica?»: las mismas cuatro respuestas, con las mismas palabras y colores, en toda la aplicación. «Sí» y «No contestó»
 * se guardan con un clic; «No» pregunta por qué y «Más adelante» pregunta cuándo, también con un clic.
 */
export function OpcionesCalificar({
  alDecidir,
  ocupado = false,
  sugerencia = null,
  enFila = false,
  teclas = false,
  paso: pasoFuera,
  alCambiarPaso,
}: {
  alDecidir: (decision: Decision, extra?: ExtraDecision) => void;
  ocupado?: boolean;
  sugerencia?: Sugerencia | null;
  /** Los cuatro botones uno al lado del otro (ficha y «Calificar leads»); si no, uno debajo del otro. */
  enFila?: boolean;
  teclas?: boolean;
  /** Para llevar el paso desde fuera (los atajos de teclado). */
  paso?: Paso;
  alCambiarPaso?: (p: Paso) => void;
}) {
  const { deEmpresas } = useCalificar();
  const [pasoPropio, setPasoPropio] = useState<Paso>("decidir");
  const paso = pasoFuera ?? pasoPropio;
  const cambiar = (p: Paso) => (alCambiarPaso ?? setPasoPropio)(p);
  const alto = enFila ? "h-12" : "h-11";
  const rejilla = enFila ? "grid grid-cols-2 gap-2 lg:grid-cols-4" : "grid gap-1.5";

  if (paso !== "decidir") {
    const motivos = deEmpresas ? MOTIVOS_EMPRESA : MOTIVOS;
    return (
      <div className="animate-aparecer">
        <div className="mb-2 flex items-center gap-2">
          <button type="button" onClick={() => cambiar("decidir")} aria-label="Volver" className="inline-flex size-7 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100">
            <Icono nombre="ChevronLeft" className="size-4" />
          </button>
          <p className="text-sm font-semibold text-slate-800">{paso === "no" ? "¿Por qué no califica?" : "¿Cuándo lo retomamos?"}</p>
        </div>
        <div className={enFila ? (paso === "no" ? "grid grid-cols-2 gap-2 lg:grid-cols-3" : rejilla) : "grid grid-cols-2 gap-1.5"}>
          {paso === "no"
            ? motivos.map((m, i) => (
                <button key={m.valor} type="button" disabled={ocupado} onClick={() => alDecidir("no", { motivo: m.valor })} className={clsx(OPCION, DISCRETA, "min-h-11 py-1.5 leading-tight")}>
                  <Icono nombre={m.icono} className="size-4 shrink-0 text-slate-500" />
                  {m.etiqueta}
                  {teclas ? <Tecla>{String(i + 1)}</Tecla> : null}
                </button>
              ))
            : PLAZOS.map((p, i) => (
                <button key={p.dias} type="button" disabled={ocupado} onClick={() => alDecidir("seguimiento", { dias: p.dias })} className={clsx(OPCION, DISCRETA, "min-h-11 py-1.5 leading-tight")}>
                  <Icono nombre="CalendarClock" className="size-4 shrink-0 text-slate-500" />
                  {p.etiqueta}
                  {teclas ? <Tecla>{String(i + 1)}</Tecla> : null}
                </button>
              ))}
        </div>
        {paso === "no" ? (
          <button type="button" disabled={ocupado} onClick={() => alDecidir("no")} className="mt-2 text-xs font-medium text-slate-500 hover:text-slate-800 hover:underline">
            Guardar sin motivo
          </button>
        ) : null}
      </div>
    );
  }

  return (
    <div>
      {sugerencia ? (
        <p className="mb-2 flex items-center gap-1.5 text-xs text-slate-600">
          <Icono nombre="Sparkles" className="size-3.5 shrink-0 text-slate-500" />
          {textoSugerencia(sugerencia)}. Tú decides.
        </p>
      ) : null}
      <div className={rejilla}>
        <button type="button" disabled={ocupado} onClick={() => alDecidir("si")} className={clsx(OPCION, alto, "border-si bg-si font-semibold text-si-sobre hover:border-si-fuerte hover:bg-si-fuerte")}>
          <Icono nombre={ocupado ? "LoaderCircle" : "BadgeCheck"} className={clsx("size-5 shrink-0", ocupado && "animate-spin")} />
          Sí califica
          {teclas ? <Tecla>1</Tecla> : null}
        </button>
        <button type="button" disabled={ocupado} onClick={() => cambiar("no")} className={clsx(OPCION, alto, DISCRETA)}>
          <Icono nombre="Ban" className="size-4.5 shrink-0 text-slate-500" />
          No califica
          {teclas ? <Tecla>2</Tecla> : null}
        </button>
        <button type="button" disabled={ocupado} onClick={() => cambiar("luego")} className={clsx(OPCION, alto, DISCRETA)}>
          <Icono nombre="Clock" className="size-4.5 shrink-0 text-slate-500" />
          Más adelante
          {teclas ? <Tecla>3</Tecla> : null}
        </button>
        <button type="button" disabled={ocupado} onClick={() => alDecidir("no_contesto")} className={clsx(OPCION, alto, DISCRETA)}>
          <Icono nombre="PhoneOff" className="size-4.5 shrink-0 text-slate-500" />
          No contestó
          {teclas ? <Tecla>4</Tecla> : null}
        </button>
      </div>
    </div>
  );
}

const ANCHO = 288;

/** El botón «Calificar» de una fila o una tarjeta: abre las cuatro respuestas ahí mismo, sin cambiar de página. */
export function CalificarBoton({ lead, sugerencia, alDecidir, clase, etiqueta = "Calificar" }: { lead: LeadBreve; sugerencia?: Sugerencia | null; alDecidir?: (d: Decision) => void; clase?: string; etiqueta?: string }) {
  const { puede, calificar } = useCalificar();
  const boton = useRef<HTMLButtonElement>(null);
  const caja = useRef<HTMLDivElement>(null);
  const [abierto, setAbierto] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [lugar, setLugar] = useState<{ left: number; top: number } | null>(null);

  // Va fijo a la pantalla (dentro de una tabla o del tablero se cortaría) y se acomoda si no cabe hacia abajo.
  useLayoutEffect(() => {
    if (!abierto || !boton.current || !caja.current) return;
    const b = boton.current.getBoundingClientRect();
    const alto = caja.current.offsetHeight;
    setLugar({
      left: Math.max(8, Math.min(b.right - ANCHO, window.innerWidth - ANCHO - 8)),
      top: Math.max(8, b.bottom + 6 + alto > window.innerHeight ? Math.min(b.top - alto - 6, window.innerHeight - alto - 8) : b.bottom + 6),
    });
    caja.current.querySelector<HTMLButtonElement>("button")?.focus();
  }, [abierto]);
  useEffect(() => {
    if (!abierto) return;
    const tecla = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      // Solo cierra este menú, no el panel que pueda estar detrás.
      e.stopImmediatePropagation();
      setAbierto(false);
      boton.current?.focus();
    };
    const cerrar = (e: Event) => !caja.current?.contains(e.target as Node) && setAbierto(false);
    window.addEventListener("keydown", tecla, true);
    window.addEventListener("scroll", cerrar, true);
    window.addEventListener("resize", cerrar);
    return () => {
      window.removeEventListener("keydown", tecla, true);
      window.removeEventListener("scroll", cerrar, true);
      window.removeEventListener("resize", cerrar);
    };
  }, [abierto]);

  if (!puede) return null;
  return (
    <>
      <button
        ref={boton}
        type="button"
        onClick={() => {
          setLugar(null);
          setAbierto(!abierto);
        }}
        aria-haspopup="dialog"
        aria-expanded={abierto}
        aria-label={`${etiqueta} a ${lead.nombre}`}
        className={clsx(
          "inline-flex h-8 items-center gap-1.5 rounded-[10px] border border-si-borde bg-si-suave px-2.5 text-xs font-semibold whitespace-nowrap text-si-texto transition-[background-color,border-color,transform] duration-150 hover:border-si active:translate-y-px",
          clase,
        )}
      >
        <Icono nombre="BadgeCheck" className="size-3.5" />
        {etiqueta}
      </button>
      {abierto
        ? createPortal(
            <>
              <button type="button" tabIndex={-1} aria-label="Cerrar" onClick={() => setAbierto(false)} className="fixed inset-0 z-[60] cursor-default" />
              <div
                ref={caja}
                role="dialog"
                aria-label={`¿${lead.nombre} califica?`}
                style={{ width: ANCHO, ...(lugar ?? { left: 0, top: 0, visibility: "hidden" as const }) }}
                className={clsx("fixed z-[61] rounded-xl border border-slate-200 bg-white p-3 text-left shadow-xl", lugar && "animate-bajar")}
              >
                <p className="mb-2 truncate text-sm font-semibold text-slate-800">¿{lead.nombre} califica?</p>
                <OpcionesCalificar
                  ocupado={ocupado}
                  sugerencia={sugerencia}
                  alDecidir={async (d, extra) => {
                    setOcupado(true);
                    const r = await calificar(lead, d, extra);
                    setOcupado(false);
                    if (!r.ok) return;
                    setAbierto(false);
                    alDecidir?.(d);
                  }}
                />
              </div>
            </>,
            document.body,
          )
        : null}
    </>
  );
}

/** El siguiente paso de un lead calificado: ponerle cita. */
export function AgendarBoton({ lead, clase, alCerrar, etiqueta = "Agendar cita" }: { lead: LeadBreve; clase?: string; alCerrar?: () => void; etiqueta?: string }) {
  const { puede, agendar } = useCalificar();
  if (!puede) return null;
  return (
    <button
      type="button"
      onClick={() => agendar(lead, alCerrar)}
      aria-label={`${etiqueta} a ${lead.nombre}`}
      className={clsx("inline-flex h-8 items-center gap-1.5 rounded-[10px] bg-si px-2.5 text-xs font-semibold whitespace-nowrap text-si-sobre transition-[background-color,transform] duration-150 hover:bg-si-fuerte active:translate-y-px", clase)}
    >
      <Icono nombre="CalendarPlus" className="size-3.5" />
      {etiqueta}
    </button>
  );
}
