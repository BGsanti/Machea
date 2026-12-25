import clsx from "clsx";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { puede } from "@/auth/permisos";
import { requerirUsuario } from "@/auth/sesion";
import { proveedorDe } from "@/crm/conexiones/proveedores";
import { esMarca, FichaMarca } from "@/ui/marca-app";
import { conteoFrios, filtroDe, INACTIVOS, leadsFrios, MAX_REACTIVAR, primerDia, TEXTO_REACTIVAR } from "@/crm/conexiones/reactivar";
import { Repartir } from "@/crm/conexiones/ui/repartir";
import { enElReparto } from "@/crm/servidor/reparto";
import { EstadoVacio, Tarjeta } from "@/ui/basicos";
import { Icono } from "@/ui/icono";

export const metadata: Metadata = { title: "Reactivar leads" };

const N = new Intl.NumberFormat("es-CO");
const DE = [
  ["todos", "Todos"],
  ["migrados", "Los de otro CRM"],
  ["propios", "Los que llegaron aquí"],
] as const;

/** De leads dormidos a llamadas para el equipo. Nadie llama solo: quedan como tareas en días y horas que la ley permite. */
export default async function PaginaReactivar({ searchParams }: { searchParams: Promise<{ dias?: string; de?: string }> }) {
  const usuario = await requerirUsuario("/conexiones/reactivar");
  if (!puede(usuario.rol, "repartir")) redirect("/conexiones");
  const f = filtroDe(await searchParams);
  const [conteo, lista, equipo] = await Promise.all([conteoFrios(usuario.empresaId, f.de), leadsFrios(usuario.empresaId, f, 8), enElReparto(usuario.empresaId)]);
  const ir = (dias: number, de: string) => `/conexiones/reactivar?dias=${dias}&de=${de}`;
  return (
    <main className="desplazable min-h-0 flex-1 overflow-y-auto p-4">
      <div className="animate-subir mx-auto max-w-5xl space-y-4">
        <header className="rounded-xl border border-slate-200 bg-white px-5 py-4 shadow-sm">
          <Link href="/conexiones" className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-marca-700">
            <Icono nombre="ChevronLeft" className="size-3.5" />
            Conexiones
          </Link>
          <h1 className="mt-1 text-xl font-semibold text-slate-800">Reactivar leads fríos</h1>
          <p className="mt-0.5 text-sm text-slate-500">Elige hace cuánto nadie los toca y repártelos como llamadas para tu equipo.</p>
        </header>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="De dónde vienen">
          {DE.map(([id, nombre]) => (
            <Link key={id} href={ir(f.dias, id)} aria-current={f.de === id ? "true" : undefined} className={clsx("rounded-full border px-3 py-1 text-xs font-medium", f.de === id ? "border-marca-600 bg-marca-50 text-marca-800" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50")}>
              {nombre}
            </Link>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          {INACTIVOS.map((d) => (
            <Link
              key={d}
              href={ir(d, f.de)}
              aria-current={f.dias === d ? "true" : undefined}
              className={clsx("rounded-xl border bg-white px-4 py-3 shadow-sm transition-colors", f.dias === d ? "border-marca-600 ring-2 ring-marca-600/15" : "border-slate-200 hover:border-slate-300")}
            >
              <span className="block text-2xl font-semibold text-slate-800 tabular-nums">{N.format(conteo[d] ?? 0)}</span>
              <span className="text-xs text-slate-500">{d === 365 ? "Más de un año" : `Más de ${d} días`}</span>
            </Link>
          ))}
        </div>
        {lista.total ? (
          <div className="grid items-start gap-4 lg:grid-cols-[1.2fr_1fr]">
            <Tarjeta titulo="Los primeros en la fila" sinRelleno>
              <ul className="divide-y divide-slate-100">
                {lista.filas.map((l) => (
                  <li key={l.id} className="flex items-center gap-3 px-4 py-2.5 text-sm">
                    <div className="min-w-0 flex-1">
                    <Link href={`/ventas/o/candidatos/${l.id}`} className="font-medium text-slate-800 hover:text-marca-700 hover:underline">
                      {l.nombre}
                    </Link>
                    <span className="block text-xs text-slate-500">
                      {[l.interes, l.origen ? `De ${proveedorDe(l.origen)?.nombre ?? "un archivo"}` : null, `Última vez: ${new Date(l.ultimaVez).toLocaleDateString("es-CO", { day: "numeric", month: "short", year: "numeric", timeZone: "America/Bogota" })}`].filter(Boolean).join(" · ")}
                    </span>
                    </div>
                    {esMarca(l.origen) ? <FichaMarca marca={l.origen} tamano="sm" /> : null}
                  </li>
                ))}
              </ul>
              {lista.total > lista.filas.length ? <p className="border-t border-slate-100 px-4 py-2.5 text-xs text-slate-500">Y {N.format(lista.total - lista.filas.length)} más. Primero van los calientes y los más recientes.</p> : null}
            </Tarjeta>
            <Repartir key={`${f.dias}-${f.de}`} filtro={f} total={lista.total} maximo={MAX_REACTIVAR} asesores={Math.max(equipo.length, 1)} desde={primerDia()} texto={TEXTO_REACTIVAR} />
          </div>
        ) : (
          <Tarjeta>
            <EstadoVacio icono="Flame" titulo="No hay leads fríos aquí" texto="Prueba con menos días. No contamos a quien ya compró, pidió no ser contactado, no tiene teléfono o ya tiene una tarea o cita pendiente." />
          </Tarjeta>
        )}
      </div>
    </main>
  );
}
