"use client";

import Link from "next/link";
import { useEffect } from "react";
import { Icono } from "@/ui/icono";
import { enlaceLlamada, enlaceWhatsApp, nombreVisible, type FilaConNombres } from "../../formato";
import type { Campo, DefObjeto } from "../../tipos";
import { ValorCampo } from "../valor-campo";

/**
 * Vista rápida de un lead: se abre al lado de la lista, sin cambiar de página (como la ficha de contacto de Dapta).
 * Arriba, las cuatro cosas que se hacen con un lead: llamar, escribir, agendar y abrir la ficha completa.
 * Usa lo que la lista ya trajo; la actividad y las notas están en la ficha.
 */
export function PanelLead({
  fila,
  def,
  app,
  moneda,
  columnas,
  alCerrar,
}: {
  fila: FilaConNombres;
  def: DefObjeto;
  app: string;
  moneda: string;
  columnas: Campo[];
  alCerrar: () => void;
}) {
  useEffect(() => {
    const alTeclear = (e: KeyboardEvent) => {
      if (e.key === "Escape") alCerrar();
    };
    window.addEventListener("keydown", alTeclear);
    return () => window.removeEventListener("keydown", alTeclear);
  }, [alCerrar]);

  const nombre = nombreVisible(def, fila);
  const llamar = enlaceLlamada(fila.telefono);
  const whatsapp = enlaceWhatsApp(fila.telefono, `Hola ${nombre.split(" ")[0]}, te escribo de parte del equipo de ventas.`);
  const ficha = `/${app}/o/${def.api}/${fila.id}`;
  // Se muestran las columnas de la lista menos el nombre, que ya es el título.
  const datos = columnas.filter((c) => !def.camposNombre.includes(c.nombre));

  return (
    <div className="fixed inset-0 z-40 flex justify-end" role="presentation">
      <button type="button" aria-label="Cerrar" onClick={alCerrar} className="animate-aparecer absolute inset-0 cursor-default bg-black/40" />
      <aside role="dialog" aria-modal="true" aria-label={`Vista rápida de ${nombre}`} className="animate-subir relative flex h-full w-full max-w-md flex-col border-l border-slate-200 bg-white shadow-2xl">
        <header className="flex items-start gap-3 border-b border-slate-200 px-5 py-4">
          <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-marca-50 text-sm font-semibold text-marca-800">
            {nombre.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]!.toUpperCase()).join("") || "?"}
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-lg font-semibold text-slate-800">{nombre}</h2>
            <p className="truncate text-sm text-slate-500">{fila.telefono ? String(fila.telefono) : "Sin teléfono"}</p>
          </div>
          <button type="button" onClick={alCerrar} aria-label="Cerrar" className="inline-flex size-8 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100">
            <Icono nombre="X" className="size-4" />
          </button>
        </header>

        <div className="grid grid-cols-2 gap-2 px-5 py-4 sm:grid-cols-4">
          <Accion href={llamar} icono="PhoneCall" etiqueta="Llamar" />
          <Accion href={whatsapp} icono="MessageCircle" etiqueta="WhatsApp" externo />
          <Accion href={`/${app}/o/eventos?nuevo=1`} icono="CalendarPlus" etiqueta="Agendar" />
          <Accion href={ficha} icono="ExternalLink" etiqueta="Ficha" />
        </div>

        <dl className="desplazable flex-1 divide-y divide-slate-100 overflow-y-auto border-t border-slate-200 px-5">
          {datos.map((c) => (
            <div key={c.nombre} className="flex items-baseline justify-between gap-4 py-2.5 text-sm">
              <dt className="shrink-0 text-slate-500">{c.etiqueta}</dt>
              <dd className="min-w-0 truncate text-right font-medium text-slate-800">
                <ValorCampo campo={c} fila={fila} app={app} moneda={moneda} />
              </dd>
            </div>
          ))}
        </dl>

        <footer className="border-t border-slate-200 px-5 py-3">
          <Link href={ficha} className="flex items-center justify-between text-sm font-medium text-marca-700 hover:underline">
            Ver actividad, llamadas y notas
            <Icono nombre="ChevronRight" className="size-4" />
          </Link>
        </footer>
      </aside>
    </div>
  );
}

function Accion({ href, icono, etiqueta, externo = false }: { href: string | null; icono: string; etiqueta: string; externo?: boolean }) {
  const clases = "flex flex-col items-center gap-1.5 rounded-xl border px-2 py-3 text-xs font-medium transition-[color,background-color,border-color,transform] duration-150 active:translate-y-px";
  if (!href) {
    return (
      <span aria-disabled="true" title="Sin teléfono válido" className={`${clases} cursor-not-allowed border-slate-100 bg-slate-50 text-slate-300`}>
        <Icono nombre={icono} className="size-5" />
        {etiqueta}
      </span>
    );
  }
  const comunes = `${clases} border-slate-200 bg-slate-50 text-slate-700 hover:border-marca-500 hover:bg-marca-50 hover:text-marca-800`;
  return externo ? (
    <a href={href} target="_blank" rel="noopener noreferrer" className={comunes}>
      <Icono nombre={icono} className="size-5" />
      {etiqueta}
    </a>
  ) : href.startsWith("tel:") ? (
    <a href={href} className={comunes}>
      <Icono nombre={icono} className="size-5" />
      {etiqueta}
    </a>
  ) : (
    <Link href={href} className={comunes}>
      <Icono nombre={icono} className="size-5" />
      {etiqueta}
    </Link>
  );
}
