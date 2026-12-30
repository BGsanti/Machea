"use client";

import clsx from "clsx";
import Link from "next/link";
import { useRef, useState } from "react";
import { avisar } from "@/ui/avisos";
import { Flotante } from "@/ui/flotante";
import { Icono } from "@/ui/icono";
import { enlaceRegistro } from "../apps";
import { fechaLocal, hoyMas } from "../fechas";
import { diaEnPalabras, pasoEnPalabras, PLAZOS_PASO, type PasoLead, type Tono } from "../seguimiento";
import { completarTarea } from "../servidor/especiales";
import { programarSeguimiento } from "../servidor/seguimiento";
import { useCalificar, type LeadBreve } from "./calificar/contexto";
import { Ficha } from "./crear/piezas";

const TONO: Record<Tono, { icono: string; color: string; texto: string }> = {
  atrasado: { icono: "AlarmClock", color: "text-rose-600", texto: "text-rose-700" },
  hoy: { icono: "Clock", color: "text-amber-600", texto: "text-slate-800" },
  cita: { icono: "CalendarCheck", color: "text-si", texto: "text-slate-800" },
  despues: { icono: "Clock", color: "text-slate-400", texto: "text-slate-700" },
  nada: { icono: "CalendarPlus", color: "text-slate-400", texto: "text-slate-500" },
};

/**
 * Lo que sigue con un lead, siempre con la misma cara: en la tabla, en el tablero, en la vista rápida y en la ficha. Al tocarlo
 * se marca como hecho, se mueve de día o se agenda, sin abrir ningún formulario.
 */
export function ProximoPaso({ lead, paso, estado, ahora, alCambiar, clase }: { lead: LeadBreve; paso: PasoLead | null | undefined; estado: string; ahora?: string; alCambiar?: () => void; clase?: string }) {
  const { puede, agendar, nuevaCita, nuevaTarea } = useCalificar();
  const boton = useRef<HTMLButtonElement>(null);
  const [abierto, setAbierto] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const p = pasoEnPalabras(paso ?? undefined, estado, ahora ? new Date(ahora) : new Date());
  if (!p) return <span className="text-xs text-slate-400 max-lg:hidden">—</span>;
  const t = TONO[p.tono];
  const texto = (
    <>
      <Icono nombre={p.que === "Cita" ? "CalendarCheck" : t.icono} className={clsx("mt-px size-4 shrink-0", t.color)} />
      <span className="min-w-0 text-left leading-tight">
        <span className={clsx("block truncate text-[13px] font-medium", t.texto)}>{p.cuando || p.que}</span>
        {p.cuando ? <span className="block truncate text-xs text-slate-500">{p.que}</span> : null}
      </span>
    </>
  );
  if (!puede) return <span className={clsx("flex min-w-0 items-start gap-2", clase)}>{texto}</span>;

  const guardar = async (accion: () => Promise<{ ok: boolean; mensaje?: string }>, aviso: string, deshacer?: () => void) => {
    setOcupado(true);
    const r = await accion().catch(() => ({ ok: false, mensaje: "No hay conexión. Inténtalo de nuevo." }));
    setOcupado(false);
    if (!r.ok) return avisar(r.mensaje ?? "No se pudo guardar.", "error");
    setAbierto(false);
    avisar(aviso, "exito", deshacer ? { accion: { texto: "Deshacer", alClic: deshacer }, duracion: 6000 } : undefined);
    alCambiar?.();
  };
  const cita = paso?.cita;
  const tarea = paso?.tarea;
  const OPCION = "flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-60";
  return (
    <>
      <button
        ref={boton}
        type="button"
        onClick={() => setAbierto(!abierto)}
        aria-haspopup="dialog"
        aria-expanded={abierto}
        aria-label={`Lo que sigue con ${lead.nombre}: ${p.que}${p.cuando ? `, ${p.cuando}` : ""}`}
        className={clsx("flex max-w-full min-w-0 items-start gap-2 rounded-lg px-2 py-1 transition-colors hover:bg-slate-200/70", clase)}
      >
        {texto}
      </button>
      {abierto ? (
        <Flotante boton={boton} alinear="izquierda" alCerrar={() => setAbierto(false)} ancho={300} etiqueta={`Lo que sigue con ${lead.nombre}`} className="p-2">
          <p className="truncate px-2.5 pt-1.5 pb-1 text-sm font-semibold text-slate-800">{lead.nombre}</p>
          {tarea ? (
            <button
              type="button"
              disabled={ocupado}
              onClick={() => void guardar(() => completarTarea(tarea.id, true), `Hecho: ${tarea.asunto}`, () => void completarTarea(tarea.id, false).then(() => alCambiar?.()))}
              className={OPCION}
            >
              <Icono nombre="CircleCheck" className="size-4 shrink-0 text-si" />
              <span className="min-w-0 truncate">Marcar «{tarea.asunto}» como hecho</span>
            </button>
          ) : null}
          {cita ? (
            <>
              <button
                type="button"
                onClick={() => {
                  setAbierto(false);
                  nuevaCita({ mover: { id: cita.id, asunto: cita.asunto, minutos: cita.minutos }, inicio: new Date(cita.inicio), alCerrar: alCambiar });
                }}
                className={OPCION}
              >
                <Icono nombre="CalendarClock" className="size-4 shrink-0 text-slate-500" /> Cambiar la hora de la cita
              </button>
              <Link href={enlaceRegistro("eventos", cita.id)} className={OPCION}>
                <Icono nombre="ExternalLink" className="size-4 shrink-0 text-slate-500" /> Abrir la cita
              </Link>
            </>
          ) : (
            <button
              type="button"
              onClick={() => {
                setAbierto(false);
                agendar(lead, alCambiar);
              }}
              className={OPCION}
            >
              <Icono nombre="CalendarPlus" className="size-4 shrink-0 text-slate-500" /> Agendar una cita
            </button>
          )}
          <div className="mt-1 border-t border-slate-100 px-2.5 pt-2.5 pb-2">
            <p className="mb-2 text-xs text-slate-500">{tarea ? "Dejarlo para" : "Volver a llamar"}</p>
            <div className="grid grid-cols-2 gap-1.5">
              {PLAZOS_PASO.map((z) => {
                const fecha = hoyMas(z.dias);
                return (
                  <Ficha
                    key={z.dias}
                    elegida={tarea?.vence === fecha}
                    disabled={ocupado}
                    onClick={() => void guardar(() => programarSeguimiento(lead.id, fecha, tarea ? null : "Volver a llamar"), `${lead.nombre}: ${diaEnPalabras(fecha, fechaLocal()).toLowerCase()}`)}
                    className="h-8 px-2 text-[13px]"
                  >
                    {z.etiqueta}
                  </Ficha>
                );
              })}
            </div>
            <button
              type="button"
              onClick={() => {
                setAbierto(false);
                nuevaTarea(lead, alCambiar);
              }}
              className="mt-2 text-xs font-medium text-slate-500 hover:text-slate-800 hover:underline"
            >
              Otro día u otra tarea
            </button>
          </div>
        </Flotante>
      ) : null}
    </>
  );
}
