"use client";

import clsx from "clsx";
import { useMemo, useState, type ReactNode } from "react";
import { claseInput, Tarjeta } from "@/ui/basicos";
import { Boton } from "@/ui/boton";
import { Icono } from "@/ui/icono";
import type { ProspectoVista } from "../datos";
import { CANALES } from "../secuencia";
import { ciudadesDe, contar, DATOS, filtrar, fuentesDe, mediosDeVista, OPCIONES_ESTADO, ORDENES, siguientePaso, SIN_FILTROS, VISTAS, type Filtros } from "../vista";
import { proximoTexto } from "./ficha";
import { EstadoProspecto, IconoCanal, Logo, Prioridad, telefonoBonito } from "./piezas";

const POR_PAGINA = 25;
type Pedido = "repartir" | "asignar" | "camila" | "borrar";

export function Empresas({ prospectos, hoy, equipo, filtros, setFiltros, marcadas, setMarcadas, puede, alAbrir, alPedir }: { prospectos: ProspectoVista[]; hoy: string; equipo: { id: string; nombre: string }[]; filtros: Filtros; setFiltros: (f: Filtros) => void; marcadas: Set<string>; setMarcadas: (s: Set<string>) => void; puede: { repartir: boolean; eliminar: boolean }; alAbrir: (id: string) => void; alPedir: (v: Pedido) => void }) {
  const [pagina, setPagina] = useState(0);
  const [abiertos, setAbiertos] = useState(false);
  const nombreDe = useMemo(() => new Map(equipo.map((e) => [e.id, e.nombre])), [equipo]);
  const opciones = useMemo(() => ({ ciudades: contar(prospectos, ciudadesDe), fuentes: contar(prospectos, fuentesDe) }), [prospectos]);
  // Los números de las vistas respetan los demás filtros: «Bogotá» + «Sigue correo» dice cuántas hay de las dos.
  const sinVista = useMemo(() => filtrar(prospectos, { ...filtros, vista: "" }, hoy), [prospectos, filtros, hoy]);
  const lista = useMemo(() => filtrar(prospectos, filtros, hoy), [prospectos, filtros, hoy]);
  const paginas = Math.max(1, Math.ceil(lista.length / POR_PAGINA));
  const actual = Math.min(pagina, paginas - 1);
  const visibles = lista.slice(actual * POR_PAGINA, (actual + 1) * POR_PAGINA);
  const cambiar = (c: Partial<Filtros>) => {
    setFiltros({ ...filtros, ...c });
    setPagina(0);
  };
  const activos = (["estado", "prioridad", "tipo", "ciudad", "datos", "quien", "fuente"] as const).filter((k) => filtros[k]).length;
  const hayFiltros = activos > 0 || Boolean(filtros.q || filtros.vista);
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
        </div>
        <div className="flex gap-2">
          <input type="search" aria-label="Buscar" placeholder="Buscar empresa, persona, cargo o ciudad" value={filtros.q} onChange={(e) => cambiar({ q: e.target.value })} className={clsx(claseInput, "min-w-0 flex-1 py-1.5")} />
          <Boton className="sm:hidden" icono="Funnel" aria-expanded={abiertos} onClick={() => setAbiertos(!abiertos)}>
            Filtros{activos ? ` (${activos})` : ""}
          </Boton>
        </div>
        <div className={clsx("grid-cols-2 gap-2 sm:grid sm:grid-cols-4", abiertos ? "grid" : "hidden")}>
          {elegir("ciudad", "Ciudad", pares(opciones.ciudades.map((c) => [c.valor, `${c.valor} (${c.n})`])))}
          {elegir("tipo", "Tipo", pares([["inmobiliaria", "Inmobiliarias"], ["constructora", "Constructoras"]]))}
          {elegir("prioridad", "Prioridad", pares([["A", "Prioridad A"], ["B", "Prioridad B"], ["C", "Prioridad C"]]))}
          {elegir("datos", "Datos que tiene", pares(Object.entries(DATOS).map(([k, d]) => [k, d.titulo])))}
          {elegir("estado", "Estado", pares(OPCIONES_ESTADO))}
          {puede.repartir ? elegir("quien", "Responsable", pares([["nadie", "Sin asignar"], ...equipo.map((e): [string, string] => [e.id, e.nombre])])) : null}
          {elegir("fuente", "De qué lista salió", pares(opciones.fuentes.map((c) => [c.valor, `${c.valor} (${c.n})`])))}
          {elegir("orden", "Orden: prioridad", pares(Object.entries(ORDENES).map(([k, o]) => [k, `Orden: ${o.titulo.toLowerCase()}`])))}
        </div>
      </div>
      {marcadas.size ? (
        <div className="sticky top-0 z-10 flex flex-wrap items-center gap-2 border-b border-slate-100 bg-marca-50 px-3 py-2 text-sm text-slate-800">
          <span className="mr-1 font-medium">
            {marcadas.size} {marcadas.size === 1 ? "elegida" : "elegidas"}
          </span>
          {puede.repartir ? (
            <>
              <Boton tamano="sm" icono="Workflow" onClick={() => alPedir("repartir")}>
                Repartir por canal
              </Boton>
              <Boton tamano="sm" icono="UserPlus" onClick={() => alPedir("asignar")}>
                Asignar a alguien
              </Boton>
              <Boton tamano="sm" icono="Bot" onClick={() => alPedir("camila")}>
                Camila
              </Boton>
            </>
          ) : null}
          {puede.eliminar ? (
            <Boton tamano="sm" icono="Trash2" onClick={() => alPedir("borrar")}>
              Borrar
            </Boton>
          ) : null}
          <Boton tamano="sm" variante="fantasma" onClick={() => setMarcadas(new Set())}>
            Quitar selección
          </Boton>
        </div>
      ) : null}
      <div className="flex min-h-9 items-center justify-between gap-3 border-b border-slate-100 px-4 py-2 text-xs text-slate-500">
        {seleccionar && lista.length ? (
          <label className="flex items-center gap-3">
            <input type="checkbox" checked={todas} onChange={() => marcar(lista, !todas)} />
            Elegir {lista.length === 1 ? "la empresa" : `las ${lista.length} empresas`}
          </label>
        ) : (
          <span>
            {lista.length} {lista.length === 1 ? "empresa" : "empresas"}
          </span>
        )}
        {hayFiltros ? (
          <button type="button" onClick={() => cambiar({ ...SIN_FILTROS, orden: filtros.orden })} className="font-medium text-marca-700 hover:underline">
            Limpiar filtros
          </button>
        ) : null}
      </div>
      <ul className="divide-y divide-slate-100">
        {visibles.map((p) => {
          const paso = siguientePaso(p);
          const cuando = proximoTexto(p, hoy);
          const medios = mediosDeVista(p);
          return (
            <li key={p.id} className="flex items-center gap-3 px-4 py-2.5 hover:bg-slate-50">
              {seleccionar ? <input type="checkbox" aria-label={`Elegir ${p.nombre}`} checked={marcadas.has(p.id)} onChange={() => marcar([p], !marcadas.has(p.id))} /> : null}
              <button type="button" onClick={() => alAbrir(p.id)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
                <Logo p={p} />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2">
                    <span className="truncate text-sm font-medium text-slate-800">{p.nombre}</span>
                    <Prioridad valor={p.prioridad} />
                  </span>
                  <span className="block truncate text-xs text-slate-500">{[p.ciudad, p.personas[0]?.nombre, p.telefonos[0] ? telefonoBonito(p.telefonos[0]) : null].filter(Boolean).join(" · ")}</span>
                </span>
                <span className="hidden w-24 shrink-0 items-center gap-2 text-slate-600 md:flex">
                  {(["linkedin", "correo", "llamada"] as const).map((c) =>
                    medios[c] || (c === "linkedin" && p.linkedin) ? (
                      <span key={c} title={`${CANALES[c]}${p.canales.includes(c) ? ": ya se usó" : ""}`} className="relative">
                        <IconoCanal canal={c} />
                        {p.canales.includes(c) ? <Icono nombre="Check" className="absolute -right-1.5 -bottom-1.5 size-3 rounded-full bg-slate-800 p-px text-slate-50" /> : null}
                      </span>
                    ) : null,
                  )}
                </span>
                <span className="hidden w-40 shrink-0 text-xs text-slate-600 md:block">
                  {paso && cuando ? (
                    <span className="block">
                      <span className={clsx("font-medium", cuando === "Atrasada" ? "text-rose-700" : "text-slate-800")}>{cuando}</span> · {paso.titulo}
                    </span>
                  ) : null}
                  <span className="block truncate text-slate-500">{p.conCamila ? "Llama Camila" : p.propietarioId ? (nombreDe.get(p.propietarioId) ?? "Fuera del equipo") : "Sin asignar"}</span>
                </span>
                <span className="shrink-0 text-right md:w-32">
                  <EstadoProspecto p={p} />
                </span>
              </button>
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
  );
}
