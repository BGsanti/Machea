import clsx from "clsx";
import Link from "next/link";
import { num, type Saldo } from "../tarifas";

export const COLOR_NIVEL = { sin_tope: "bg-marca-500", bien: "bg-emerald-500", atento: "bg-amber-500", agotado: "bg-rose-500" } as const;

/** El contador de la barra lateral: siempre a la vista. Lleva al detalle. En ventanas bajas ocupa una sola línea, para no tapar las secciones. */
export function TarjetaCreditos({ saldo }: { saldo: Saldo }) {
  const { usados, tope, pct, nivel } = saldo;
  return (
    <Link href="/consumo" className="block rounded-xl bg-white/6 p-3 [@media(max-height:760px)]:py-2 text-xs leading-snug transition-colors duration-150 hover:bg-white/10">
      <span className="flex items-baseline justify-between gap-2">
        <span className="text-[11px] font-semibold tracking-wide text-riel-texto uppercase">Créditos del mes</span>
        {pct !== null ? <span className="text-white tabular-nums">{pct}%</span> : <span className="hidden text-white tabular-nums [@media(max-height:760px)]:inline">{num(usados)}</span>}
      </span>
      <span className="mt-1.5 block text-white tabular-nums [@media(max-height:760px)]:hidden">
        {num(usados)}
        <span className="text-riel-suave">{tope !== null ? ` de ${num(tope)}` : " usados"}</span>
      </span>
      {tope !== null ? (
        <span className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-white/10" role="progressbar" aria-valuenow={Math.min(100, pct ?? 0)} aria-valuemin={0} aria-valuemax={100} aria-label="Créditos usados del mes">
          <span className={clsx("block h-full rounded-full", COLOR_NIVEL[nivel])} style={{ width: `${Math.min(100, pct ?? 0)}%` }} />
        </span>
      ) : null}
      {nivel === "atento" ? <span className="mt-1.5 block text-amber-300">Te quedan {num(saldo.quedan ?? 0)}</span> : null}
      {nivel === "agotado" ? <span className="mt-1.5 block text-rose-300">Llegaste al tope del mes</span> : null}
    </Link>
  );
}
