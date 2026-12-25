"use client";

import clsx from "clsx";
import Link from "next/link";
import { useState } from "react";
import { BarraValor } from "@/crm/ui/graficos-panel";
import { EstadoVacio } from "@/ui/basicos";
import { dinero } from "../dinero";
import type { Embudo, FilaCampana, FilaCanal } from "../informe";
import type { TipoCanal } from "../tipos";
import { FichaCanal } from "./ficha-canal";

const N = new Intl.NumberFormat("es-CO");
const pct = (a: number, b: number) => (b > 0 ? `${Math.round((a / b) * 100)}%` : "—");
const plata = (gasto: number | null, entre: number, moneda: string) => (gasto === null || !entre ? "—" : dinero(gasto / entre, moneda));

const CABEZA = "px-2 py-2 text-right text-xs font-medium whitespace-nowrap text-slate-500";
const CELDA = "px-2 py-2.5 text-right text-sm tabular-nums whitespace-nowrap text-slate-700";

function Cifras({ f, moneda, max }: { f: Embudo; moneda: string; max: number }) {
  return (
    <>
      <td className={CELDA}>
        <span className="font-semibold text-slate-900">{N.format(f.leads)}</span>
        <BarraValor valor={f.leads} max={max} className="mt-1 ml-auto w-12" />
      </td>
      <td className={CELDA}>
        {N.format(f.calificados)}
        {f.calificados > 0 ? <span className="ml-1.5 text-xs text-slate-500">({pct(f.calificados, f.leads)})</span> : null}
      </td>
      <td className={CELDA}>
        {N.format(f.citas)}
        {f.citas > 0 ? <span className="ml-1.5 text-xs text-slate-500">({pct(f.citas, f.leads)})</span> : null}
      </td>
      <td className={CELDA}>{N.format(f.ventas)}</td>
      <td className={CELDA}>{f.gasto === null ? "—" : dinero(f.gasto, moneda)}</td>
      <td className={CELDA}>{plata(f.gasto, f.leads, moneda)}</td>
      <td className={CELDA}>{plata(f.gasto, f.citas, moneda)}</td>
    </>
  );
}

function Tabla({ primera, children }: { primera: string; children: React.ReactNode }) {
  return (
    <div className="desplazable -mx-4 overflow-x-auto px-4">
      <table className="w-full min-w-[40rem]">
        <thead>
          <tr className="border-b border-slate-200">
            <th className="py-2 pr-3 text-left text-xs font-medium text-slate-500">{primera}</th>
            <th className={CABEZA}>Leads</th>
            <th className={CABEZA}>Calificados</th>
            <th className={CABEZA}>Con cita</th>
            <th className={CABEZA}>Ventas</th>
            <th className={CABEZA}>Inversión</th>
            <th className={CABEZA} title="Inversión entre leads">Por lead</th>
            <th className={CABEZA} title="Inversión entre leads con cita">Por cita</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">{children}</tbody>
      </table>
    </div>
  );
}

export type NombresCanal = Record<string, { nombre: string; tipo: TipoCanal; clave: string | null }>;

const leadsDe = (canalId: string) => `/ventas/o/candidatos?vista=todos&f=${encodeURIComponent(JSON.stringify([{ campo: "canalId", operador: "igual", valor: canalId }]))}`;

export function RendimientoCanales({ filas, nombres, moneda }: { filas: FilaCanal[]; nombres: NombresCanal; moneda: string }) {
  if (!filas.length) return <EstadoVacio icono="Share2" titulo="Todavía no hay leads en este periodo" texto="Cuando llegue el primero, aquí ves por dónde vino y qué tan lejos llegó." />;
  const max = Math.max(1, ...filas.map((f) => f.leads));
  return (
    <Tabla primera="Canal">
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
            <Cifras f={f} moneda={moneda} max={max} />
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

export function RendimientoCampanas({ filas, nombres, moneda }: { filas: FilaCampana[]; nombres: NombresCanal; moneda: string }) {
  const [nivel, setNivel] = useState<FilaCampana["nivel"]>("campana");
  const [todas, setTodas] = useState(false);
  const delNivel = filas.filter((f) => f.nivel === nivel);
  const visibles = todas ? delNivel : delNivel.slice(0, 15);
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
      <div role="group" aria-label="Ver por" className="mb-2 inline-flex rounded-lg border border-slate-200 bg-white p-0.5">
        {NIVELES.map(([id, etiqueta]) => (
          <button
            key={id}
            type="button"
            aria-pressed={nivel === id}
            onClick={() => setNivel(id)}
            className={clsx("rounded-md px-3 py-1 text-xs font-medium transition-colors duration-150", nivel === id ? "bg-riel text-white" : "text-slate-600 hover:bg-slate-100")}
          >
            {etiqueta}
          </button>
        ))}
      </div>
      {delNivel.length === 0 ? (
        <p className="py-6 text-center text-sm text-slate-500">Ningún lead trajo el nombre del {nivel === "conjunto" ? "conjunto" : "anuncio"}. Revisa que los parámetros de URL estén completos.</p>
      ) : (
        <Tabla primera={NIVELES.find(([id]) => id === nivel)![1]}>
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
              <Cifras f={f} moneda={moneda} max={max} />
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
