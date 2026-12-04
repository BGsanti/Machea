import clsx from "clsx";
import Link from "next/link";
import { Icono } from "@/ui/icono";

export type PasoId = "proyectos" | "marca" | "match";

const PASOS: { id: PasoId; titulo: string; href: string }[] = [
  { id: "proyectos", titulo: "Proyectos", href: "/formularios/proyectos" },
  { id: "marca", titulo: "Marca", href: "/formularios/marca" },
  { id: "match", titulo: "Formulario de match", href: "/formularios/match" },
];

/** El camino para armar el formulario: subir los proyectos, poner la marca y ajustar el formulario de match. */
export function PasosFormulario({ actual, hechos }: { actual?: PasoId; hechos: Partial<Record<PasoId, string>> }) {
  return (
    <nav aria-label="Pasos para armar su formulario" className="rounded-xl border border-slate-200 bg-white p-2 shadow-sm">
      <ol className="grid gap-1 sm:grid-cols-3">
        {PASOS.map((p, i) => {
          const hecho = hechos[p.id];
          return (
            <li key={p.id}>
              <Link
                href={p.href}
                aria-current={actual === p.id ? "step" : undefined}
                className={clsx(
                  "flex items-center gap-3 rounded-lg px-3 py-2.5 transition-colors",
                  actual === p.id ? "bg-marca-50 ring-1 ring-marca-200" : "hover:bg-slate-50",
                )}
              >
                <span
                  className={clsx(
                    "inline-flex size-8 shrink-0 items-center justify-center rounded-full text-sm font-semibold",
                    hecho ? "bg-emerald-600 text-white" : actual === p.id ? "bg-marca-600 text-white" : "bg-slate-100 text-slate-600",
                  )}
                >
                  {hecho ? <Icono nombre="Check" className="size-4" /> : i + 1}
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-sm font-semibold text-slate-800">{p.titulo}</span>
                  <span className="block truncate text-xs text-slate-500">{hecho ?? "Pendiente"}</span>
                </span>
              </Link>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
