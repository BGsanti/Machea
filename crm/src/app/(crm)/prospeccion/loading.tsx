import { PantallaCarga } from "@/ui/cargando-machea";
import { Esqueleto } from "@/ui/esqueletos";

/** La silueta de Prospección: al llegar los datos, nada salta de lugar. */
export default function Cargando() {
  return (
    <PantallaCarga>
      <div role="status" aria-label="Cargando" className="mx-auto max-w-6xl space-y-4 p-4">
        <div className="rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="space-y-2 px-5 py-4">
            <Esqueleto className="h-6 w-40" />
            <Esqueleto className="h-4 w-72 max-w-full" />
          </div>
          <div className="grid grid-cols-2 border-t border-slate-100 sm:grid-cols-4">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="space-y-2 px-5 py-3.5">
                <Esqueleto className="h-3 w-24" />
                <Esqueleto className="h-7 w-14" />
              </div>
            ))}
          </div>
        </div>
        <Esqueleto className="h-28 rounded-xl" />
        <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white shadow-sm">
          {Array.from({ length: 9 }, (_, i) => (
            <div key={i} className="flex items-center gap-3 px-4 py-3">
              <Esqueleto className="size-9 rounded-lg" />
              <div className="flex-1 space-y-2">
                <Esqueleto className="h-3.5 w-48" />
                <Esqueleto className="h-3 w-64 max-w-full" />
              </div>
              <Esqueleto className="hidden h-5 w-24 sm:block" />
            </div>
          ))}
        </div>
      </div>
    </PantallaCarga>
  );
}
