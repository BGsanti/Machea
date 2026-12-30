"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Icono } from "@/ui/icono";
import { Caja } from "./caja";
import { CaraMachi } from "./cara";
import { useMachi } from "./contexto";
import { Conversacion } from "./conversacion";
import { sugerencias } from "./sugerencias";

const boton = "rounded-full p-2 text-slate-500 hover:bg-slate-100";

/** Machi al lado de lo que se está haciendo. En su pestaña no sale: allá está a pantalla completa. */
export function PanelMachi() {
  const { panel, cerrarPanel, charla, conIa, gesto, nombre, rol, nueva, enviar, verVista } = useMachi();
  const ruta = usePathname();
  const router = useRouter();
  const [texto, setTexto] = useState("");
  const entrada = useRef<HTMLTextAreaElement>(null);
  const visible = panel && ruta !== "/machi";
  // En el celular no se abre el teclado solo: taparía las sugerencias.
  useEffect(() => {
    if (visible && window.matchMedia("(min-width: 640px)").matches) entrada.current?.focus();
  }, [visible]);
  if (!visible) return null;
  const inicio = charla.mensajes.length === 0;
  return (
    <>
      <button type="button" tabIndex={-1} aria-label="Cerrar a Machi" onClick={cerrarPanel} className="fixed inset-0 z-40 hidden cursor-default bg-black/30 sm:block xl:hidden" />
      <aside
        aria-label="Machi, tu asistente"
        onKeyDown={(e) => e.key === "Escape" && cerrarPanel()}
        className="animate-entra-lado fixed inset-0 z-50 flex flex-col bg-white sm:left-auto sm:w-[400px] sm:border-l sm:border-slate-200 sm:shadow-2xl xl:static xl:z-auto xl:w-[380px] xl:shrink-0 xl:shadow-none"
      >
        <div className="flex h-14 shrink-0 items-center gap-1 border-b border-slate-200 px-3">
          <CaraMachi gesto={inicio ? "quieto" : gesto} tam={40} />
          <div className="ml-1.5 min-w-0 flex-1">
            <p className="text-sm font-semibold text-slate-800">Machi</p>
            <p className="truncate text-xs text-slate-500">{conIa ? "Tu asistente en Machea" : "Ayuda y accesos rápidos"}</p>
          </div>
          {!inicio ? (
            <button type="button" onClick={nueva} className={boton} aria-label="Empezar una charla nueva" title="Charla nueva">
              <Icono nombre="SquarePen" className="size-4" />
            </button>
          ) : null}
          <button type="button" onClick={() => router.push("/machi")} className={boton} aria-label="Abrir a Machi en grande" title="Abrir en grande">
            <Icono nombre="Maximize2" className="size-4" />
          </button>
          <button type="button" onClick={cerrarPanel} className={boton} aria-label="Cerrar a Machi" title="Cerrar">
            <Icono nombre="X" className="size-5" />
          </button>
        </div>
        <div className="desplazable min-h-0 flex-1 overflow-y-auto px-4 py-4">
          {inicio ? (
            <div>
              <CaraMachi gesto={gesto} tam={112} />
              <p className="mt-2 text-lg font-semibold text-slate-800">Hola, {nombre.split(" ")[0]}</p>
              <p className="mt-1 text-sm text-slate-600">
                {conIa ? "Pregúntame o pídeme lo que harías tú en el CRM. Antes de cambiar cualquier cosa, te la muestro para que confirmes." : "Toca un botón o pregúntame cómo se hace algo en el CRM."}
              </p>
              <ul className="mt-4 space-y-1.5">
                {sugerencias(rol, conIa, /^\/ventas\/o\/candidatos\/[0-9a-f-]{36}$/i.test(ruta)).map((s) => (
                  <li key={s.texto}>
                    <button type="button" onClick={() => enviar(s.texto, { atajo: s.atajo })} className="flex w-full items-center gap-2.5 rounded-xl border border-slate-200 px-3 py-2.5 text-left text-sm text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-50">
                      <Icono nombre={s.icono} className="size-4 shrink-0 text-marca-600" />
                      {s.texto}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            // La vista previa no cabe aquí: se abre en su pestaña, con la misma charla.
            <Conversacion
              alVer={(v) => {
                verVista(v);
                router.push("/machi");
              }}
            />
          )}
        </div>
        <div className="shrink-0 border-t border-slate-200 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <Caja texto={texto} setTexto={setTexto} entrada={entrada} />
          {conIa ? <p className="mt-2 text-[11px] text-slate-500">Machi puede equivocarse: revisa lo importante. Los teléfonos y correos no se envían a la IA.</p> : null}
        </div>
      </aside>
    </>
  );
}
