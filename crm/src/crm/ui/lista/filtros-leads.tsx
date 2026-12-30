"use client";

import clsx from "clsx";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { Flotante } from "@/ui/flotante";
import { Icono } from "@/ui/icono";
import { campoDeFiltro } from "../../objetos";
import type { EstadoLista } from "../../parametros";
import { FILTROS_RAPIDOS, NINGUNO } from "../../seguimiento";
import { opcionesDeFiltro } from "../../servidor/seguimiento";
import type { OpcionFiltro } from "../../servidor/seguimiento-datos";
import type { Condicion, DefObjeto } from "../../tipos";

const esRapido = (c: Condicion) => FILTROS_RAPIDOS.some((f) => f.campo === c.campo) && ["en", "igual", "vacio"].includes(c.operador);
const valoresDe = (filtros: Condicion[], campo: string) => filtros.filter((c) => c.campo === campo && esRapido(c)).flatMap((c) => (c.operador === "vacio" ? [NINGUNO] : (c.valor ?? [])));

/** Los filtros que no caben en los botones (un campo cualquiera, desde «Más filtros»): se muestran aparte y se quitan uno a uno. */
export const filtrosAparte = (filtros: Condicion[]) => filtros.filter((c) => !esRapido(c));

/**
 * Buscar y filtrar leads sin saber cómo se llaman los campos: se escribe y la lista cambia sola; cada botón abre sus opciones
 * con cuántos leads hay en cada una y se pueden marcar varias.
 */
export function FiltrosLeads({ def, estado, nombres, url, sinAsesor }: { def: DefObjeto; estado: EstadoLista; nombres: Record<string, string>; url: (cambios: Partial<Record<string, string | null>>) => string; sinAsesor: boolean }) {
  const router = useRouter();
  const [pendiente, iniciar] = useTransition();
  const ir = (destino: string) => iniciar(() => router.replace(destino, { scroll: false }));
  const poner = (campo: string, valores: string[]) => {
    const resto = estado.filtros.filter((c) => !(c.campo === campo && esRapido(c)));
    const f = valores.length ? [...resto, { campo, operador: "en" as const, valor: valores }] : resto;
    ir(url({ f: f.length ? JSON.stringify(f) : null, pagina: null }));
  };
  const hay = Boolean(estado.q || estado.filtros.length);
  return (
    <div role="search" aria-label="Buscar y filtrar leads" aria-busy={pendiente} className="flex min-w-0 flex-wrap items-center gap-1.5">
      <Buscador key={estado.vista} q={estado.q} alBuscar={(q) => ir(url({ q: q || null, pagina: null }))} pendiente={pendiente} />
      {/* En el celular, los botones van en una sola fila que se desliza: así la lista queda a la vista. */}
      <div className="sin-barra flex min-w-0 items-center gap-1.5 max-sm:w-full max-sm:overflow-x-auto sm:flex-wrap">
        {FILTROS_RAPIDOS.filter((f) => !(sinAsesor && f.campo === "propietarioId")).map((f) => (
          <BotonFiltro key={f.campo} campo={f.campo} etiqueta={f.etiqueta} def={def} estado={estado} nombres={nombres} elegidos={valoresDe(estado.filtros, f.campo)} alCambiar={(v) => poner(f.campo, v)} />
        ))}
        {hay ? (
          <Link href={url({ f: null, q: null, pagina: null })} className="inline-flex h-8 shrink-0 items-center rounded-full px-2.5 text-xs font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-800">
            Limpiar
          </Link>
        ) : null}
      </div>
    </div>
  );
}

function Buscador({ q, alBuscar, pendiente }: { q: string; alBuscar: (q: string) => void; pendiente: boolean }) {
  const [texto, setTexto] = useState(q);
  const enviado = useRef(q);
  const buscar = useRef(alBuscar);
  useEffect(() => {
    buscar.current = alBuscar;
  });
  // Si la búsqueda cambia desde fuera (atrás, «Limpiar»), la caja lo muestra; lo que se está escribiendo no se pisa.
  useEffect(() => {
    if (q !== enviado.current) {
      enviado.current = q;
      setTexto(q);
    }
  }, [q]);
  useEffect(() => {
    const limpio = texto.trim();
    if (limpio === enviado.current) return;
    const t = setTimeout(() => {
      enviado.current = limpio;
      buscar.current(limpio);
    }, 300);
    return () => clearTimeout(t);
  }, [texto]);
  return (
    <label className="relative block max-sm:w-full">
      <span className="sr-only">Buscar leads</span>
      <Icono nombre={pendiente ? "LoaderCircle" : "Search"} className={clsx("pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400", pendiente && "animate-spin")} />
      <input type="search" value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Nombre, teléfono, correo…" autoComplete="off" className="h-8 w-60 rounded-full border border-slate-200 bg-white pr-3 pl-9 text-sm text-slate-800 placeholder:text-slate-400 focus:border-marca-600 focus:ring-2 focus:ring-marca-600/20 focus:outline-none max-sm:h-10 max-sm:w-full" />
    </label>
  );
}

function BotonFiltro({ campo, etiqueta, def, estado, nombres, elegidos, alCambiar }: { campo: string; etiqueta: string; def: DefObjeto; estado: EstadoLista; nombres: Record<string, string>; elegidos: string[]; alCambiar: (v: string[]) => void }) {
  const boton = useRef<HTMLButtonElement>(null);
  const [abierto, setAbierto] = useState(false);
  const [opciones, setOpciones] = useState<OpcionFiltro[] | null>(null);
  const [marcadas, setMarcadas] = useState(elegidos);
  const [texto, setTexto] = useState("");
  const propias = campoDeFiltro(def, campo)?.opciones;
  const iconoDe = (v: string) => propias?.find((o) => o.valor === v);
  const nombreDe = (v: string) => propias?.find((o) => o.valor === v)?.etiqueta ?? opciones?.find((o) => o.valor === v)?.etiqueta ?? nombres[v] ?? (v === NINGUNO ? "Ninguno" : "…");

  const abrir = () => {
    if (abierto) return setAbierto(false);
    setMarcadas(elegidos);
    setTexto("");
    setAbierto(true);
    void opcionesDeFiltro(campo, { vista: estado.vista, q: estado.q, f: JSON.stringify(estado.filtros) })
      .then(setOpciones)
      .catch(() => setOpciones([]));
  };
  const cambiar = (v: string[]) => {
    setMarcadas(v);
    alCambiar(v);
  };
  const activo = elegidos.length > 0;
  const visibles = opciones?.filter((o) => o.etiqueta.toLowerCase().includes(texto.trim().toLowerCase()));
  return (
    <>
      <button
        ref={boton}
        type="button"
        onClick={abrir}
        aria-haspopup="dialog"
        aria-expanded={abierto}
        className={clsx(
          "inline-flex h-8 max-w-56 shrink-0 items-center gap-1 rounded-full border pr-2 pl-3 text-xs font-medium transition-colors duration-150",
          activo ? "border-slate-800 bg-slate-800 text-(--superficie)" : "border-slate-200 bg-white text-slate-700 hover:border-slate-400",
        )}
      >
        <span className="truncate">{activo ? `${etiqueta}: ${nombreDe(elegidos[0]!)}` : etiqueta}</span>
        {elegidos.length > 1 ? <span className="tabular-nums">+{elegidos.length - 1}</span> : null}
        <Icono nombre="ChevronDown" className="size-3.5 shrink-0 opacity-70" />
      </button>
      {abierto ? (
        <Flotante boton={boton} alinear="izquierda" alCerrar={() => setAbierto(false)} ancho={272} etiqueta={`Filtrar por ${etiqueta.toLowerCase()}`} className="p-1.5">
          {(opciones?.length ?? 0) > 8 ? (
            <input data-foco value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Buscar" aria-label={`Buscar en ${etiqueta.toLowerCase()}`} className="mb-1 h-8 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-sm text-slate-800 focus:border-marca-600 focus:outline-none" />
          ) : null}
          <ul className="desplazable max-h-72 overflow-y-auto">
            {opciones === null ? <li className="px-2.5 py-2 text-sm text-slate-500">Cargando…</li> : visibles?.length === 0 ? <li className="px-2.5 py-2 text-sm text-slate-500">No hay opciones.</li> : null}
            {visibles?.map((o) => {
              const si = marcadas.includes(o.valor);
              const propia = iconoDe(o.valor);
              return (
                <li key={o.valor}>
                  <label className={clsx("flex cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm hover:bg-slate-100", o.total === 0 && !si ? "text-slate-400" : "text-slate-800")}>
                    <input type="checkbox" checked={si} onChange={() => cambiar(si ? marcadas.filter((x) => x !== o.valor) : [...marcadas, o.valor])} className="size-4 shrink-0 accent-marca-700" />
                    {propia?.icono && propia.simple ? <Icono nombre={propia.icono} className={clsx("size-4 shrink-0", propia.color)} /> : null}
                    <span className="min-w-0 flex-1 truncate">{o.etiqueta}</span>
                    <span className="text-xs text-slate-500 tabular-nums">{o.total.toLocaleString("es-CO")}</span>
                  </label>
                </li>
              );
            })}
          </ul>
          {marcadas.length ? (
            <button type="button" onClick={() => cambiar([])} className="mt-1 w-full rounded-lg border-t border-slate-100 px-2.5 py-2 text-left text-xs font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-800">
              Quitar este filtro
            </button>
          ) : null}
        </Flotante>
      ) : null}
    </>
  );
}
