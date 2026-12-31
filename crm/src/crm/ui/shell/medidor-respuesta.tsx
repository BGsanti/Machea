import Link from "next/link";
import clsx from "clsx";
import type { MedidorRespuesta } from "../../servidor/panel";
import { Anillo, duracionCorta } from "../graficos-panel";

/** La tarjeta de abajo de la barra lateral: cómo va la atención de los leads, siempre a la vista (en ventanas bajas se esconde, para no tapar las secciones: el dato también está en Inicio). */
export function TarjetaMedidor({ m }: { m: MedidorRespuesta }) {
  const color = m.pct === null ? "#85858d" : m.pct >= 80 ? "#34d399" : m.pct >= 50 ? "#fbbf24" : "#fb7185";
  return (
    <Link
      href={m.esperando > 0 ? "/ventas/o/candidatos?vista=sin_contactar" : "/inicio"}
      className="block rounded-xl bg-white/6 p-3 [@media(max-height:760px)]:hidden transition-colors duration-150 hover:bg-white/10"
      title={`La meta es contactar a cada lead nuevo en menos de ${m.slaMinutos} min.${m.medianaMin !== null ? ` Lo normal en 7 días: ${duracionCorta(m.medianaMin)}.` : ""}`}
    >
      <p className="text-[11px] font-semibold tracking-wide text-riel-texto uppercase">{m.alcance === "tu" ? "Tu respuesta" : "Respuesta del equipo"}</p>
      <div className="mt-2 flex items-center gap-3">
        <Anillo pct={m.pct} tamano={48} color={color} pista="text-white/10">
          <span className="text-xs text-white">{m.pct === null ? "—" : `${m.pct}%`}</span>
        </Anillo>
        <div className="min-w-0 text-xs leading-snug">
          <p className={clsx("font-medium", m.pct === null ? "text-riel-texto" : "text-white")}>{m.pct === null ? "Nada que medir todavía" : "a tiempo en 7 días"}</p>
          <p className="text-riel-suave">{m.esperando > 0 ? `${m.esperando.toLocaleString("es-CO")} ${m.esperando === 1 ? "espera" : "esperan"} respuesta` : `Meta: ${m.slaMinutos} min`}</p>
        </div>
      </div>
    </Link>
  );
}
