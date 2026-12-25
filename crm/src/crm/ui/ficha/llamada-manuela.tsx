import { Insignia } from "@/ui/basicos";
import { Icono } from "@/ui/icono";
import { formatoFechaHora } from "../../formato";
import type { DetalleLlamada } from "../../servidor/grabaciones";
import type { LlamadaManuela } from "../../servidor/repositorio";
import { leerComentarios } from "../../comentarios-llamada";
import { InsigniaTemperatura } from "../insignias-lead";
import { ConversacionLlamada } from "./conversacion-llamada";

/** Lo que el agente (Manuela o Camila) hizo con este lead: qué pasó en la llamada, qué recomienda, la cita y la conversación. */
export function TarjetaLlamadaManuela({ llamada, detalle }: { llamada: LlamadaManuela; detalle?: DetalleLlamada | null }) {
  const c = leerComentarios(llamada.comentarios);
  return (
    <section className="animate-subir overflow-hidden rounded-xl border border-slate-200 border-l-4 border-l-marca-500 bg-white shadow-sm" aria-label={`Llamada de ${llamada.agente}`}>
      <header className="flex flex-wrap items-center gap-2 border-b border-slate-100 px-5 py-3">
        <span className="inline-flex size-7 items-center justify-center rounded-full bg-marca-100 text-marca-700">
          <Icono nombre="PhoneCall" className="size-3.5" />
        </span>
        <h2 className="text-sm font-semibold text-slate-800">{llamada.asunto}</h2>
        <span className="text-xs text-slate-500">{formatoFechaHora(llamada.fecha)}</span>
        <span className="ml-auto flex flex-wrap gap-1.5">
          <InsigniaTemperatura valor={c.temperatura} />
          {c.sinContacto ? <Insignia color="bg-slate-100 text-slate-700">No contestó</Insignia> : null}
          {llamada.cita ? <Insignia color="bg-emerald-100 text-emerald-800">Cita agendada</Insignia> : null}
        </span>
      </header>
      <div className="grid gap-4 px-5 py-4 lg:grid-cols-3">
        <div className="space-y-2 text-sm text-slate-700 lg:col-span-2">
          {c.resumen.length ? c.resumen.map((r, i) => <p key={i}>{r}</p>) : <p className="text-slate-500">Sin resumen de la llamada.</p>}
          {c.objecion ? (
            <p className="text-xs text-slate-500">
              <span className="font-medium text-slate-600">Objeción principal:</span> {c.objecion}
            </p>
          ) : null}
        </div>
        <div className="space-y-3">
          {c.recomendacion ? (
            <div className="rounded-lg bg-marca-50 p-3 text-sm">
              <p className="flex items-center gap-1.5 text-xs font-semibold text-marca-800">
                <Icono nombre="Sparkles" className="size-3.5" /> Qué hacer ahora
              </p>
              <p className="mt-1 text-slate-700">{c.recomendacion}</p>
            </div>
          ) : null}
          {llamada.cita ? (
            <div className="flex items-start gap-2 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-900">
              <Icono nombre="CalendarDays" className="mt-0.5 size-4 shrink-0" />
              <span>
                <span className="block font-medium">{formatoFechaHora(llamada.cita.inicio)}</span>
                {llamada.cita.canal ? <span className="block text-xs">{llamada.cita.canal}</span> : null}
              </span>
            </div>
          ) : null}
        </div>
      </div>
      {detalle ? (
        <ConversacionLlamada
          llamadaId={detalle.llamadaId}
          turnos={detalle.turnos}
          reproducible={detalle.reproducible}
          enlaceDapta={detalle.enlaceDapta}
          duracionMs={detalle.duracionMs}
          agente={llamada.agente}
        />
      ) : null}
    </section>
  );
}
