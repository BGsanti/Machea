"use client";

import clsx from "clsx";
import Link from "next/link";
import { useOptimistic, useState, useTransition } from "react";
import { avisar } from "@/ui/avisos";
import { Icono } from "@/ui/icono";
import { enlaceRegistro } from "../../apps";
import { sugerirDecision, type Decision } from "../../calificacion";
import { formatoCita, formatoFechaHora } from "../../formato";
import { estadosCandidato } from "../../opciones";
import { actualizarCampo } from "../../servidor/acciones";
import type { ResumenCalificacion } from "../../servidor/calificacion-datos";
import { AgendarBoton, OpcionesCalificar } from "./opciones";
import { useCalificar, type LeadBreve } from "./contexto";

/**
 * En qué va el lead y qué sigue, siempre en el mismo lugar de la ficha y de la vista rápida: si falta decidir, las cuatro
 * respuestas; si calificó, una franja verde con su cita (o el botón para ponerla); si no, una gris con el motivo.
 */
export function BloqueCalificar({
  lead,
  estado,
  valoracion,
  resumen,
  enFila = false,
  alCambiar,
}: {
  lead: LeadBreve;
  estado: string;
  valoracion: string | null;
  resumen: ResumenCalificacion | null;
  enFila?: boolean;
  alCambiar?: () => void;
}) {
  const { puede, calificar } = useCalificar();
  const [cambiando, setCambiando] = useState(false);
  const [ocupado, setOcupado] = useState(false);

  const decidir = async (d: Decision, extra?: Parameters<typeof calificar>[2]) => {
    setOcupado(true);
    const r = await calificar(lead, d, extra);
    setOcupado(false);
    if (!r.ok) return;
    setCambiando(false);
    alCambiar?.();
  };
  const si = estado === "calificado";
  const no = estado === "no_calificado";
  const d = resumen?.decision && resumen.decision.si === si ? resumen.decision : null;

  if ((si || no) && !cambiando) {
    const quien = d ? [d.quien ? `por ${d.quien}` : null, formatoFechaHora(d.fecha)].filter(Boolean).join(" · ") : null;
    return (
      <section
        aria-label="Calificación"
        className={clsx("flex flex-wrap items-center gap-x-4 gap-y-3 px-5 py-4", si ? "bg-si-suave text-si-texto" : "bg-slate-100 text-slate-700", enFila ? "" : "rounded-xl")}
      >
        <span className={clsx("inline-flex size-10 shrink-0 items-center justify-center rounded-full", si ? "animate-sello bg-si text-si-sobre" : "bg-slate-200 text-slate-600")}>
          <Icono nombre={si ? "BadgeCheck" : "Ban"} className="size-5" />
        </span>
        <div className="min-w-0 flex-1 basis-44">
          <p className="text-base font-semibold">
            {si ? "Calificado" : "No calificado"}
            {no && d?.motivo ? <span className="font-medium">: {d.motivo}</span> : null}
          </p>
          <p className="text-xs opacity-85">
            {si && resumen?.cita ? (
              <Link href={enlaceRegistro("eventos", resumen.cita.id)} className="font-semibold underline-offset-2 hover:underline">
                Cita: {formatoCita(resumen.cita.inicio)}
                {resumen.cita.lugar ? `, ${resumen.cita.lugar}` : ""}
              </Link>
            ) : si ? (
              "Siguiente paso: ponle cita."
            ) : (
              "No aparece en la lista por calificar."
            )}
            </p>
          {quien ? <p className="text-xs opacity-85 first-letter:uppercase">{quien}</p> : null}
          {d?.nota ? <p className="mt-1 text-xs">«{d.nota}»</p> : null}
        </div>
        {puede ? (
          <div className="flex items-center gap-1.5">
            {si && !resumen?.cita ? <AgendarBoton lead={lead} clase="h-9 px-3.5 text-sm" alCerrar={alCambiar} /> : null}
            <button type="button" onClick={() => setCambiando(true)} className="h-9 rounded-[10px] px-3 text-xs font-medium hover:bg-slate-500/10">
              {si ? "Cambiar" : "Volver a calificar"}
            </button>
          </div>
        ) : null}
      </section>
    );
  }
  if (!puede) return null;
  return (
    <section aria-label="Calificación" className={enFila ? "px-5 py-4" : "rounded-xl border border-slate-200 p-3"}>
      <div className="mb-2.5 flex items-center justify-between gap-3">
        <h2 className="truncate text-sm font-semibold text-slate-800">¿{lead.nombre} califica?</h2>
        {cambiando ? (
          <button type="button" onClick={() => setCambiando(false)} className="text-xs font-medium text-slate-500 hover:text-slate-800 hover:underline">
            Cancelar
          </button>
        ) : null}
      </div>
      <OpcionesCalificar
        enFila={enFila}
        ocupado={ocupado}
        alDecidir={decidir}
        sugerencia={cambiando ? null : sugerirDecision({ valoracion, cita: Boolean(resumen?.cita), intentosSinRespuesta: resumen?.intentos })}
      />
    </section>
  );
}

const PASOS = ["nuevo", "contactado", "en_seguimiento"];

/** El camino de un lead en cuatro pasos. Los tres primeros se pueden marcar a mano; el último es la decisión. */
export function PasosLead({ id, estado: guardado }: { id: string; estado: string }) {
  const { puede } = useCalificar();
  const [estado, setEstado] = useOptimistic(guardado);
  const [, iniciar] = useTransition();
  const decidido = estado === "calificado" || estado === "no_calificado";
  const actual = decidido ? 3 : PASOS.indexOf(estado);

  const marcar = (valor: string, deshacerA?: string) =>
    iniciar(async () => {
      setEstado(valor);
      const r = await actualizarCampo("candidatos", id, "estado", valor);
      if (!r.ok) return avisar(r.mensaje ?? "No se pudo cambiar.", "error");
      avisar(`Ahora está en «${estadosCandidato.find((o) => o.valor === valor)?.etiqueta}»`, "exito", deshacerA ? { accion: { texto: "Deshacer", alClic: () => marcar(deshacerA) }, duracion: 6000 } : undefined);
    });

  return (
    <ol aria-label="Avance del lead" className="sin-barra flex items-center gap-1 overflow-x-auto text-xs">
      {[...PASOS, "decision"].map((p, i) => {
        const hecho = i < actual || (decidido && i === 3);
        const aqui = i === actual && !decidido;
        const texto = i === 3 ? (decidido ? estadosCandidato.find((o) => o.valor === estado)!.etiqueta : "Decisión") : estadosCandidato.find((o) => o.valor === p)!.etiqueta;
        const contenido = (
          <>
            <span className={clsx("inline-flex size-5 shrink-0 items-center justify-center rounded-full text-[10px] font-semibold", hecho ? (estado === "no_calificado" ? "bg-slate-300 text-slate-700" : "bg-si text-si-sobre") : aqui ? "bg-slate-800 text-white" : "border border-slate-300 text-slate-500")}>
              {hecho ? <Icono nombre={i === 3 && estado === "no_calificado" ? "X" : "Check"} className="size-3" /> : i + 1}
            </span>
            {texto}
          </>
        );
        const clase = clsx("inline-flex items-center gap-1.5 rounded-full px-2 py-1 whitespace-nowrap", aqui ? "font-semibold text-slate-900" : "text-slate-600");
        return (
          <li key={p} aria-current={aqui ? "step" : undefined} className="flex shrink-0 items-center gap-1">
            {i > 0 ? <span aria-hidden className={clsx("h-px w-5", i <= actual ? "bg-slate-400" : "bg-slate-200")} /> : null}
            {i < 3 && puede && !decidido && !aqui ? (
              <button type="button" onClick={() => marcar(p, estado)} title={`Pasar a «${texto}»`} className={clsx(clase, "hover:bg-slate-100 hover:text-slate-900")}>
                {contenido}
              </button>
            ) : (
              <span className={clase}>{contenido}</span>
            )}
          </li>
        );
      })}
    </ol>
  );
}
