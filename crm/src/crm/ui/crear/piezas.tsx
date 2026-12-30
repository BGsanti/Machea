"use client";

import clsx from "clsx";
import { useEffect, useId, useState, type ReactNode } from "react";
import { claseInput, Etiqueta } from "@/ui/basicos";
import { Icono } from "@/ui/icono";
import { fechaLocal, esFechaValida } from "../../fechas";
import { diaEnPalabras, diasCercanos } from "../../seguimiento";
import { buscarConQuien } from "../../servidor/seguimiento";
import type { ConQuien } from "../../servidor/seguimiento-datos";
import { AvatarLead, InsigniaEstado } from "../insignias-lead";

/** Una opción de un grupo que se elige con un clic: el tipo de cita, el día, la hora. */
export function Ficha({ elegida, children, className, ...resto }: { elegida: boolean; children: ReactNode; className?: string } & Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "children">) {
  return (
    <button
      type="button"
      aria-pressed={elegida}
      {...resto}
      className={clsx(
        "inline-flex h-9 items-center justify-center rounded-[10px] border px-3 text-sm font-medium whitespace-nowrap tabular-nums transition-[color,background-color,border-color] duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-marca-600 disabled:cursor-not-allowed disabled:opacity-40",
        elegida ? "border-slate-800 bg-slate-800 text-(--superficie)" : "border-slate-200 bg-white text-slate-700 enabled:hover:border-slate-400 enabled:hover:bg-slate-50",
        className,
      )}
    >
      {children}
    </button>
  );
}

export function Grupo({ titulo, children, extra }: { titulo: string; children: ReactNode; extra?: ReactNode }) {
  return (
    <div role="group" aria-label={titulo}>
      <div className="mb-1.5 flex items-center justify-between gap-3">
        <p className="text-xs font-medium text-slate-600">{titulo}</p>
        {extra}
      </div>
      {children}
    </div>
  );
}

/** El día con un clic (los seis próximos, sin domingos) o cualquier otro en el calendario del navegador. */
export function ElegirDia({ dia, alElegir }: { dia: string; alElegir: (d: string) => void }) {
  const hoy = fechaLocal();
  const cercanos = diasCercanos(hoy);
  const otro = !cercanos.includes(dia);
  return (
    <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-4">
      {cercanos.map((d) => (
        <Ficha key={d} elegida={d === dia} onClick={() => alElegir(d)} className="px-2">
          {diaEnPalabras(d, hoy)}
        </Ficha>
      ))}
      <label className={clsx("relative col-span-3 flex h-9 items-center rounded-[10px] border sm:col-span-2", otro ? "border-slate-800" : "border-slate-200 hover:border-slate-400")}>
        <span className="pl-3 text-sm whitespace-nowrap text-slate-600">Otro día</span>
        <input type="date" value={dia} min={hoy} onChange={(e) => esFechaValida(e.target.value) && alElegir(e.target.value)} className="h-full min-w-0 flex-1 bg-transparent px-2 text-right text-sm text-slate-800 focus:outline-none" />
      </label>
    </div>
  );
}

export interface PersonaNueva {
  nombre: string;
  telefono: string;
  empresa: string;
}

export type Seleccion = { tipo: "lead" | "contacto" | "prospecto"; id: string; nombre: string; detalle?: string | null } | ({ tipo: "nuevo" } & PersonaNueva);

const TITULO: Record<ConQuien["tipo"], string> = { lead: "Lead", contacto: "Contacto", prospecto: "Prospección" };

/**
 * Con quién: se busca por nombre, teléfono o empresa y, si no está, se crea ahí mismo con el nombre y el teléfono. Con un solo
 * campo se resuelven los tres casos.
 */
export function ElegirPersona({ elegida, alElegir, deEmpresas, soloLeads = false, error }: { elegida: Seleccion | null; alElegir: (s: Seleccion | null) => void; deEmpresas: boolean; soloLeads?: boolean; error?: { campo?: string; mensaje: string } | null }) {
  const id = useId();
  const [texto, setTexto] = useState("");
  const [lista, setLista] = useState<ConQuien[] | null>(null);
  const [activa, setActiva] = useState(0);

  useEffect(() => {
    if (elegida) return;
    let vigente = true;
    const t = setTimeout(
      () =>
        buscarConQuien(texto)
          .then((r) => {
            if (!vigente) return;
            setLista(soloLeads ? r.filter((x) => x.tipo === "lead") : r);
            setActiva(0);
          })
          .catch(() => vigente && setLista([])),
      texto ? 180 : 0,
    );
    return () => {
      vigente = false;
      clearTimeout(t);
    };
  }, [texto, elegida, soloLeads]);

  if (elegida?.tipo === "nuevo") {
    const poner = (c: Partial<PersonaNueva>) => alElegir({ ...elegida, ...c });
    return (
      <div className="animate-aparecer rounded-xl border border-slate-200 bg-slate-50 p-3">
        <div className="mb-2.5 flex items-center justify-between gap-3">
          <p className="flex items-center gap-1.5 text-sm font-semibold text-slate-800">
            <Icono nombre="UserPlus" className="size-4 text-slate-500" /> Lead nuevo
          </p>
          <button type="button" onClick={() => alElegir(null)} className="text-xs font-medium text-slate-500 hover:text-slate-800 hover:underline">
            Buscar uno que ya está
          </button>
        </div>
        <CamposLead valor={elegida} alCambiar={poner} deEmpresas={deEmpresas} error={error} />
      </div>
    );
  }
  if (elegida) {
    return (
      <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5">
        <AvatarLead nombre={elegida.nombre} estado={null} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-semibold text-slate-800">{elegida.nombre}</span>
          {elegida.detalle ? <span className="block truncate text-xs text-slate-500">{elegida.detalle}</span> : null}
        </span>
        <button type="button" onClick={() => alElegir(null)} className="rounded-md px-2 py-1 text-xs font-medium text-slate-600 hover:bg-slate-200">
          Cambiar
        </button>
      </div>
    );
  }

  const limpio = texto.trim();
  // Si escribió un teléfono, va al teléfono; si no, es el nombre.
  const esTelefono = /^\+?[\d\s().-]{7,}$/.test(limpio);
  const crear = () => alElegir({ tipo: "nuevo", nombre: esTelefono ? "" : limpio, telefono: esTelefono ? limpio : "", empresa: "" });
  const total = Math.max(1, (lista?.length ?? 0) + (soloLeads ? 0 : 1));
  const elegir = (i: number) => {
    const p = lista?.[i];
    if (p) alElegir({ tipo: p.tipo, id: p.id, nombre: p.nombre, detalle: p.detalle });
    else if (lista && !soloLeads) crear();
  };
  return (
    <div>
      <div className="relative">
        <Icono nombre="Search" className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
        <input
          data-foco
          autoFocus
          role="combobox"
          aria-expanded
          aria-controls={id}
          aria-activedescendant={`${id}-${activa}`}
          aria-label="Con quién"
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault();
              setActiva((a) => (a + (e.key === "ArrowDown" ? 1 : -1) + total) % total);
            } else if (e.key === "Enter") {
              e.preventDefault();
              elegir(activa);
            }
          }}
          placeholder={deEmpresas ? "Busca por nombre, empresa o teléfono" : "Busca por nombre o teléfono"}
          autoComplete="off"
          className={clsx(claseInput, "h-10 pl-9", error && !error.campo && "border-rose-500")}
        />
      </div>
      <ul id={id} role="listbox" aria-label="Personas" className="desplazable mt-1.5 max-h-56 overflow-y-auto rounded-xl border border-slate-200 p-1">
        {lista === null ? <li className="px-3 py-2.5 text-sm text-slate-500">Buscando…</li> : null}
        {lista?.map((p, i) => (
          <li key={`${p.tipo}-${p.id}`} id={`${id}-${i}`} role="option" aria-selected={i === activa}>
            <button type="button" tabIndex={-1} onMouseEnter={() => setActiva(i)} onClick={() => elegir(i)} className={clsx("flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left", i === activa && "bg-slate-100")}>
              <AvatarLead nombre={p.nombre} estado={p.estado} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium text-slate-800">{p.nombre}</span>
                {p.detalle ? <span className="block truncate text-xs text-slate-500">{p.detalle}</span> : null}
              </span>
              {p.estado ? <span className="shrink-0 max-sm:hidden"><InsigniaEstado estado={p.estado} /></span> : <span className="text-xs text-slate-500">{TITULO[p.tipo]}</span>}
            </button>
          </li>
        ))}
        {soloLeads && lista?.length === 0 ? <li className="px-3 py-2.5 text-sm text-slate-500">Ningún lead con ese nombre.</li> : null}
        {lista && !soloLeads ? (
          <li id={`${id}-${lista.length}`} role="option" aria-selected={activa === lista.length} className="sticky -bottom-1 -mx-1 -mb-1 border-t border-slate-100 bg-white p-1">
            <button type="button" tabIndex={-1} onMouseEnter={() => setActiva(lista.length)} onClick={crear} className={clsx("flex w-full items-center gap-2.5 rounded-lg px-2 py-2 text-left text-sm font-medium text-slate-800", activa === lista.length && "bg-slate-100")}>
              <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-full border border-dashed border-slate-400 text-slate-600">
                <Icono nombre="Plus" className="size-4" />
              </span>
              <span className="min-w-0 truncate">{limpio ? `Crear a «${limpio}»` : "Crear un lead nuevo"}</span>
            </button>
          </li>
        ) : null}
      </ul>
    </div>
  );
}

/** Lo mínimo de un lead: cómo se llama y cómo hablarle. Todo lo demás se puede completar después en la ficha. */
export function CamposLead({ valor, alCambiar, deEmpresas, error }: { valor: PersonaNueva; alCambiar: (c: Partial<PersonaNueva>) => void; deEmpresas: boolean; error?: { campo?: string; mensaje: string } | null }) {
  const id = useId();
  const mal = (campo: string) => error?.campo === campo;
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <div>
        <Etiqueta htmlFor={`${id}-n`}>Nombre</Etiqueta>
        <input id={`${id}-n`} data-foco autoFocus={!valor.nombre} value={valor.nombre} onChange={(e) => alCambiar({ nombre: e.target.value })} aria-invalid={mal("nombre")} autoComplete="off" maxLength={200} className={clsx(claseInput, mal("nombre") && "border-rose-500")} />
      </div>
      <div>
        <Etiqueta htmlFor={`${id}-t`}>Teléfono</Etiqueta>
        <input id={`${id}-t`} type="tel" autoFocus={Boolean(valor.nombre) && !valor.telefono} value={valor.telefono} onChange={(e) => alCambiar({ telefono: e.target.value })} aria-invalid={mal("telefono")} autoComplete="off" maxLength={40} placeholder="300 123 4567" className={clsx(claseInput, mal("telefono") && "border-rose-500")} />
      </div>
      {deEmpresas ? (
        <div className="sm:col-span-2">
          <Etiqueta htmlFor={`${id}-e`}>Empresa (opcional)</Etiqueta>
          <input id={`${id}-e`} value={valor.empresa} onChange={(e) => alCambiar({ empresa: e.target.value })} autoComplete="off" maxLength={200} className={claseInput} />
        </div>
      ) : null}
    </div>
  );
}

export function AvisoError({ children }: { children: ReactNode }) {
  return (
    <div
      role="alert"
      // Va al final de la ventana: si quedó fuera de la vista, se baja hasta él.
      ref={(el) => el?.scrollIntoView({ block: "nearest" })}
      className="animate-aparecer flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-800"
    >
      {children}
    </div>
  );
}
