"use client";

import { useState } from "react";
import { Area, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatoNumero } from "../formato";

export interface PuntoTendencia {
  /** AAAA-MM-DD */
  dia: string;
  total: number;
  aTiempo: number;
}

const SERIES = [
  { clave: "total", etiqueta: "Llegaron", color: "var(--serie-1)" },
  { clave: "aTiempo", etiqueta: "Contactados a tiempo", color: "var(--serie-2)" },
] as const;

const fecha = (dia: string, opciones: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("es-CO", { ...opciones, timeZone: "UTC" }).format(new Date(`${dia}T12:00:00Z`));

/** Leads por día y cuántos se contactaron a tiempo. La distancia entre las dos líneas es lo que se está dejando enfriar. */
export function GraficoTendencia({ datos }: { datos: PuntoTendencia[] }) {
  const [tabla, setTabla] = useState(false);
  if (datos.every((d) => d.total === 0))
    return (
      <div className="flex h-60 flex-col items-center justify-center text-center">
        <p className="text-sm font-medium text-slate-700">No llegaron leads en este periodo</p>
        <p className="mt-1 text-xs text-slate-500">Prueba con uno más largo o revisa que tus formularios estén publicados.</p>
      </div>
    );
  const hoy = datos.at(-1)?.dia;
  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
        {SERIES.map((s) => (
          <span key={s.clave} className="inline-flex items-center gap-1.5">
            <span aria-hidden className="h-0.5 w-4 rounded-full" style={{ background: s.color }} />
            {s.etiqueta}
          </span>
        ))}
        <button type="button" aria-pressed={tabla} onClick={() => setTabla(!tabla)} className="ml-auto rounded-md px-2 py-1 font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-800">
          {tabla ? "Ver gráfica" : "Ver tabla"}
        </button>
      </div>
      {tabla ? (
        <div className="desplazable h-60 overflow-auto">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-white text-left text-xs text-slate-500">
              <tr>
                <th className="py-1.5 font-medium">Día</th>
                {SERIES.map((s) => (
                  <th key={s.clave} className="py-1.5 text-right font-medium">
                    {s.etiqueta}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {[...datos].reverse().map((d) => (
                <tr key={d.dia} className="border-t border-slate-100 text-slate-700">
                  <td className="py-1.5">{fecha(d.dia, { weekday: "short", day: "numeric", month: "short" })}</td>
                  <td className="py-1.5 text-right tabular-nums">{formatoNumero(d.total)}</td>
                  <td className="py-1.5 text-right tabular-nums">{formatoNumero(d.aTiempo)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <ResponsiveContainer width="100%" height={240}>
          <ComposedChart data={datos} margin={{ left: 0, right: 8, top: 8 }}>
            <CartesianGrid vertical={false} stroke="var(--rejilla)" />
            <XAxis dataKey="dia" tickFormatter={(d: string) => fecha(d, { day: "numeric", month: "short" })} tick={{ fontSize: 11, fill: "var(--color-slate-500)" }} tickLine={false} axisLine={{ stroke: "var(--rejilla)" }} minTickGap={28} />
            <YAxis allowDecimals={false} width={36} tick={{ fontSize: 11, fill: "var(--color-slate-500)" }} tickLine={false} axisLine={false} />
            <Tooltip
              cursor={{ stroke: "var(--color-slate-400)", strokeWidth: 1 }}
              content={({ active, payload }) => {
                const d = active ? (payload?.[0]?.payload as PuntoTendencia | undefined) : undefined;
                if (!d) return null;
                return (
                  <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs shadow-md">
                    <p className="mb-1 text-slate-500 first-letter:uppercase">{fecha(d.dia, { weekday: "long", day: "numeric", month: "long" })}
                      {d.dia === hoy ? " (hoy, en curso)" : ""}
                    </p>
                    {SERIES.map((s) => (
                      <p key={s.clave} className="flex items-center gap-2 text-slate-600">
                        <span aria-hidden className="h-0.5 w-3 rounded-full" style={{ background: s.color }} />
                        <strong className="tabular-nums text-slate-800">{formatoNumero(d[s.clave])}</strong> {s.etiqueta.toLowerCase()}
                      </p>
                    ))}
                  </div>
                );
              }}
            />
            <Area type="monotone" dataKey="total" stroke="var(--serie-1)" strokeWidth={2} fill="var(--serie-1)" fillOpacity={0.1} animationDuration={600} activeDot={{ r: 4, stroke: "var(--superficie)", strokeWidth: 2 }} />
            <Line type="monotone" dataKey="aTiempo" stroke="var(--serie-2)" strokeWidth={2} dot={false} animationDuration={600} activeDot={{ r: 4, stroke: "var(--superficie)", strokeWidth: 2 }} />
          </ComposedChart>
        </ResponsiveContainer>
      )}
    </div>
  );
}
