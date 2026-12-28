"use client";

import clsx from "clsx";
import { useDeferredValue, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { claseInput, Tarjeta } from "@/ui/basicos";
import { Boton } from "@/ui/boton";
import { Icono } from "@/ui/icono";
import type { ProspectoVista } from "../datos";
import { ciudadesDe, contar, DATOS, filtrar, fuentesDe, mediosDeVista, OPCIONES_ESTADO, ORDENES, sePuedeLanzar, siguientePaso, SIN_FILTROS, VISTAS, type CanalLanzable, type Filtros } from "../vista";
import { proximoTexto } from "./ficha";
import { nombreDeVista, useVistasGuardadas } from "./vistas-guardadas";
import { EstadoProspecto, IconoCanal, Logo, Prioridad, telefonoBonito } from "./piezas";

const POR_PAGINA = 25;
const VERBO = { linkedin: "Escribir por LinkedIn", correo: "Escribir un correo", llamada: "Llamar" } as const;
const BOTON_FILA = "relative inline-flex size-8 items-center justify-center rounded-lg text-slate-600 transition-colors hover:bg-slate-200";
type Pedido = "repartir" | "asignar" | "fechas" | "borrar";

export function Empresas({ prospectos, hoy, equipo, filtros, setFiltros, marcadas, setMarcadas, puede, abiertaId, alAbrir, alPedir, alLanzar }: { prospectos: ProspectoVista[]; hoy: string; equipo: { id: string; nombre: string }[]; filtros: Filtros; setFiltros: (f: Filtros) => void; marcadas: Set<string>; setMarcadas: (s: Set<string>) => void; puede: { repartir: boolean; eliminar: boolean }; abiertaId: string | null; alAbrir: (id: string, lista: string[], canal?: string) => void; alPedir: (v: Pedido) => void; alLanzar: (canal: CanalLanzable, lista: string[]) => void }) {
  const [pagina, setPagina] = useState(0);
  const [abiertos, setAbiertos] = useState(false);
  const nombreDe = useMemo(() => new Map(equipo.map((e) => [e.id, e.nombre])), [equipo]);
  const opciones = useMemo(() => ({ ciudades: contar(prospectos, ciudadesDe), fuentes: contar(prospectos, fuentesDe) }), [prospectos]);
  // Al escribir, la letra sale de una y la lista se acomoda enseguida.
  const aplicados = useDeferredValue(filtros);
  // Los números de las vistas respetan los demás filtros: «Bogotá» + «Sigue correo» dice cuántas hay de las dos.
  const sinVista = useMemo(() => filtrar(prospectos, { ...aplicados, vista: "" }, hoy), [prospectos, aplicados, hoy]);
  const lista = useMemo(() => filtrar(prospectos, aplicados, hoy), [prospectos, aplicados, hoy]);
  const paginas = Math.max(1, Math.ceil(lista.length / POR_PAGINA));
  const actual = Math.min(pagina, paginas - 1);
  const visibles = lista.slice(actual * POR_PAGINA, (actual + 1) * POR_PAGINA);
  const cambiar = (c: Partial<Filtros>) => {
    setFiltros({ ...filtros, ...c });
    setPagina(0);
  };
  const activos = (["estado", "tipo", "datos", "quien", "fuente"] as const).filter((k) => filtros[k]).length;
  const hayFiltros = activos > 0 || Boolean(filtros.q || filtros.vista || filtros.ciudad || filtros.prioridad);
  const { vistas, agregar, quitar } = useVistasGuardadas();
  const nombreVista = nombreDeVista(filtros, (id) => nombreDe.get(id) ?? "Fuera del equipo");
  const buscador = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (e.key !== "/" || e.metaKey || e.ctrlKey || (e.target as HTMLElement | null)?.closest?.("input,textarea,select") || document.querySelector("[role=dialog][aria-modal=true]")) return;
      e.preventDefault();
      buscador.current?.focus();
    };
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, []);
  const abrir = (id: string, canal?: string) => alAbrir(id, lista.map((p) => p.id), canal);
  // Con Mayúsculas se marca todo lo que hay entre la última casilla y esta.
  const ultima = useRef<string | null>(null);
  const marcarFila = (p: ProspectoVista, rango: boolean) => {
    const desde = rango ? lista.findIndex((x) => x.id === ultima.current) : -1;
    const hasta = lista.indexOf(p);
    marcar(desde < 0 ? [p] : lista.slice(Math.min(desde, hasta), Math.max(desde, hasta) + 1), !marcadas.has(p.id));
    ultima.current = p.id;
  };
  const seleccionar = puede.repartir || puede.eliminar;
  const todas = lista.length > 0 && lista.every((p) => marcadas.has(p.id));
  const marcar = (cuales: ProspectoVista[], si: boolean) => {
    const s = new Set(marcadas);
    for (const p of cuales) {
      if (si) s.add(p.id);
      else s.delete(p.id);
    }
    setMarcadas(s);
  };
  const irA = (n: number) => {
    setPagina(n);
    document.getElementById("empresas")?.scrollIntoView({ block: "start" });
  };
  const elegir = (k: keyof Filtros, titulo: string, hijos: ReactNode) => (
    <select aria-label={titulo} value={filtros[k]} onChange={(e) => cambiar({ [k]: e.target.value })} className={clsx(claseInput, "py-1.5", filtros[k] && k !== "orden" && "!border-marca-600 font-medium")}>
      <option value="">{titulo}</option>
      {hijos}
    </select>
  );
  const pares = (xs: [string, string][]) =>
    xs.map(([v, t]) => (
      <option key={v} value={v}>
        {t}
      </option>
    ));

  return (
    <>
    <Tarjeta sinRelleno>
      <div id="empresas" className="space-y-3 border-b border-slate-100 p-3">
        <div role="group" aria-label="Vistas rápidas" className="flex gap-1.5 overflow-x-auto [scrollbar-width:none]">
          {VISTAS.map((v) => {
            const n = sinVista.filter((p) => v.va(p, hoy)).length;
            const activa = filtros.vista === v.id;
            return (
              <button key={v.id} type="button" aria-pressed={activa} onClick={() => cambiar({ vista: v.id })} className={clsx("rounded-full px-3 py-1.5 text-xs font-medium whitespace-nowrap", activa ? "bg-slate-800 text-slate-50" : "bg-slate-100 text-slate-700 hover:bg-slate-200")}>
                {v.titulo} <span className="tabular-nums opacity-70">{n}</span>
              </button>
            );
          })}
          {vistas.map((v) => {
            const activa = v.nombre === nombreVista;
            return (
              <span key={v.nombre} className={clsx("animate-aparecer inline-flex shrink-0 items-center rounded-full border text-xs font-medium", activa ? "border-slate-800 text-slate-800" : "border-slate-200 text-slate-600")}>
                <button type="button" aria-pressed={activa} onClick={() => cambiar(v.filtros)} className="py-1.5 pl-3 whitespace-nowrap hover:text-slate-800">
                  {v.nombre}
                </button>
                <button type="button" onClick={() => quitar(v.nombre)} aria-label={`Quitar la vista ${v.nombre}`} title="Quitar esta vista" className="px-2 py-1.5 opacity-60 hover:opacity-100">
                  <Icono nombre="X" className="size-3" />
                </button>
              </span>
            );
          })}
        </div>
        <div className="grid grid-cols-2 gap-2 sm:flex">
          <input ref={buscador} type="search" aria-label="Buscar" title="Buscar (/)" placeholder="Buscar empresa, persona o cargo" value={filtros.q} onChange={(e) => cambiar({ q: e.target.value })} className={clsx(claseInput, "col-span-2 min-w-0 flex-1 py-1.5")} />
          <div className="sm:w-44">{elegir("ciudad", "Ciudad", pares(opciones.ciudades.map((c) => [c.valor, `${c.valor} (${c.n})`])))}</div>
          <div className="sm:w-36">{elegir("prioridad", "Prioridad", pares([["A", "Prioridad A"], ["B", "Prioridad B"], ["C", "Prioridad C"]]))}</div>
          <Boton className="col-span-2" icono="Funnel" aria-expanded={abiertos} onClick={() => setAbiertos(!abiertos)}>
            Más filtros{activos ? ` (${activos})` : ""}
          </Boton>
        </div>
        {abiertos ? (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {elegir("tipo", "Tipo", pares([["inmobiliaria", "Inmobiliarias"], ["constructora", "Constructoras"]]))}
            {elegir("datos", "Datos que tiene", pares(Object.entries(DATOS).map(([k, d]) => [k, d.titulo])))}
            {elegir("estado", "Estado", pares(OPCIONES_ESTADO))}
            {puede.repartir ? elegir("quien", "Responsable", pares([["nadie", "Sin asignar"], ...equipo.map((e): [string, string] => [e.id, e.nombre])])) : null}
            {elegir("fuente", "De qué lista salió", pares(opciones.fuentes.map((c) => [c.valor, `${c.valor} (${c.n})`])))}
            {elegir("orden", "Orden: prioridad", pares(Object.entries(ORDENES).map(([k, o]) => [k, `Orden: ${o.titulo.toLowerCase()}`])))}
          </div>
        ) : null}
      </div>
      <div className="flex min-h-9 items-center justify-between gap-3 border-b border-slate-100 px-4 py-2 text-xs text-slate-500">
        {seleccionar && lista.length ? (
          <span className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <label className="flex items-center gap-3 text-slate-700">
              <input type="checkbox" checked={todas} onChange={() => marcar(lista, !todas)} />
              Elegir {lista.length === 1 ? "la empresa" : `las ${lista.length} empresas`}
            </label>
            {[10, 25, 50]
              .filter((n) => n < lista.length)
              .map((n) => (
                <button key={n} type="button" onClick={() => setMarcadas(new Set(lista.slice(0, n).map((p) => p.id)))} className="hidden font-medium hover:text-slate-800 hover:underline sm:inline">
                  Primeras {n}
                </button>
              ))}
          </span>
        ) : (
          <span>
            {lista.length} {lista.length === 1 ? "empresa" : "empresas"}
          </span>
        )}
        <span className="flex shrink-0 flex-wrap items-center justify-end gap-x-4 gap-y-1">
          {hayFiltros ? (
            <>
              <button type="button" onClick={() => cambiar({ ...SIN_FILTROS, orden: filtros.orden })} className="font-medium text-slate-600 hover:underline">
                Limpiar
              </button>
              {vistas.some((v) => v.nombre === nombreVista) || !(activos || filtros.q || filtros.ciudad || filtros.prioridad) ? null : (
                <button type="button" onClick={() => agregar({ nombre: nombreVista, filtros })} className="font-medium text-slate-600 hover:underline">
                  Guardar vista
                </button>
              )}
            </>
          ) : null}
          {lista.length ? (
            <button type="button" onClick={() => abrir(lista[0]!.id)} className="inline-flex items-center gap-1 font-medium text-marca-700 hover:underline">
              <Icono nombre="Play" className="size-3.5" />
              Ver una por una
            </button>
          ) : null}
        </span>
      </div>
      <ul className="divide-y divide-slate-100">
        {visibles.map((p) => {
          const paso = siguientePaso(p);
          const cuando = proximoTexto(p, hoy);
          const medios = mediosDeVista(p);
          return (
            <li key={p.id} className={clsx("flex items-center gap-3 px-4 py-2.5 transition-colors", p.id === abiertaId ? "bg-slate-100" : marcadas.has(p.id) ? "bg-slate-50" : "hover:bg-slate-50")}>
              {seleccionar ? <input type="checkbox" aria-label={`Elegir ${p.nombre}`} checked={marcadas.has(p.id)} onChange={(e) => marcarFila(p, (e.nativeEvent as MouseEvent).shiftKey === true)} /> : null}
              <button type="button" onClick={() => abrir(p.id)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
                <Logo p={p} />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2">
                    <span className="truncate text-sm font-medium text-slate-800">{p.nombre}</span>
                    <Prioridad valor={p.prioridad} />
                  </span>
                  <span className="block truncate text-xs text-slate-500">{[p.ciudad, p.personas[0] ? [p.personas[0].nombre, p.personas[0].cargo].filter(Boolean).join(", ") : p.telefonos[0] ? telefonoBonito(p.telefonos[0]) : null].filter(Boolean).join(" · ")}</span>
                </span>
                <span className="hidden w-40 shrink-0 text-xs text-slate-600 lg:block">
                  {paso && cuando ? (
                    <span className="block">
                      <span className={clsx("font-medium", cuando === "Atrasada" ? "text-rose-700" : "text-slate-800")}>{cuando}</span> · {paso.titulo}
                    </span>
                  ) : null}
                  <span className="block truncate text-slate-500">{p.conCamila ? "Llama Camila" : p.propietarioId ? (nombreDe.get(p.propietarioId) ?? "Fuera del equipo") : "Sin asignar"}</span>
                </span>
                <span className="shrink-0 text-right md:w-28">
                  <EstadoProspecto p={p} />
                </span>
              </button>
              <span className="hidden w-36 shrink-0 items-center justify-end gap-1 md:flex">
                {(["linkedin", "correo", "llamada"] as const).map((c) =>
                  medios[c] || (c === "linkedin" && p.linkedin) ? (
                    <button key={c} type="button" onClick={() => abrir(p.id, c)} title={`${VERBO[c]}${p.canales.includes(c) ? " (ya se usó)" : ""}`} aria-label={`${VERBO[c]}: ${p.nombre}`} className={BOTON_FILA}>
                      <IconoCanal canal={c} />
                      {p.canales.includes(c) ? <Icono nombre="Check" className="absolute right-0 bottom-0 size-3 rounded-full bg-slate-800 p-px text-slate-50" /> : null}
                    </button>
                  ) : null,
                )}
                {puede.repartir && sePuedeLanzar(p, "llamada") ? (
                  <button type="button" onClick={() => alLanzar("llamada", [p.id])} title="Que la llame Camila" aria-label={`Que Camila llame a ${p.nombre}`} className={clsx(BOTON_FILA, "text-marca-700")}>
                    <Icono nombre="Bot" />
                  </button>
                ) : null}
              </span>
            </li>
          );
        })}
      </ul>
      {lista.length === 0 ? <p className="px-4 py-10 text-center text-sm text-slate-500">Ninguna empresa coincide con estos filtros.</p> : null}
      {paginas > 1 ? (
        <nav aria-label="Páginas" className="flex items-center justify-between gap-3 border-t border-slate-100 p-3 text-sm text-slate-600">
          <Boton icono="ChevronLeft" disabled={actual === 0} onClick={() => irA(actual - 1)}>
            Anterior
          </Boton>
          <span className="tabular-nums">
            {actual * POR_PAGINA + 1} a {Math.min(lista.length, (actual + 1) * POR_PAGINA)} de {lista.length}
          </span>
          <Boton disabled={actual === paginas - 1} onClick={() => irA(actual + 1)}>
            Siguiente
            <Icono nombre="ChevronRight" />
          </Boton>
        </nav>
      ) : null}
    </Tarjeta>
    {marcadas.size ? (
      <div role="region" aria-label="Acciones con las elegidas" className="animate-subir sticky bottom-3 z-20 mx-auto flex w-fit max-w-full flex-wrap items-center justify-center gap-2 rounded-2xl border border-slate-300 bg-white p-2 shadow-lg">
        <span className="px-2 text-sm font-semibold text-slate-800 tabular-nums">
          {marcadas.size} {marcadas.size === 1 ? "elegida" : "elegidas"}
        </span>
        {puede.repartir ? (
          <>
            <Boton tamano="sm" variante="primario" icono="Bot" onClick={() => alLanzar("llamada", [...marcadas])}>
              Llamar con Camila
            </Boton>
            <Boton tamano="sm" icono="Send" onClick={() => alLanzar(filtros.vista === "correo" ? "correo" : "linkedin", [...marcadas])}>
              Escribirles
            </Boton>
            <Boton tamano="sm" icono="CalendarClock" onClick={() => alPedir("fechas")}>
              Cambiar fecha
            </Boton>
            <Boton tamano="sm" icono="Workflow" onClick={() => alPedir("repartir")}>
              Repartir
            </Boton>
            <Boton tamano="sm" icono="UserPlus" onClick={() => alPedir("asignar")}>
              Asignar
            </Boton>
          </>
        ) : null}
        {puede.eliminar ? <Boton tamano="sm" variante="fantasma" icono="Trash2" aria-label="Borrar las elegidas" title="Borrar" onClick={() => alPedir("borrar")} /> : null}
        <Boton tamano="sm" variante="fantasma" icono="X" aria-label="Quitar la selección" title="Quitar la selección" onClick={() => setMarcadas(new Set())} />
      </div>
    ) : null}
    </>
  );
}
