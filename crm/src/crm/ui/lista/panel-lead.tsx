"use client";

import clsx from "clsx";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { avisar } from "@/ui/avisos";
import { Boton } from "@/ui/boton";
import { Icono } from "@/ui/icono";
import { IconoMarca } from "@/ui/marca-app";
import { enlaceLlamada, enlaceWhatsApp, nombreVisible, type FilaConNombres } from "../../formato";
import type { Campo, DefObjeto } from "../../tipos";
import { actualizarCampo } from "../../servidor/acciones";
import { actividadDeLead, type ActividadDeLead } from "../../servidor/especiales";
import { calificacionDeLead } from "../../servidor/calificar";
import type { ResumenCalificacion } from "../../servidor/calificacion-datos";
import { BloqueCalificar } from "../calificar/bloque";
import { useCalificar } from "../calificar/contexto";
import { AvatarLead, InsigniaEstado, InsigniaTemperatura } from "../insignias-lead";
import { PanelActividad } from "../ficha/actividad";
import type { PasoLead } from "../../seguimiento";
import { pasoDeLead } from "../../servidor/seguimiento";
import { ProximoPaso } from "../proximo-paso";
import { ValorCampo } from "../valor-campo";

/**
 * Vista rápida de un lead: se abre al lado de la lista, sin cambiar de página (como la ficha de contacto de Dapta).
 * Arriba, lo que se hace con un lead: llamar, escribir, agendar, abrir la ficha y decidir si califica. Con las flechas se pasa
 * al anterior o al siguiente de la lista sin cerrar.
 */
export function PanelLead({
  fila,
  paso: pasoInicial,
  def,
  app,
  moneda,
  columnas,
  alCerrar,
  alAnterior,
  alSiguiente,
}: {
  fila: FilaConNombres;
  /** Lo que sigue, tal como venía en la lista; al cambiar algo se vuelve a pedir. */
  paso: PasoLead | null;
  def: DefObjeto;
  app: string;
  moneda: string;
  columnas: Campo[];
  alCerrar: () => void;
  alAnterior?: () => void;
  alSiguiente?: () => void;
}) {
  const [pestana, setPestana] = useState<"info" | "actividad" | "notas">("info");
  const { agendar, puede } = useCalificar();
  const [decision, setDecision] = useState<(ResumenCalificacion & { estado: string }) | null>(null);
  const [paso, setPaso] = useState(pasoInicial);
  const caja = useRef<HTMLElement>(null);
  const [datos, setDatos] = useState<ActividadDeLead | null>(null);
  const [notas, setNotas] = useState("");
  const [guardando, guardar] = useTransition();

  // La actividad y la nota se piden al abrir el panel y otra vez al cerrar un formulario, para que lo recién creado aparezca.
  const cargar = useCallback(() => {
    void actividadDeLead(fila.id).then((r) => {
      setDatos(r);
      setNotas(r.notas);
    });
    void calificacionDeLead(fila.id).then(setDecision);
    void pasoDeLead(fila.id).then(setPaso);
  }, [fila.id]);
  // También cuando la lista trae el lead cambiado (por ejemplo, al deshacer desde el aviso).
  useEffect(() => {
    cargar();
  }, [cargar, fila.estado, fila.actualizadoEn]);
  // El foco entra al panel al abrirlo y vuelve a la fila al cerrarlo.
  useEffect(() => {
    const antes = document.activeElement as HTMLElement | null;
    caja.current?.focus();
    return () => antes?.focus?.();
  }, []);

  useEffect(() => {
    const alTeclear = (e: KeyboardEvent) => {
      // Con un formulario abierto, Esc es del formulario.
      if (e.key === "Escape" && document.querySelectorAll("[role=dialog]").length <= 1) alCerrar();
    };
    window.addEventListener("keydown", alTeclear);
    return () => window.removeEventListener("keydown", alTeclear);
  }, [alCerrar]);

  const nombre = nombreVisible(def, fila);
  const llamar = enlaceLlamada(fila.telefono);
  const whatsapp = enlaceWhatsApp(fila.telefono, `Hola ${nombre.split(" ")[0]}, te escribo de parte del equipo de ventas.`);
  const ficha = `/${app}/o/${def.api}/${fila.id}`;
  // El lead queda como «quién» de la actividad que se cree desde aquí (misma forma que en la ficha).
  const prefijo: Partial<FilaConNombres> = { quienObjeto: "candidatos", quienId: fila.id, __nombres: { quien: nombre } };
  const estado = decision?.estado ?? String(fila.estado ?? "");
  const notasCambiaron = datos !== null && notas !== datos.notas;
  // Se muestran las columnas de la lista menos el nombre, que ya es el título.
  const datosLista = columnas.filter((c) => !def.camposNombre.includes(c.nombre) && c.nombre !== "estado" && c.nombre !== "valoracion");

  return (
    <div className="fixed inset-0 z-40 flex justify-end" role="presentation">
      <button type="button" aria-label="Cerrar" onClick={alCerrar} className="animate-aparecer absolute inset-0 cursor-default bg-black/40" />
      <aside ref={caja} tabIndex={-1} role="dialog" aria-modal="true" aria-label={`Vista rápida de ${nombre}`} className="animate-entra-lado relative flex h-full outline-none w-full max-w-md flex-col border-l border-slate-200 bg-white shadow-2xl">
        <header className="flex items-start gap-3 border-b border-slate-200 px-5 py-4">
          <AvatarLead nombre={nombre} estado={estado} tamano="md" />
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-lg font-semibold text-slate-800">{nombre}</h2>
            <p className="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-sm text-slate-500">
              <InsigniaEstado estado={estado} />
              <InsigniaTemperatura valor={fila.valoracion} />
              <span className="tabular-nums">{fila.telefono ? String(fila.telefono) : "Sin teléfono"}</span>
            </p>
          </div>
          {alAnterior || alSiguiente ? (
            <span className="flex">
              <button type="button" onClick={alAnterior} disabled={!alAnterior} aria-label="Lead anterior" title="Lead anterior" className="inline-flex size-8 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100 disabled:opacity-30">
                <Icono nombre="ArrowUp" className="size-4" />
              </button>
              <button type="button" onClick={alSiguiente} disabled={!alSiguiente} aria-label="Lead siguiente" title="Lead siguiente" className="inline-flex size-8 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100 disabled:opacity-30">
                <Icono nombre="ArrowDown" className="size-4" />
              </button>
            </span>
          ) : null}
          <button type="button" onClick={alCerrar} aria-label="Cerrar" className="inline-flex size-8 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100">
            <Icono nombre="X" className="size-4" />
          </button>
        </header>

        <div className="grid grid-cols-2 gap-2 px-5 py-4 sm:grid-cols-4">
          <Accion href={llamar} icono="PhoneCall" etiqueta="Llamar" />
          <Accion href={whatsapp} icono="WhatsApp" etiqueta="WhatsApp" externo />
          {puede ? <Accion onClick={() => agendar({ id: fila.id, nombre }, cargar)} icono="CalendarPlus" etiqueta="Agendar" /> : null}
          <Accion href={ficha} icono="ExternalLink" etiqueta="Ficha" />
        </div>
        {fila.convertido ? null : (
          <div className="space-y-3 px-5 pb-4">
            {fila.noContactar || estado === "no_calificado" ? null : (
              <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 py-1.5 pr-1.5 pl-3">
                <span className="shrink-0 text-xs font-medium text-slate-500">Próximo paso</span>
                <ProximoPaso lead={{ id: fila.id, nombre }} paso={paso} estado={estado} alCambiar={cargar} />
              </div>
            )}
            <BloqueCalificar lead={{ id: fila.id, nombre }} estado={estado} valoracion={fila.valoracion ? String(fila.valoracion) : null} resumen={decision} alCambiar={cargar} />
          </div>
        )}

        <div role="tablist" className="flex gap-1 border-b border-slate-200 px-5">
          {(["info", "actividad", "notas"] as const).map((id) => (
            <button
              key={id}
              role="tab"
              type="button"
              aria-selected={pestana === id}
              onClick={() => setPestana(id)}
              className={clsx(
                "-mb-px border-b-2 px-3 py-2.5 text-sm font-medium transition-colors duration-150",
                pestana === id ? "border-marca-500 text-slate-900" : "border-transparent text-slate-500 hover:text-slate-800",
              )}
            >
              {id === "info" ? "Información" : id === "actividad" ? "Actividad" : "Notas"}
            </button>
          ))}
        </div>

        <div className="desplazable min-h-0 flex-1 overflow-y-auto px-5 py-3">
          {pestana === "info" ? (
            <dl className="divide-y divide-slate-100">
              {datosLista.map((c) => (
                <div key={c.nombre} className="flex items-baseline justify-between gap-4 py-2.5 text-sm">
                  <dt className="shrink-0 text-slate-500">{c.etiqueta}</dt>
                  <dd className="min-w-0 truncate text-right font-medium text-slate-800">
                    <ValorCampo campo={c} fila={fila} app={app} moneda={moneda} />
                  </dd>
                </div>
              ))}
            </dl>
          ) : pestana === "actividad" ? (
            datos === null ? (
              <p className="py-6 text-center text-sm text-slate-500">Cargando…</p>
            ) : !datos.ok ? (
              <p className="py-6 text-center text-sm text-slate-500">No se pudo cargar la actividad.</p>
            ) : (
              <PanelActividad app={app} prefijo={prefijo} pendientes={datos.pendientes} pasadas={datos.pasadas} alCambiar={cargar} />
            )
          ) : (
            <div className="space-y-3">
              <label htmlFor="notas-lead" className="sr-only">
                Notas del lead
              </label>
              <textarea
                id="notas-lead"
                value={notas}
                onChange={(e) => setNotas(e.target.value)}
                rows={10}
                placeholder="Escribe lo que hay que recordar de este lead: qué busca, qué dijo en la llamada, qué quedó pendiente."
                className="w-full resize-y rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 placeholder:text-slate-400 focus:border-marca-500 focus:outline-none"
              />
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs text-slate-500">{notasCambiaron ? "Cambios sin guardar" : "Guardado"}</span>
                <Boton
                  variante="primario"
                  tamano="sm"
                  disabled={!notasCambiaron || guardando}
                  onClick={() =>
                    guardar(async () => {
                      const r = await actualizarCampo("candidatos", fila.id, "descripcion", notas);
                      avisar(r.mensaje ?? "", r.ok ? "exito" : "error");
                      if (r.ok) cargar();
                    })
                  }
                >
                  Guardar notas
                </Boton>
              </div>
            </div>
          )}
        </div>

        <footer className="border-t border-slate-200 px-5 py-3">
          <Link href={ficha} className="flex items-center justify-between text-sm font-medium text-marca-700 hover:underline">
            Abrir la ficha completa
            <Icono nombre="ChevronRight" className="size-4" />
          </Link>
        </footer>
      </aside>
    </div>
  );
}

function Accion({ href, onClick, icono, etiqueta, externo = false }: { href?: string | null; onClick?: () => void; icono: string; etiqueta: string; externo?: boolean }) {
  const clases = "flex flex-col items-center gap-1.5 rounded-xl border px-2 py-3 text-xs font-medium transition-[color,background-color,border-color,transform] duration-150 active:translate-y-px";
  if (onClick) {
    return (
      <button type="button" onClick={onClick} className={`${clases} border-slate-200 bg-slate-50 text-slate-700 hover:border-marca-500 hover:bg-marca-50 hover:text-marca-800`}>
        <Icono nombre={icono} className="size-5" />
        {etiqueta}
      </button>
    );
  }
  if (!href) {
    return (
      <span aria-disabled="true" title="Sin teléfono válido" className={`${clases} cursor-not-allowed border-slate-100 bg-slate-50 text-slate-300`}>
        <Icono nombre={icono === "WhatsApp" ? "MessageCircle" : icono} className="size-5" />
        {etiqueta}
      </span>
    );
  }
  const comunes = `${clases} border-slate-200 bg-slate-50 text-slate-700 hover:border-marca-500 hover:bg-marca-50 hover:text-marca-800`;
  return externo ? (
    <a href={href} target="_blank" rel="noopener noreferrer" className={comunes}>
      {icono === "WhatsApp" ? <IconoMarca marca="whatsapp" className="size-5" /> : <Icono nombre={icono} className="size-5" />}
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
