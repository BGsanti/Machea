"use client";

import clsx from "clsx";
import { useEffect, useState } from "react";
import { FormularioPublico } from "@/crm/formularios/ui/formulario-publico";
import { Boton } from "@/ui/boton";
import { Icono } from "@/ui/icono";
import { diaEnPalabras, horaEnPalabras } from "../palabras";
import { pantallaDe } from "../pantallas";
import type { Vista } from "../tipos";
import { copiar } from "./conversacion";
import { Llamadas } from "./llamadas";
import { Ventana } from "./ventana";
import { Flujo, MensajeListo, Pasos, Reporte, reporteEnTexto } from "./vistas";

const TITULO: Record<Exclude<Vista["tipo"], "pantalla" | "llamadas">, string> = { formulario: "Así se ve el formulario", dia: "Así queda el día", documento: "Encargo para Machea", reporte: "Reporte", flujo: "Así funciona", mensaje: "Mensaje listo", pasos: "Paso a paso" };
const tituloDe = (v: Vista) => (v.tipo === "pantalla" ? pantallaDe(v.pantalla).titulo : v.tipo === "llamadas" ? v.titulo : TITULO[v.tipo]);

/** Lo que Machi está preparando, al lado de la charla. En el celular, encima. */
export function VistaPrevia({ vista, alCerrar }: { vista: Vista; alCerrar: () => void }) {
  const [completa, setCompleta] = useState(false);
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => e.key === "Escape" && alCerrar();
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, [alCerrar]);
  return (
    <section aria-label={tituloDe(vista)} className={clsx("animate-entra-lado flex min-h-0 flex-col bg-white max-lg:fixed max-lg:inset-0 max-lg:z-50 lg:border-l lg:border-slate-200", completa ? "lg:flex-1" : "lg:w-[52%] lg:shrink-0")} data-completa={completa || undefined}>
      <div className="flex h-12 shrink-0 items-center gap-1 border-b border-slate-200 px-4">
        <h3 className="min-w-0 flex-1 truncate text-sm font-semibold text-slate-800">{tituloDe(vista)}</h3>
        {vista.tipo === "documento" ? (
          <Boton tamano="sm" icono="Copy" onClick={() => copiar([vista.titulo, ...vista.secciones.map((s) => `${s.titulo.toUpperCase()}\n${s.texto}`)].join("\n\n"))}>
            Copiar todo
          </Boton>
        ) : null}
        {vista.tipo === "reporte" ? (
          <Boton tamano="sm" icono="Copy" onClick={() => copiar(reporteEnTexto(vista))}>
            Copiar
          </Boton>
        ) : null}
        <button type="button" onClick={() => setCompleta(!completa)} aria-label={completa ? "Ver al lado de la charla" : "Ver a pantalla completa"} title={completa ? "Achicar" : "Agrandar"} className="rounded-full p-2 text-slate-500 hover:bg-slate-100 max-lg:hidden">
          <Icono nombre={completa ? "Minimize2" : "Maximize2"} className="size-4" />
        </button>
        <button type="button" onClick={alCerrar} aria-label="Cerrar la vista previa" title="Cerrar" className="rounded-full p-2 text-slate-500 hover:bg-slate-100">
          <Icono nombre="X" className="size-5" />
        </button>
      </div>
      {vista.tipo === "pantalla" ? (
        <Ventana key={JSON.stringify(vista)} vista={vista} alCerrar={alCerrar} />
      ) : (
      <div className="desplazable min-h-0 flex-1 overflow-y-auto bg-slate-50 p-4 sm:p-6">
        <div className="mx-auto max-w-xl">
          {vista.tipo === "formulario" ? (
            <div className="rounded-2xl bg-white p-6 shadow-sm">
              <FormularioPublico key={JSON.stringify(vista.config)} config={vista.config} catalogo={vista.catalogo} slug="vista-previa" token="vista-previa" nombreEmpresa={vista.nombre} vistaPrevia />
            </div>
          ) : vista.tipo === "dia" ? (
            <Dia vista={vista} />
          ) : vista.tipo === "llamadas" ? (
            <Llamadas vista={vista} />
          ) : vista.tipo === "reporte" ? (
            <Reporte vista={vista} />
          ) : vista.tipo === "flujo" ? (
            <Flujo vista={vista} />
          ) : vista.tipo === "mensaje" ? (
            <MensajeListo key={vista.texto} vista={vista} />
          ) : vista.tipo === "pasos" ? (
            <Pasos vista={vista} />
          ) : (
            <article className="rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-700">
              <h4 className="text-lg font-semibold text-slate-800">{vista.titulo}</h4>
              {vista.nota ? <p className="mt-2 rounded-xl bg-marca-50 p-3 text-xs text-marca-700">{vista.nota}</p> : null}
              {vista.secciones.map((s) => (
                <section key={s.titulo} className="mt-5">
                  <h5 className="font-semibold text-slate-800">{s.titulo}</h5>
                  <p className="mt-1 leading-relaxed break-words whitespace-pre-wrap">{s.texto}</p>
                </section>
              ))}
            </article>
          )}
        </div>
      </div>
      )}
    </section>
  );
}

function Dia({ vista }: { vista: Extract<Vista, { tipo: "dia" }> }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5">
      <h4 className="font-semibold text-slate-800 first-letter:uppercase">{diaEnPalabras(vista.fecha)}</h4>
      {vista.citas.length ? (
        <ol className="mt-4 space-y-2">
          {vista.citas.map((c, i) => (
            <li key={i} className={clsx("flex gap-3 rounded-xl border p-3 text-sm", c.nueva ? "border-marca-500 bg-marca-50" : "border-slate-200")}>
              <span className="w-32 shrink-0 text-xs leading-5 text-slate-500 tabular-nums">
                {horaEnPalabras(c.inicio)} a {horaEnPalabras(c.fin)}
              </span>
              <span className="min-w-0 flex-1 break-words text-slate-800">{c.asunto}</span>
              {c.nueva ? <span className="shrink-0 text-xs font-medium text-marca-700">Por confirmar</span> : null}
            </li>
          ))}
        </ol>
      ) : (
        <p className="mt-3 text-sm text-slate-500">No hay citas ese día.</p>
      )}
    </div>
  );
}
