"use client";

import clsx from "clsx";
import Link from "next/link";
import { useCallback, useEffect, useState, useTransition } from "react";
import { avisar } from "@/ui/avisos";
import { Boton } from "@/ui/boton";
import { Icono } from "@/ui/icono";
import { IconoMarca } from "@/ui/marca-app";
import { enlaceLlamada, enlaceWhatsApp, nombreVisible, type FilaConNombres } from "../../formato";
import type { Campo, DefObjeto } from "../../tipos";
import { actualizarCampo } from "../../servidor/acciones";
import { actividadDeLead, type ActividadDeLead } from "../../servidor/especiales";
import { FormularioRegistro } from "../formulario-registro";
import { PanelActividad } from "../ficha/actividad";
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
  const [pestana, setPestana] = useState<"info" | "actividad" | "notas">("info");
  const [agendando, setAgendando] = useState(false);
  const [datos, setDatos] = useState<ActividadDeLead | null>(null);
  const [notas, setNotas] = useState("");
  const [guardando, guardar] = useTransition();

  // La actividad y la nota se piden al abrir el panel y otra vez al cerrar un formulario, para que lo recién creado aparezca.
  const cargar = useCallback(() => {
    actividadDeLead(fila.id).then((r) => {
      setDatos(r);
      setNotas(r.notas);
    });
  }, [fila.id]);
  useEffect(() => {
    cargar();
  }, [cargar]);

  useEffect(() => {
    const alTeclear = (e: KeyboardEvent) => {
      // Con un formulario abierto, Esc es del formulario.
      if (e.key === "Escape" && !agendando) alCerrar();
    };
    window.addEventListener("keydown", alTeclear);
    return () => window.removeEventListener("keydown", alTeclear);
  }, [alCerrar, agendando]);

  const nombre = nombreVisible(def, fila);
  const llamar = enlaceLlamada(fila.telefono);
  const whatsapp = enlaceWhatsApp(fila.telefono, `Hola ${nombre.split(" ")[0]}, te escribo de parte del equipo de ventas.`);
  const ficha = `/${app}/o/${def.api}/${fila.id}`;
  // El lead queda como «quién» de la actividad que se cree desde aquí (misma forma que en la ficha).
  const prefijo: Partial<FilaConNombres> = { quienObjeto: "candidatos", quienId: fila.id, __nombres: { quien: nombre } };
  const inicioCita = new Date(Math.ceil(Date.now() / 1800000) * 1800000);
  const notasCambiaron = datos !== null && notas !== datos.notas;
  // Se muestran las columnas de la lista menos el nombre, que ya es el título.
  const datosLista = columnas.filter((c) => !def.camposNombre.includes(c.nombre));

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
          <Accion href={whatsapp} icono="WhatsApp" etiqueta="WhatsApp" externo />
          <Accion onClick={() => setAgendando(true)} icono="CalendarPlus" etiqueta="Agendar" />
          <Accion href={ficha} icono="ExternalLink" etiqueta="Ficha" />
        </div>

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
      {agendando ? (
        <FormularioRegistro
          objeto="eventos"
          app={app}
          abierto
          irAlRegistro={false}
          valoresIniciales={{ ...prefijo, asunto: `Cita con ${nombre}`, inicio: inicioCita, fin: new Date(inicioCita.getTime() + 3600000) }}
          alCerrar={() => {
            setAgendando(false);
            cargar();
          }}
        />
      ) : null}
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
