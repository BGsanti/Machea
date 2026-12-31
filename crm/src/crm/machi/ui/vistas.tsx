"use client";

import clsx from "clsx";
import dynamic from "next/dynamic";
import { useState } from "react";
import { enlaceWhatsApp } from "@/crm/formato";
import { Boton } from "@/ui/boton";
import { Icono } from "@/ui/icono";
import { pantallaDe } from "../pantallas";
import type { Vista } from "../tipos";
import { useMachi } from "./contexto";

type De<T extends Vista["tipo"]> = Extract<Vista, { tipo: T }>;
// Las gráficas pesan: solo se bajan cuando hay un reporte que mostrar.
const Grafico = dynamic(() => import("@/crm/ui/graficos").then((m) => m.Grafico), { ssr: false, loading: () => <div className="h-56 animate-pulse rounded-lg bg-slate-100" /> });

export function Reporte({ vista }: { vista: De<"reporte"> }) {
  return (
    <div className="space-y-4">
      <div>
        <h4 className="text-lg font-semibold text-slate-800">{vista.titulo}</h4>
        <p className="text-sm text-slate-500">{vista.periodo}</p>
      </div>
      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {vista.cifras.map((c) => (
          <div key={c.etiqueta} className="rounded-xl border border-slate-200 bg-white p-3">
            <dt className="text-xs text-slate-500">{c.etiqueta}</dt>
            <dd className="mt-1 text-xl font-semibold text-slate-800 tabular-nums">{c.valor}</dd>
            {c.antes ? (
              <dd className={clsx("mt-0.5 text-xs", c.sube === true ? "text-emerald-700" : c.sube === false ? "text-rose-700" : "text-slate-500")}>
                {c.antes}
              </dd>
            ) : null}
          </div>
        ))}
      </dl>
      {vista.graficas.map((g) => (
        <section key={g.titulo} className="rounded-2xl border border-slate-200 bg-white p-4">
          <h5 className="mb-2 text-sm font-semibold text-slate-800">{g.titulo}</h5>
          <Grafico datos={g.datos} tipo={g.tipo} esMoneda={g.esMoneda} alto={200} />
        </section>
      ))}
      {vista.tabla ? (
        <div className="desplazable overflow-x-auto rounded-2xl border border-slate-200 bg-white">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-left text-xs text-slate-500">
                {vista.tabla.columnas.map((c, i) => (
                  <th key={c} scope="col" className={clsx("px-3 py-2 font-medium", i && "text-right")}>
                    {c}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {vista.tabla.filas.map((f, n) => (
                <tr key={n} className="border-b border-slate-100 last:border-0">
                  {f.map((x, i) => (
                    <td key={i} className={clsx("px-3 py-2 text-slate-800", i && "text-right tabular-nums")}>
                      {x}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </div>
  );
}
export const reporteEnTexto = (v: De<"reporte">) =>
  [v.titulo, v.periodo, "", ...v.cifras.map((c) => `${c.etiqueta}: ${c.valor}${c.antes ? ` (${c.antes})` : ""}`), ...(v.tabla ? ["", v.tabla.columnas.join(" | "), ...v.tabla.filas.map((f) => f.join(" | "))] : [])].join("\n");

export function Flujo({ vista }: { vista: De<"flujo"> }) {
  const partes = [
    { icono: "Zap", titulo: "Cuándo", textos: [vista.cuando] },
    ...(vista.condiciones.length ? [{ icono: "Filter", titulo: "Solo si", textos: vista.condiciones }] : []),
    { icono: "Workflow", titulo: "El CRM hace", textos: vista.acciones },
  ];
  return (
    <div>
      <h4 className="text-lg font-semibold break-words text-slate-800">{vista.nombre}</h4>
      <ol className="mt-4">
        {partes.map((p, i) => (
          <li key={p.titulo}>
            {i ? <span aria-hidden className="ml-8 block h-6 w-px bg-slate-300" /> : null}
            <div className="flex gap-3 rounded-2xl border border-slate-200 bg-white p-4">
              <Icono nombre={p.icono} className="mt-0.5 size-5 shrink-0 text-marca-600" />
              <div className="min-w-0 text-sm">
                <p className="font-semibold text-slate-800">{p.titulo}</p>
                {p.textos.map((t) => (
                  <p key={t} className="mt-1 break-words text-slate-600">
                    {t}
                  </p>
                ))}
              </div>
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}

export function MensajeListo({ vista }: { vista: De<"mensaje"> }) {
  const [texto, setTexto] = useState(vista.texto);
  const porWhatsApp = vista.canal === "whatsapp";
  const href = porWhatsApp ? enlaceWhatsApp(vista.destino, texto) : `mailto:${encodeURIComponent(vista.destino)}?subject=${encodeURIComponent(vista.asunto ?? "")}&body=${encodeURIComponent(texto)}`;
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5">
      <p className="text-sm text-slate-500">
        Para <strong className="font-semibold text-slate-800">{vista.para}</strong> · {vista.destino}
      </p>
      {vista.asunto ? <p className="mt-2 text-sm font-medium text-slate-800">{vista.asunto}</p> : null}
      <textarea value={texto} onChange={(e) => setTexto(e.target.value)} rows={8} aria-label="El mensaje" className="mt-3 w-full rounded-xl border border-slate-200 bg-white p-3 text-base leading-relaxed text-slate-800 sm:text-sm" />
      <a href={href ?? undefined} target="_blank" rel="noopener noreferrer" className="mt-3 inline-flex h-10 items-center gap-2 rounded-[10px] bg-marca-600 px-4 text-sm font-semibold text-white hover:bg-marca-700">
        <Icono nombre={porWhatsApp ? "MessageSquare" : "Mail"} className="size-4" /> {porWhatsApp ? "Abrir en WhatsApp" : "Abrir en mi correo"}
      </a>
      <p className="mt-2 text-xs text-slate-500">Se abre con el mensaje escrito. Lo mandas tú.</p>
    </div>
  );
}

export function Pasos({ vista }: { vista: De<"pasos"> }) {
  const { enviar, verVista, conIa } = useMachi();
  const van = vista.pasos.filter((p) => p.hecho).length;
  const primero = vista.pasos.findIndex((p) => !p.hecho && (p.atajo || p.pantalla || p.pide));
  return (
    <div>
      <h4 className="text-lg font-semibold text-slate-800">{vista.titulo}</h4>
      <p className="text-sm text-slate-500">
        {van} de {vista.pasos.length} listos
      </p>
      <div aria-hidden className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-200">
        <div className="h-full rounded-full bg-marca-600" style={{ width: `${(van / Math.max(1, vista.pasos.length)) * 100}%` }} />
      </div>
      <ol className="mt-4 space-y-2">
        {vista.pasos.map((p, i) => (
          <li key={p.titulo} className={clsx("flex gap-3 rounded-2xl border bg-white p-4", i === primero ? "border-marca-500" : "border-slate-200")}>
            <span className={clsx("mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold", p.hecho ? "bg-emerald-100 text-emerald-700" : "bg-slate-100 text-slate-600")}>{p.hecho ? <Icono nombre="Check" className="size-3.5" /> : i + 1}</span>
            <div className="min-w-0 flex-1 text-sm">
              <p className={clsx("font-semibold", p.hecho ? "text-slate-500" : "text-slate-800")}>
                {p.titulo}
                {p.hecho ? <span className="sr-only"> (listo)</span> : null}
              </p>
              {p.hecho ? null : <p className="mt-0.5 text-slate-600">{p.texto}</p>}
              {!p.hecho && (p.atajo || p.pantalla || (p.pide && conIa)) ? (
                <Boton
                  tamano="sm"
                  variante={i === primero ? "primario" : "secundario"}
                  className="mt-3"
                  onClick={() => {
                    if (p.atajo) void enviar(p.titulo, { atajo: p.atajo });
                    else if (p.pide && conIa) void enviar(p.pide);
                    else if (p.pantalla) verVista({ tipo: "pantalla", pantalla: p.pantalla, ruta: pantallaDe(p.pantalla).ruta, deLosPasos: true });
                  }}
                >
                  Hagámoslo
                </Boton>
              ) : null}
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}
