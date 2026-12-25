import { ENTRADAS, type ToqueVisible } from "@/crm/canales/datos";
import { esTipoCanal, TIPOS_CANAL } from "@/crm/canales/tipos";
import { ZONA_HORARIA } from "@/crm/fechas";
import { Icono } from "@/ui/icono";

/** Por dónde llegó el lead y cómo lo sabemos: una fila por cada vez que llegó. La primera es la que cuenta como su canal. */
export function DeDondeVino({ toques }: { toques: ToqueVisible[] }) {
  if (toques.length === 0) return null;
  return (
    <section className="animate-subir rounded-xl border border-slate-200 bg-white shadow-sm" aria-label="De dónde vino">
      <header className="flex items-center gap-2 border-b border-slate-100 px-5 py-3">
        <span className="inline-flex size-7 items-center justify-center rounded-full bg-slate-100 text-slate-600">
          <Icono nombre="Share2" className="size-3.5" />
        </span>
        <h2 className="text-sm font-semibold text-slate-800">De dónde vino</h2>
      </header>
      <ol className="divide-y divide-slate-100 px-5">
        {toques.map((t) => (
          <li key={t.id} className="flex gap-3 py-3">
            <Icono nombre={esTipoCanal(t.tipo) ? TIPOS_CANAL[t.tipo].icono : "CircleHelp"} className="mt-0.5 size-4 shrink-0 text-slate-400" />
            <div className="min-w-0 flex-1">
              <p className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm font-medium text-slate-800">
                {t.canal ?? "Sin identificar"}
                <span className="text-xs font-normal text-slate-500">
                  {ENTRADAS[t.entrada as keyof typeof ENTRADAS] ?? t.entrada} · {t.creadoEn.toLocaleString("es-CO", { timeZone: ZONA_HORARIA, day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}
                </span>
              </p>
              {t.campana ? <p className="mt-0.5 text-sm break-words text-slate-700">{[t.campana, t.conjunto, t.anuncio].filter(Boolean).join(" › ")}</p> : null}
              <p className="mt-0.5 text-xs text-slate-500">{t.motivo}</p>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
