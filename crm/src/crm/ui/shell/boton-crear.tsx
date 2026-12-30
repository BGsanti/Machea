"use client";

import { useRef, useState } from "react";
import { Flotante } from "@/ui/flotante";
import { Icono } from "@/ui/icono";
import { useCalificar } from "../calificar/contexto";

/** «Crear», siempre arriba y en todas las pantallas: un lead, una cita o una tarea, con lo mínimo. */
export function BotonCrear() {
  const { puede, nuevoLead, nuevaCita, nuevaTarea } = useCalificar();
  const boton = useRef<HTMLButtonElement>(null);
  const [abierto, setAbierto] = useState(false);
  if (!puede) return null;
  const opciones = [
    { texto: "Lead", ayuda: "Nombre y teléfono", icono: "UserPlus", tecla: "N", abrir: nuevoLead },
    { texto: "Cita", ayuda: "Con un lead o creándolo", icono: "CalendarPlus", tecla: "C", abrir: () => nuevaCita() },
    { texto: "Tarea", ayuda: "Un recordatorio", icono: "ListChecks", tecla: null, abrir: () => nuevaTarea() },
  ];
  return (
    <>
      <button
        ref={boton}
        type="button"
        onClick={() => setAbierto(!abierto)}
        aria-haspopup="dialog"
        aria-expanded={abierto}
        aria-label="Crear"
        className="mr-1 inline-flex h-10 items-center gap-1.5 rounded-full bg-slate-800 px-4 text-sm font-semibold text-(--superficie) transition-colors duration-150 hover:bg-slate-700 max-sm:w-10 max-sm:justify-center max-sm:px-0"
      >
        <Icono nombre="Plus" className="size-4" /> <span className="max-sm:sr-only">Crear</span>
      </button>
      {abierto ? (
        <Flotante boton={boton} alCerrar={() => setAbierto(false)} ancho={256} etiqueta="Crear" className="p-1.5">
          {opciones.map((o) => (
            <button
              key={o.texto}
              type="button"
              onClick={() => {
                setAbierto(false);
                o.abrir();
              }}
              className="flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left hover:bg-slate-100 focus-visible:bg-slate-100 focus-visible:outline-none"
            >
              <Icono nombre={o.icono} className="size-5 shrink-0 text-slate-500" />
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold text-slate-800">{o.texto}</span>
                <span className="block text-xs text-slate-500">{o.ayuda}</span>
              </span>
              {o.tecla ? <kbd className="rounded border border-slate-200 px-1.5 text-[11px] leading-5 font-medium text-slate-500 max-sm:hidden">{o.tecla}</kbd> : null}
            </button>
          ))}
        </Flotante>
      ) : null}
    </>
  );
}
