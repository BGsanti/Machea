"use client";

import clsx from "clsx";
import Link from "next/link";
import { Fragment } from "react";
import { Icono } from "@/ui/icono";
import { haceCuanto, POR_DECIDIR, sugerirDecision } from "../../calificacion";
import { formatoFechaHora, iniciales, nombreVisible, type FilaConNombres } from "../../formato";
import type { PasoLead } from "../../seguimiento";
import type { Campo, DefObjeto } from "../../tipos";
import { AccionesContacto } from "../acciones-contacto";
import { AgendarBoton, CalificarBoton } from "../calificar/opciones";
import { AvatarLead, InsigniaEstado, InsigniaTemperatura } from "../insignias-lead";
import { ProximoPaso } from "../proximo-paso";
import { ValorCampo } from "../valor-campo";

/**
 * La tabla de leads: quién es, qué busca, en qué va y qué sigue. Tocar la fila abre la vista rápida; a la derecha, siempre a la
 * vista, lo que toca hacer con cada uno: calificar si falta decidir, agendar si calificó y no tiene cita.
 */
export function TablaLeads({
  def,
  base,
  app,
  moneda,
  filas,
  columnas: todas,
  pasos,
  ahora,
  seleccion,
  alSeleccionar,
  orden,
  direccion,
  urlOrden,
  alAbrir,
  alMenu,
}: {
  def: DefObjeto;
  base: string;
  app: string;
  moneda: string;
  filas: FilaConNombres[];
  columnas: Campo[];
  /** Lo que sigue con cada lead. */
  pasos: Record<string, PasoLead>;
  ahora: string;
  seleccion: string[];
  alSeleccionar: (ids: string[]) => void;
  orden: string | null;
  direccion: "asc" | "desc";
  urlOrden: (campo: string, direccion: "asc" | "desc") => string;
  alAbrir: (fila: FilaConNombres) => void;
  alMenu: (fila: FilaConNombres, boton: HTMLElement) => void;
}) {
  // Cada celda responde una sola pregunta, y lo que se lee junto va junto: qué busca debajo del nombre, la temperatura debajo del
  // estado y el canal debajo de «Llegó». Así cabe sin deslizar en un portátil.
  const tiene = (n: string) => todas.some((c) => c.nombre === n);
  const canal = tiene("creadoEn") ? todas.find((c) => c.nombre === "canalId") : undefined;
  const conCanal = Boolean(canal);
  const columnas = todas.filter((c) => !["interes", "cargo", "compania"].includes(c.nombre) && !(c.nombre === "canalId" && conCanal) && !(c.nombre === "valoracion" && tiene("estado")));
  const detalle = (f: FilaConNombres, nombre: string) =>
    String(f.interes || [f.cargo, f.compania !== nombre && f.compania !== "Persona natural" ? f.compania : null].filter(Boolean).join(" · ") || f.telefono || f.email || "Sin datos de contacto");
  const paso = (f: FilaConNombres, nombre: string, clase?: string) => (f.convertido || f.noContactar ? null : <ProximoPaso lead={{ id: f.id, nombre }} paso={pasos[f.id]} estado={String(f.estado ?? "")} ahora={ahora} clase={clase} />);
  const todos = filas.length > 0 && seleccion.length === filas.length;
  const alternar = (id: string) => alSeleccionar(seleccion.includes(id) ? seleccion.filter((s) => s !== id) : [...seleccion, id]);
  /** Un clic normal abre la vista rápida; con Ctrl, ⌘ o clic central, la ficha en otra pestaña. */
  const abrirNombre = (e: React.MouseEvent, f: FilaConNombres) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    alAbrir(f);
  };
  /** Lo que toca hacer con el lead: calificar si falta decidir, agendar si calificó y no tiene cita. */
  const siguiente = (f: FilaConNombres, nombre: string) =>
    f.convertido ? null : POR_DECIDIR.includes(String(f.estado)) ? (
      <CalificarBoton lead={{ id: f.id, nombre }} sugerencia={sugerirDecision({ valoracion: f.valoracion ? String(f.valoracion) : null, cita: false })} />
    ) : f.estado === "calificado" && !pasos[f.id]?.cita ? (
      <AgendarBoton lead={{ id: f.id, nombre }} etiqueta="Agendar" />
    ) : null;
  const botonMenu = (f: FilaConNombres, nombre: string) => (
    <button type="button" onClick={(e) => alMenu(f, e.currentTarget)} aria-haspopup="menu" aria-label={`Más acciones de ${nombre}`} className="inline-flex size-8 items-center justify-center rounded-[10px] text-slate-500 hover:bg-slate-200 hover:text-slate-800">
      <Icono nombre="Ellipsis" className="size-4" />
    </button>
  );

  return (
    <>
    {/* En el celular, tarjetas: en una tabla angosta el estado y los botones quedaban fuera de la pantalla. */}
    <ul className="divide-y divide-slate-100 lg:hidden">
      {filas.map((f) => {
        const nombre = nombreVisible(def, f);
        const estado = String(f.estado ?? "");
        return (
          <li key={f.id} className={clsx("px-4 py-3.5", seleccion.includes(f.id) && "bg-marca-50")}>
            <div className="flex items-start gap-3">
              <input type="checkbox" checked={seleccion.includes(f.id)} onChange={() => alternar(f.id)} aria-label={`Seleccionar ${nombre}`} className="mt-2.5 size-4 accent-marca-700" />
              <Link href={`${base}/${f.id}`} onClick={(e) => abrirNombre(e, f)} className="flex min-w-0 flex-1 items-start gap-3">
                <AvatarLead nombre={nombre} estado={estado} tamano="md" />
                <span className="min-w-0 flex-1">
                  <span className={clsx("block truncate text-sm font-semibold", estado === "no_calificado" ? "text-slate-500" : "text-slate-800")}>{nombre}</span>
                  <span className="block truncate text-xs text-slate-500">{detalle(f, nombre)}</span>
                  <span className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1">
                    <InsigniaEstado estado={estado} />
                    <InsigniaTemperatura valor={f.valoracion} />
                    <span className="text-xs text-slate-500">{haceCuanto(f.creadoEn as string, ahora)}</span>
                  </span>
                </span>
              </Link>
              {botonMenu(f, nombre)}
            </div>
            <div className="mt-1.5 pl-[4.25rem]">{paso(f, nombre)}</div>
            <div className="mt-2 flex items-center gap-1.5 pl-[4.75rem]">
              {siguiente(f, nombre)}
              <AccionesContacto telefono={f.telefono} nombre={nombre} soloIconos />
            </div>
          </li>
        );
      })}
    </ul>
    <div className="desplazable relative hidden overflow-x-auto lg:block">
      <table className="w-full border-separate border-spacing-0 text-sm">
        <thead>
          <tr className="bg-slate-50 text-left text-xs text-slate-600 [&>th]:border-b [&>th]:border-slate-200">
            <th className="w-10 py-2 pr-1 pl-4">
              <input type="checkbox" checked={todos} onChange={() => alSeleccionar(todos ? [] : filas.map((f) => f.id))} aria-label="Seleccionar todos los de esta página" className="size-4 accent-marca-700" />
            </th>
            {columnas.map((c) => {
              const activa = orden === c.nombre;
              return (
                <Fragment key={c.nombre}>
                {c.nombre === "creadoEn" ? <th className="px-2.5 py-2 font-medium whitespace-nowrap">Próximo paso</th> : null}
                <th className={clsx("px-2.5 py-2 font-medium whitespace-nowrap", c.nombre === "propietarioId" && "max-lg:hidden")} aria-sort={activa ? (direccion === "asc" ? "ascending" : "descending") : undefined}>
                  <Link href={urlOrden(c.nombre, activa && direccion === "asc" ? "desc" : "asc")} className="inline-flex items-center gap-1 hover:text-slate-900">
                    {c.etiqueta}
                    {activa ? <Icono nombre={direccion === "asc" ? "ArrowUp" : "ArrowDown"} className="size-3" /> : null}
                  </Link>
                </th>
                </Fragment>
              );
            })}
            <th className="sticky right-0 bg-slate-50 px-3 py-2 text-right font-medium"><span className="sr-only">Acciones</span></th>
          </tr>
        </thead>
        <tbody>
          {filas.map((f) => {
            const nombre = nombreVisible(def, f);
            const marcada = seleccion.includes(f.id);
            const estado = String(f.estado ?? "");
            const fondo = marcada ? "bg-slate-100" : "bg-white group-hover/fila:bg-slate-50";
            return (
              <tr
                key={f.id}
                onClick={(e) => {
                  // Lo que se abre encima (el menú de calificar) cuelga de la fila en React, pero no está dentro de ella.
                  const t = e.target as HTMLElement;
                  if (!e.currentTarget.contains(t) || t.closest("a,button,input,label") || window.getSelection()?.toString()) return;
                  alAbrir(f);
                }}
                className="group/fila cursor-pointer [&>td]:border-b [&>td]:border-slate-100"
              >
                <td className={clsx("py-2.5 pr-1 pl-4", fondo)}>
                  <input type="checkbox" checked={marcada} onChange={() => alternar(f.id)} aria-label={`Seleccionar ${nombre}`} className="size-4 accent-marca-700" />
                </td>
                {columnas.map((c, j) => (
                  <Fragment key={c.nombre}>
                  {c.nombre === "creadoEn" ? <td className={clsx("max-w-48 px-0.5 py-2", fondo)}>{paso(f, nombre)}</td> : null}
                  <td className={clsx("px-2.5 py-2.5 text-slate-700", j === 0 ? "max-w-56" : "max-w-40", c.nombre === "propietarioId" && "max-lg:hidden", fondo)}>
                    {j === 0 ? (
                      <Link
                        href={`${base}/${f.id}`}
                        onClick={(e) => abrirNombre(e, f)}
                        className="group/nombre flex items-center gap-3"
                      >
                        <AvatarLead nombre={nombre} estado={estado} />
                        <span className="min-w-0">
                          <span className={clsx("block truncate font-semibold group-hover/nombre:text-marca-700", estado === "no_calificado" ? "text-slate-500" : "text-slate-800")}>{nombre}</span>
                          <span className="block truncate text-xs text-slate-500 tabular-nums">{detalle(f, nombre)}</span>
                        </span>
                      </Link>
                    ) : c.nombre === "estado" ? (
                      <>
                        <ValorCampo campo={c} fila={f} app={app} moneda={moneda} />
                        {f.valoracion ? <span className="mt-1 block"><InsigniaTemperatura valor={f.valoracion} /></span> : null}
                      </>
                    ) : c.nombre === "creadoEn" ? (
                      <>
                        <time dateTime={new Date(f.creadoEn as string).toISOString()} title={formatoFechaHora(f.creadoEn)} className="block whitespace-nowrap">
                          {haceCuanto(f.creadoEn as string, ahora)}
                        </time>
                        {conCanal ? (
                          <span className="block max-w-32 truncate text-xs text-slate-500">{f.canalId ? <ValorCampo campo={canal!} fila={f} app={app} moneda={moneda} /> : "Sin identificar"}</span>
                        ) : null}
                      </>
                    ) : c.nombre === "canalId" && !f.canalId ? (
                      <span className="whitespace-nowrap text-slate-500">Sin identificar</span>
                    ) : c.nombre === "propietarioId" && !f.propietarioId ? (
                      <span className="text-xs whitespace-nowrap text-slate-500">Sin asesor</span>
                    ) : c.nombre === "propietarioId" ? (
                      <span title={String(f.__nombres?.propietarioId ?? "")} className="inline-flex size-7 items-center justify-center rounded-full bg-slate-100 text-[10px] font-semibold text-slate-600">
                        <span aria-hidden>{iniciales(String(f.__nombres?.propietarioId ?? ""))}</span>
                        <span className="sr-only">{String(f.__nombres?.propietarioId ?? "")}</span>
                      </span>
                    ) : (
                      <span className="block truncate">
                        <ValorCampo campo={c} fila={f} app={app} moneda={moneda} />
                      </span>
                    )}
                  </td>
                  </Fragment>
                ))}
                <td className={clsx("sticky right-0 px-3 py-2.5 shadow-[-12px_0_12px_-14px_rgb(0_0_0/0.35)]", fondo)}>
                  <span className="flex items-center justify-end gap-1.5">
                    {siguiente(f, nombre)}
                    {/* Con ancho fijo: «Calificar» queda alineado aunque el lead no tenga teléfono. */}
                    <span className="flex w-[4.4rem] shrink-0 justify-end gap-1.5">
                      <AccionesContacto telefono={f.telefono} nombre={nombre} soloIconos />
                    </span>
                    {botonMenu(f, nombre)}
                  </span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
    </>
  );
}
