import clsx from "clsx";
import { mensajeDeCierre, type EstadoPrueba } from "../../servidor/prueba";

/** La tarjeta de la barra lateral de las empresas en prueba gratis: cuántos leads y cuántos días les quedan. */
export function TarjetaPrueba({ estado }: { estado: EstadoPrueba }) {
  const cerrada = estado.motivoCierre !== null;
  const usados = Math.min(estado.leadsUsados, estado.leadsMax ?? estado.leadsUsados);
  const pct = estado.leadsMax ? Math.round((usados / estado.leadsMax) * 100) : 0;
  return (
    <div className="rounded-xl bg-white/6 p-3 text-xs leading-snug">
      <p className="text-[11px] font-semibold tracking-wide text-riel-texto uppercase">Prueba gratis</p>
      {cerrada ? (
        <p className="mt-2 text-white">{mensajeDeCierre(estado)}</p>
      ) : (
        <>
          {estado.leadsMax !== null && (
            <>
              <p className="mt-2 text-white">
                {usados} de {estado.leadsMax} leads nuevos
              </p>
              <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/10" role="progressbar" aria-valuenow={usados} aria-valuemin={0} aria-valuemax={estado.leadsMax} aria-label="Leads usados de la prueba">
                <div className={clsx("h-full rounded-full", pct >= 90 ? "bg-rose-400" : pct >= 70 ? "bg-amber-400" : "bg-emerald-400")} style={{ width: `${pct}%` }} />
              </div>
            </>
          )}
          {estado.diasRestantes !== null && (
            <p className="mt-2 text-riel-suave">{estado.diasRestantes === 1 ? "Te queda 1 día" : `Te quedan ${estado.diasRestantes} días`}</p>
          )}
        </>
      )}
    </div>
  );
}
