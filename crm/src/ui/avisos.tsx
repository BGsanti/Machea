"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";
import { Icono } from "./icono";

type TipoAviso = "exito" | "error" | "info" | "caliente" | "califico";

export interface AccionAviso {
  texto: string;
  href?: string;
  alClic?: () => void;
}

interface Aviso {
  id: number;
  texto: string;
  tipo: TipoAviso;
  acciones: AccionAviso[];
}

let avisos: Aviso[] = [];
let siguiente = 1;
const oyentes = new Set<() => void>();

function emitir() {
  for (const o of oyentes) o();
}

/** Muestra un aviso temporal en la esquina de la pantalla. */
export function avisar(texto: string, tipo: TipoAviso = "exito", opciones?: { accion?: AccionAviso | AccionAviso[]; duracion?: number }) {
  const id = siguiente++;
  avisos = [...avisos, { id, texto, tipo, acciones: opciones?.accion ? [opciones.accion].flat() : [] }];
  emitir();
  setTimeout(() => cerrar(id), opciones?.duracion ?? (tipo === "error" ? 7000 : 4000));
}

function cerrar(id: number) {
  avisos = avisos.filter((a) => a.id !== id);
  emitir();
}

function suscribir(o: () => void) {
  oyentes.add(o);
  return () => oyentes.delete(o);
}

const vacio: Aviso[] = [];

const ESTILO: Record<TipoAviso, { caja: string; icono: string; color?: string }> = {
  exito: { caja: "bg-emerald-700 text-white", icono: "CircleCheck" },
  error: { caja: "bg-rose-700 text-white", icono: "TriangleAlert" },
  info: { caja: "bg-slate-800 text-white", icono: "Info" },
  caliente: { caja: "bg-slate-800 text-white", icono: "Flame", color: "text-orange-500" },
  califico: { caja: "bg-si text-si-sobre", icono: "BadgeCheck" },
};
const BOTON = "rounded-md bg-current/15 px-2.5 py-1 text-xs font-semibold whitespace-nowrap hover:bg-current/25";

export function Avisos() {
  const lista = useSyncExternalStore(suscribir, () => avisos, () => vacio);
  if (lista.length === 0) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 top-4 z-[100] flex flex-col items-center gap-2 px-4" aria-live="polite">
      {lista.map((a) => (
        <div
          key={a.id}
          role={a.tipo === "error" ? "alert" : "status"}
          className={`animate-deslizar pointer-events-auto flex w-max max-w-[min(36rem,100%)] flex-wrap items-center gap-x-3 gap-y-2 rounded-xl px-4 py-3 sm:flex-nowrap text-sm shadow-lg ${ESTILO[a.tipo].caja}`}
        >
          <Icono nombre={ESTILO[a.tipo].icono} className={`size-4 shrink-0 ${ESTILO[a.tipo].color ?? ""}`} />
          <span className="min-w-0 flex-1 basis-40 sm:basis-auto">{a.texto}</span>
          {a.acciones.map((x) =>
            x.href ? (
              <Link key={x.texto} href={x.href} onClick={() => cerrar(a.id)} className={BOTON}>
                {x.texto}
              </Link>
            ) : (
              <button
                key={x.texto}
                type="button"
                onClick={() => {
                  cerrar(a.id);
                  x.alClic?.();
                }}
                className={BOTON}
              >
                {x.texto}
              </button>
            ),
          )}
          <button type="button" onClick={() => cerrar(a.id)} className="opacity-80 hover:opacity-100" aria-label="Cerrar aviso">
            <Icono nombre="X" />
          </button>
        </div>
      ))}
    </div>
  );
}
