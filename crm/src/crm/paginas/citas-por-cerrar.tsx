"use client";

import Link from "next/link";
import { useState } from "react";
import { avisar } from "@/ui/avisos";
import { Tarjeta } from "@/ui/basicos";
import { Boton } from "@/ui/boton";
import { Icono } from "@/ui/icono";
import { enlaceRegistro } from "../apps";
import { formatoCita } from "../formato";
import { comoSalioLaCita, deshacerComoSalio } from "../servidor/seguimiento";
import type { CitaPorCerrar, ResultadoCita } from "../servidor/seguimiento-datos";
import { useCalificar } from "../ui/calificar/contexto";
import { AvatarLead } from "../ui/insignias-lead";

/**
 * Las citas que ya pasaron: ¿la persona fue o no? Con un clic queda anotado y se crea solo lo que sigue (hacerle seguimiento
 * mañana o volver a agendar hoy). Si no hay ninguna pendiente, no se muestra.
 */
export function CitasPorCerrar({ citas }: { citas: CitaPorCerrar[] }) {
  const { agendar } = useCalificar();
  const [ocupada, setOcupada] = useState<string | null>(null);
  if (citas.length === 0) return null;

  const anotar = async (c: CitaPorCerrar, resultado: ResultadoCita) => {
    setOcupada(c.id);
    const r = await comoSalioLaCita(c.id, resultado).catch(() => ({ ok: false, mensaje: "No hay conexión. Inténtalo de nuevo.", deshacer: undefined }));
    setOcupada(null);
    if (!r.ok || !r.deshacer) return avisar(r.mensaje ?? "No se pudo guardar.", "error");
    const d = r.deshacer;
    const deshacer = { texto: "Deshacer", alClic: () => void deshacerComoSalio(d).then((x) => avisar(x.mensaje ?? "", x.ok ? "info" : "error")) };
    const lead = { id: c.leadId, nombre: c.nombre };
    if (resultado === "asistio") avisar(`${c.nombre} asistió. Te recordamos hacerle seguimiento.`, "exito", { accion: deshacer, duracion: 8000 });
    else avisar(`${c.nombre} no asistió. Quedó para volver a agendar.`, "info", { accion: [{ texto: "Agendar otra", alClic: () => agendar(lead) }, deshacer], duracion: 10_000 });
  };

  return (
    <Tarjeta titulo="¿Cómo salieron estas citas?" icono={<Icono nombre="CalendarCheck" className="size-4 text-slate-500" />} sinRelleno>
      <ul className="divide-y divide-slate-100">
        {citas.map((c) => (
          <li key={c.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
            <AvatarLead nombre={c.nombre} estado={null} />
            <Link href={enlaceRegistro("candidatos", c.leadId)} className="min-w-0 flex-1 basis-40">
              <span className="block truncate text-sm font-semibold text-slate-800 hover:text-marca-700">{c.nombre}</span>
              <span className="block truncate text-xs text-slate-500 first-letter:uppercase">{formatoCita(c.inicio)}</span>
            </Link>
            <span className="flex items-center gap-1.5">
              <Boton tamano="sm" icono="UserCheck" disabled={ocupada === c.id} onClick={() => void anotar(c, "asistio")}>
                Asistió
              </Boton>
              <Boton tamano="sm" icono="UserX" disabled={ocupada === c.id} onClick={() => void anotar(c, "no_asistio")}>
                No asistió
              </Boton>
            </span>
          </li>
        ))}
      </ul>
    </Tarjeta>
  );
}
