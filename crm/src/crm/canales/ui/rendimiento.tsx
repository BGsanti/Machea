"use client";

import clsx from "clsx";
import Link from "next/link";
import { useState } from "react";
import { BarraValor } from "@/crm/ui/graficos-panel";
import { EstadoVacio } from "@/ui/basicos";
import { dinero } from "../dinero";
import { indicadores, veces } from "../indicadores";
import type { Embudo, FilaCampana, FilaCanal, FilaProyecto } from "../informe";
import type { TipoCanal } from "../tipos";
import { FichaCanal } from "./ficha-canal";

const N = new Intl.NumberFormat("es-CO");
const D = new Intl.NumberFormat("es-CO", { maximumFractionDigits: 1 });
const pct = (a: number, b: number) => (b > 0 ? `${Math.round((a / b) * 100)}%` : "—");
const plata = (valor: number | null, moneda: string) => (valor === null ? "—" : dinero(valor, moneda));
const numero = (valor: number | null) => (valor === null ? "—" : N.format(valor));

const CABEZA = "px-2 py-2 text-right text-xs font-medium whitespace-nowrap text-slate-500";
const CELDA = "px-2 py-2.5 text-right text-sm tabular-nums whitespace-nowrap text-slate-700";

type Columnas = readonly (readonly [titulo: string, ayuda?: string])[];
const RESULTADOS: Columnas = [
  ["Leads"],
  ["Contactados", "Ya se les escribió o llamó"],
  ["Calificados"],
  ["Con cita"],
  ["Ventas"],
  ["Inversión"],
  ["Por lead", "Inversión entre leads"],
  ["Por calificado", "Inversión entre leads calificados"],
  ["Por cita", "Inversión entre leads con cita"],
  ["Retorno", "Lo que ganaste con esas ventas por cada peso invertido"],
];
const ANUNCIOS: Columnas = [
  ["Inversión"],
  ["Impresiones", "Veces que se mostró el anuncio"],
  ["Alcance", "Personas distintas. No se suma, así que solo aparece si subes el archivo sin desglose por día"],
  ["Clics", "Clics en el enlace del anuncio"],
  ["CTR", "De cada 100 veces que se mostró, cuántas le dieron clic"],
  ["CPC", "Lo que cuesta cada clic"],
  ["CPM", "Lo que cuesta mostrarlo mil veces"],
];

function Cifras({ f, moneda, max, comision }: { f: Embudo; moneda: string; max: number; comision: number | null }) {
  const i = indicadores(f, comision);
  const conPorcentaje = (parte: number) => (
    <td className={CELDA}>
      {N.format(parte)}
      {parte > 0 ? <span className="ml-1.5 text-xs text-slate-500">({pct(parte, f.leads)})</span> : null}
    </td>
  );
  return (
    <>
      <td className={CELDA}>
        <span className="font-semibold text-slate-900">{N.format(f.leads)}</span>
        <BarraValor valor={f.leads} max={max} className="mt-1 ml-auto w-12" />
      </td>
      {conPorcentaje(f.contactados)}
      {conPorcentaje(f.calificados)}
      {conPorcentaje(f.citas)}
      <td className={CELDA}>{N.format(f.ventas)}</td>
      <td className={CELDA}>{plata(f.gasto, moneda)}</td>
      <td className={CELDA}>{plata(i.porLead, moneda)}</td>
      <td className={CELDA}>{plata(i.porCalificado, moneda)}</td>
      <td className={CELDA}>{plata(i.porCita, moneda)}</td>
      <td className={CELDA}>{veces(i.retorno)}</td>
    </>
  );
}

function CifrasAnuncio({ f, moneda }: { f: FilaCampana; moneda: string }) {
  const i = indicadores(f, null);
  return (
    <>
      <td className={CELDA}>{plata(f.gasto, moneda)}</td>
      <td className={CELDA}>{numero(f.impresiones)}</td>
      <td className={CELDA}>{numero(f.alcance)}</td>
      <td className={CELDA}>{numero(f.clicsAnuncio)}</td>
      <td className={CELDA}>{i.ctr === null ? "—" : `${D.format(i.ctr * 100)}%`}</td>
      <td className={CELDA}>{plata(i.cpc, moneda)}</td>
      <td className={CELDA}>{plata(i.cpm, moneda)}</td>
    </>
  );
}

function Tabla({ primera, columnas, children }: { primera: string; columnas: Columnas; children: React.ReactNode }) {
  return (
    <div className="desplazable -mx-4 overflow-x-auto px-4">
      <table className="w-full min-w-[40rem]">
        <thead>
          <tr className="border-b border-slate-200">
            <th className="py-2 pr-3 text-left text-xs font-medium text-slate-500">{primera}</th>
            {columnas.map(([titulo, ayuda]) => (
              <th key={titulo} className={CABEZA} title={ayuda}>
                {titulo}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">{children}</tbody>
      </table>
    </div>
  );
}

function Selector<T extends string>({ etiqueta, opciones, valor, cambiar }: { etiqueta: string; opciones: readonly (readonly [T, string])[]; valor: T; cambiar: (v: T) => void }) {
  return (
    <div role="group" aria-label={etiqueta} className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5">
      {opciones.map(([id, texto]) => (
        <button
          key={id}
          type="button"
          aria-pressed={valor === id}
          onClick={() => cambiar(id)}
          className={clsx("rounded-md px-3 py-1 text-xs font-medium transition-colors duration-150", valor === id ? "bg-riel text-white" : "text-slate-600 hover:bg-slate-100")}
        >
          {texto}
        </button>
      ))}
    </div>
  );
}

export type NombresCanal = Record<string, { nombre: string; tipo: TipoCanal; clave: string | null }>;

const leadsDe = (canalId: string) => `/ventas/o/candidatos?vista=todos&f=${encodeURIComponent(JSON.stringify([{ campo: "canalId", operador: "igual", valor: canalId }]))}`;

export function RendimientoCanales({ filas, nombres, moneda, comision }: { filas: FilaCanal[]; nombres: NombresCanal; moneda: string; comision: number | null }) {
  if (!filas.length) return <EstadoVacio icono="Share2" titulo="Todavía no hay leads en este periodo" texto="Cuando llegue el primero, aquí ves por dónde vino y qué tan lejos llegó." />;
  const max = Math.max(1, ...filas.map((f) => f.leads));
  return (
    <Tabla primera="Canal" columnas={RESULTADOS}>
      {filas.map((f) => {
        const c = f.canalId ? nombres[f.canalId] : undefined;
        return (
          <tr key={f.canalId ?? "sin"} className="transition-colors hover:bg-slate-50">
            <td className="max-w-56 min-w-40 py-2.5 pr-3">
              <span className="flex items-center gap-2.5">
                <FichaCanal clave={c?.clave} tipo={c?.tipo} />
                <span className="min-w-0">
                  {c && f.canalId ? (
                    <Link href={leadsDe(f.canalId)} className="block truncate text-sm font-medium text-slate-800 hover:text-marca-700 hover:underline">
                      {c.nombre}
                    </Link>
                  ) : (
                    <span className="block text-sm font-medium text-slate-500">Sin identificar</span>
                  )}
                  {f.clics ? <span className="block text-xs text-slate-400">{N.format(f.clics)} clics en su enlace</span> : null}
                </span>
              </span>
            </td>
            <Cifras f={f} moneda={moneda} max={max} comision={comision} />
          </tr>
        );
      })}
    </Tabla>
  );
}

const NIVELES = [
  ["campana", "Campaña"],
  ["conjunto", "Conjunto"],
  ["anuncio", "Anuncio"],
] as const;
const VISTAS = [
  ["resultados", "Resultados"],
  ["anuncio", "El anuncio"],
] as const;

export function RendimientoCampanas({ filas, nombres, moneda, comision }: { filas: FilaCampana[]; nombres: NombresCanal; moneda: string; comision: number | null }) {
  const [nivel, setNivel] = useState<FilaCampana["nivel"]>("campana");
  const [vista, setVista] = useState<(typeof VISTAS)[number][0]>("resultados");
  const [todas, setTodas] = useState(false);
  const delNivel = filas.filter((f) => f.nivel === nivel);
  const visibles = todas ? delNivel : delNivel.slice(0, 15);
  // Impresiones y clics solo existen si se subió el archivo de Ads Manager.
  const hayPauta = filas.some((f) => f.impresiones !== null || f.clicsAnuncio !== null);
  const deAnuncio = hayPauta && vista === "anuncio";
  if (!filas.length)
    return (
      <EstadoVacio
        icono="Megaphone"
        titulo="Aún no llegan leads con campaña"
        texto="Pega los parámetros de URL (abajo, en Meta Ads o Google Ads) en tus anuncios y aquí verás cuál campaña, conjunto y anuncio trae los que sí agendan."
      />
    );
  const max = Math.max(1, ...delNivel.map((f) => f.leads));
  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <Selector etiqueta="Ver por" opciones={NIVELES} valor={nivel} cambiar={setNivel} />
        {hayPauta ? <Selector etiqueta="Qué mirar" opciones={VISTAS} valor={vista} cambiar={setVista} /> : null}
      </div>
      {delNivel.length === 0 ? (
        <p className="py-6 text-center text-sm text-slate-500">Ningún lead trajo el nombre del {nivel === "conjunto" ? "conjunto" : "anuncio"}. Revisa que los parámetros de URL estén completos.</p>
      ) : (
        <Tabla primera={NIVELES.find(([id]) => id === nivel)![1]} columnas={deAnuncio ? ANUNCIOS : RESULTADOS}>
          {visibles.map((f) => (
            <tr key={JSON.stringify([f.canalId, f.campana, f.conjunto, f.anuncio])} className="transition-colors hover:bg-slate-50">
              <td className="max-w-56 min-w-40 py-2.5 pr-3">
                <span className="flex items-center gap-2.5">
                  <FichaCanal clave={f.canalId ? nombres[f.canalId]?.clave : null} tipo={f.canalId ? nombres[f.canalId]?.tipo : undefined} />
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium text-slate-800" title={f.anuncio ?? f.conjunto ?? f.campana}>
                      {nivel === "campana" ? f.campana : nivel === "conjunto" ? f.conjunto : f.anuncio}
                    </span>
                    <span className="block truncate text-xs text-slate-400">
                      {[f.canalId ? nombres[f.canalId]?.nombre : null, nivel !== "campana" ? f.campana : null, nivel === "anuncio" ? f.conjunto : null].filter(Boolean).join(" · ")}
                    </span>
                  </span>
                </span>
              </td>
              {deAnuncio ? <CifrasAnuncio f={f} moneda={moneda} /> : <Cifras f={f} moneda={moneda} max={max} comision={comision} />}
            </tr>
          ))}
        </Tabla>
      )}
      {delNivel.length > visibles.length ? (
        <button type="button" onClick={() => setTodas(true)} className="mt-2 text-sm font-medium text-marca-700 hover:underline">
          Ver las {delNivel.length}
        </button>
      ) : null}
    </div>
  );
}

const COLUMNAS_PROYECTO: Columnas = [["Leads"], ["Contactados"], ["Calificados"], ["Con cita"], ["Ventas"]];
const COLUMNAS_COSTO: Columnas = [
  ["Inversión estimada", "La inversión de cada campaña, repartida según los interesados que trajo"],
  ["Por lead", "Entre los que llegaron por algo pagado"],
  ["Por calificado"],
  ["Por cita"],
];

export function RendimientoProyectos({ filas, moneda }: { filas: FilaProyecto[]; moneda: string }) {
  const hayCosto = filas.some((f) => f.gasto !== null);
  const entre = (gasto: number | null, cuantos: number) => (gasto !== null && cuantos > 0 ? gasto / cuantos : null);
  return (
    <Tabla primera="Proyecto o inmueble" columnas={hayCosto ? [...COLUMNAS_PROYECTO, ...COLUMNAS_COSTO] : COLUMNAS_PROYECTO}>
      {filas.map((f) => (
        <tr key={f.proyecto} className="transition-colors hover:bg-slate-50">
          <td className="max-w-72 min-w-40 truncate py-2.5 pr-3 text-sm font-medium text-slate-800" title={f.proyecto}>
            {f.proyecto}
          </td>
          {[f.leads, f.contactados, f.calificados, f.citas, f.ventas].map((v, i) => (
            <td key={COLUMNAS_PROYECTO[i]![0]} className={CELDA}>
              {N.format(v)}
            </td>
          ))}
          {hayCosto
            ? [f.gasto, entre(f.gasto, f.leadsPagados), entre(f.gasto, f.calificadosPagados), entre(f.gasto, f.citasPagadas)].map((v, i) => (
                <td key={COLUMNAS_COSTO[i]![0]} className={CELDA}>
                  {plata(v === null ? null : Math.round(v), moneda)}
                </td>
              ))
            : null}
        </tr>
      ))}
    </Tabla>
  );
}
