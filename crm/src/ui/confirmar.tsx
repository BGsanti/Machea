"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import { Boton } from "./boton";
import { Icono } from "./icono";

interface Pregunta {
  titulo: string;
  texto?: string;
  /** Lo que dice el botón que confirma: el verbo de la acción («Eliminar»), no «Aceptar». */
  boton: string;
  peligro?: boolean;
}

let actual: (Pregunta & { responder: (si: boolean) => void }) | null = null;
const oyentes = new Set<() => void>();
const emitir = () => oyentes.forEach((o) => o());

/** Pregunta antes de una acción que no se puede deshacer. Reemplaza al `confirm()` del navegador, que no se puede vestir. */
export function confirmar(pregunta: Pregunta): Promise<boolean> {
  actual?.responder(false);
  return new Promise((resolve) => {
    actual = {
      ...pregunta,
      responder: (si) => {
        actual = null;
        emitir();
        resolve(si);
      },
    };
    emitir();
  });
}

const suscribir = (o: () => void) => {
  oyentes.add(o);
  return () => oyentes.delete(o);
};

/** Se monta una sola vez, en el layout raíz. Un <dialog> nativo: atrapa el foco, cierra con Esc y queda sobre todo. */
export function Confirmacion() {
  const pregunta = useSyncExternalStore(suscribir, () => actual, () => null);
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (pregunta) ref.current?.showModal();
  }, [pregunta]);
  if (!pregunta) return null;
  return (
    <dialog
      ref={ref}
      aria-labelledby="confirmar-titulo"
      onCancel={(e) => {
        e.preventDefault();
        pregunta.responder(false);
      }}
      onKeyDown={(e) => e.stopPropagation()}
      onClick={(e) => {
        if (e.target === e.currentTarget) pregunta.responder(false);
      }}
      className="animate-escalar m-auto w-[min(26rem,calc(100vw-2rem))] rounded-2xl border border-slate-200 bg-white p-0 text-slate-800 shadow-2xl backdrop:bg-riel/60 backdrop:backdrop-blur-[2px]"
    >
      <div className="p-6">
        <span className={`mb-4 inline-flex size-11 items-center justify-center rounded-full ${pregunta.peligro ? "bg-rose-50 text-rose-600" : "bg-marca-50 text-marca-700"}`}>
          <Icono nombre={pregunta.peligro ? "Trash2" : "CircleQuestionMark"} className="size-5" />
        </span>
        <h2 id="confirmar-titulo" className="text-lg font-semibold break-words">
          {pregunta.titulo}
        </h2>
        {pregunta.texto ? <p className="mt-1.5 text-sm text-slate-500">{pregunta.texto}</p> : null}
        <div className="mt-6 flex justify-end gap-2">
          <Boton autoFocus onClick={() => pregunta.responder(false)}>
            Cancelar
          </Boton>
          <Boton variante={pregunta.peligro ? "peligro" : "primario"} onClick={() => pregunta.responder(true)}>
            {pregunta.boton}
          </Boton>
        </div>
      </div>
    </dialog>
  );
}
