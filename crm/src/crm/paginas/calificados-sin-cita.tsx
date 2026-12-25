import Link from "next/link";
import { Tarjeta } from "@/ui/basicos";
import { Icono } from "@/ui/icono";
import { enlaceRegistro } from "../apps";
import type { CalificadoSinCita } from "../servidor/calificacion-datos";
import { AccionesContacto } from "../ui/acciones-contacto";
import { AgendarBoton } from "../ui/calificar/opciones";
import { AvatarLead } from "../ui/insignias-lead";

/** Los que ya calificaron y nadie les ha puesto cita: lo más cerca que hay de una venta, así que va arriba. */
export function CalificadosSinCita({ total, leads, conAsesor = false }: { total: number; leads: CalificadoSinCita[]; conAsesor?: boolean }) {
  return (
    <Tarjeta
      titulo="Calificados sin cita"
      icono={<Icono nombre="BadgeCheck" className="size-4 text-si" />}
      acciones={total > 0 ? <span className="text-xs text-slate-500 tabular-nums">{total > leads.length ? `${leads.length} de ${total}` : total}</span> : undefined}
      sinRelleno
    >
      {leads.length === 0 ? (
        <p className="px-4 py-6 text-sm text-slate-500">A todos los calificados ya se les puso cita. Cuando califiques a alguien, aparece aquí para agendarlo.</p>
      ) : (
        <ul className="divide-y divide-slate-100">
          {leads.map((l) => (
            <li key={l.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
              <AvatarLead nombre={l.nombre} estado="calificado" />
              <Link href={enlaceRegistro("candidatos", l.id)} className="min-w-0 flex-1 basis-40">
                <span className="block truncate text-sm font-semibold text-slate-800 hover:text-marca-700">{l.nombre}</span>
                <span className="block truncate text-xs text-slate-500">{[l.interes ?? l.telefono, conAsesor ? (l.asesor ?? "Sin asesor") : null].filter(Boolean).join(" · ") || "Sin datos de contacto"}</span>
              </Link>
              <span className="flex items-center gap-1.5">
                <AgendarBoton lead={{ id: l.id, nombre: l.nombre }} />
                <AccionesContacto telefono={l.telefono} nombre={l.nombre} soloIconos />
              </span>
            </li>
          ))}
        </ul>
      )}
      {total > leads.length ? (
        <Link href="/ventas/o/candidatos?vista=calificados" className="block border-t border-slate-100 px-4 py-2.5 text-center text-xs font-medium text-marca-700 hover:bg-slate-50">
          Ver todos los calificados
        </Link>
      ) : null}
    </Tarjeta>
  );
}

/** Lo primero del inicio: cuántos faltan por calificar y el botón para empezar. */
export function EmpezarACalificar({ total, calientes, aviso, puede }: { total: number; calientes: number; aviso?: React.ReactNode; puede: boolean }) {
  if (total === 0 && !aviso) {
    return (
      <div className="animate-subir flex items-center gap-3 rounded-xl border border-si-borde bg-si-suave px-5 py-4 text-sm text-si-texto">
        <Icono nombre="BadgeCheck" className="size-5 shrink-0" />
        <p>
          <strong className="font-semibold">Estás al día.</strong> No queda ningún lead por calificar.
        </p>
      </div>
    );
  }
  return (
    <section aria-label="Leads por calificar" className="animate-subir flex flex-wrap items-center gap-x-6 gap-y-4 rounded-xl border border-slate-200 bg-white px-5 py-4 shadow-sm">
      <p className="text-4xl font-semibold tracking-tight text-slate-800 tabular-nums">{total.toLocaleString("es-CO")}</p>
      <div className="min-w-0 flex-1 basis-60">
        <h2 className="text-base font-semibold text-slate-800">{total === 1 ? "lead por calificar" : "leads por calificar"}</h2>
        <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-slate-500">
          {calientes > 0 ? (
            <Link href={puede ? "/calificar?cola=calientes" : "/ventas/o/candidatos?vista=calientes"} className="inline-flex items-center gap-1 font-medium text-slate-700 hover:underline">
              <Icono nombre="Flame" className="size-3.5 text-orange-600" /> {calientes.toLocaleString("es-CO")} caliente{calientes === 1 ? "" : "s"}
            </Link>
          ) : null}
          {aviso}
        </p>
      </div>
      <Link
        href={puede && total > 0 ? "/calificar" : "/ventas/o/candidatos?vista=por_calificar"}
        className="inline-flex h-11 items-center gap-2 rounded-[10px] bg-marca-700 px-5 text-sm font-semibold text-white transition-[background-color,transform] duration-150 hover:bg-marca-800 active:translate-y-px"
      >
        {puede && total > 0 ? "Calificar leads" : "Ver leads"} <Icono nombre="ArrowRight" className="size-4" />
      </Link>
    </section>
  );
}
