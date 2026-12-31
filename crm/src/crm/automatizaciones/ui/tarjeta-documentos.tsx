"use client";

import clsx from "clsx";
import { useState, useTransition } from "react";
import { avisar } from "@/ui/avisos";
import { claseInput } from "@/ui/basicos";
import { Boton } from "@/ui/boton";
import { Icono } from "@/ui/icono";
import { guardarDocumentos } from "../acciones";
import { avanceDocumentos, DOCUMENTOS, mensajeFaltantes, type DocumentosLead, type EstadoDocumento, type TipoIngreso } from "../documentos";

/** En la ficha del lead: qué papeles del crédito ya entregó. Plegada hasta que se empieza. */
export function TarjetaDocumentos({ leadId, nombre, inicial, editable }: { leadId: string; nombre: string | null; inicial: DocumentosLead; editable: boolean }) {
  const [docs, setDocs] = useState(inicial);
  const [abierta, setAbierta] = useState(Object.keys(inicial.estados).length > 0);
  const [, iniciar] = useTransition();
  const { recibidos, total, faltan } = avanceDocumentos(docs);

  const guardar = (nuevo: DocumentosLead) => {
    const antes = docs;
    setDocs(nuevo);
    iniciar(async () => {
      const r = await guardarDocumentos(leadId, nuevo);
      if (r.ok) return;
      setDocs(antes);
      avisar(r.mensaje ?? "No se pudo guardar.", "error");
    });
  };
  const marcar = (clave: string, estado: EstadoDocumento | null) => {
    const { [clave]: _quitado, ...resto } = docs.estados;
    guardar({ ...docs, estados: estado ? { ...resto, [clave]: estado } : resto });
  };
  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(mensajeFaltantes(nombre, docs));
      avisar("Mensaje copiado. Pégalo en tu chat con la persona.", "exito");
    } catch {
      avisar("No se pudo copiar.", "error");
    }
  };

  return (
    <section className="rounded-xl border border-slate-200 bg-white shadow-sm">
      <button type="button" onClick={() => setAbierta(!abierta)} aria-expanded={abierta} className="flex w-full items-center gap-2 px-5 py-3 text-left">
        <Icono nombre={abierta ? "ChevronDown" : "ChevronRight"} className="size-4 text-slate-400" />
        <span className="text-sm font-semibold text-slate-800">Documentos para el crédito</span>
        <span className={clsx("ml-auto rounded-full px-2 py-0.5 text-xs font-medium tabular-nums", faltan.length ? "bg-slate-100 text-slate-600" : "bg-emerald-100 text-emerald-800")}>
          {recibidos} de {total}
        </span>
      </button>
      {abierta ? (
        <div className="space-y-3 border-t border-slate-100 px-5 py-4">
          <label className="flex flex-wrap items-center gap-2 text-sm text-slate-600">
            Sus ingresos son como
            <select value={docs.tipo} disabled={!editable} onChange={(e) => guardar({ ...docs, tipo: e.target.value as TipoIngreso })} className={`${claseInput} !w-auto !py-1`}>
              <option value="empleado">empleado</option>
              <option value="independiente">independiente</option>
            </select>
          </label>
          <ul className="divide-y divide-slate-100">
            {DOCUMENTOS[docs.tipo].map((d) => {
              const estado = docs.estados[d.clave];
              return (
                <li key={d.clave} className="flex items-center gap-3 py-2 text-sm">
                  <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-3">
                    <input type="checkbox" checked={estado === "recibido"} disabled={!editable || estado === "no_aplica"} onChange={(e) => marcar(d.clave, e.target.checked ? "recibido" : null)} className="size-4 accent-marca-600" />
                    <span className={clsx(estado === "no_aplica" ? "text-slate-400 line-through" : estado === "recibido" ? "text-slate-500" : "text-slate-800")}>{d.nombre}</span>
                  </label>
                  {editable ? (
                    <button type="button" onClick={() => marcar(d.clave, estado === "no_aplica" ? null : "no_aplica")} className="shrink-0 text-xs text-slate-500 hover:text-marca-700 hover:underline">
                      {estado === "no_aplica" ? "Sí aplica" : "No aplica"}
                    </button>
                  ) : null}
                </li>
              );
            })}
          </ul>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-slate-500">Cada banco puede pedir algo distinto. Aquí solo se anota qué llegó; no subas los archivos al CRM.</p>
            <Boton tamano="sm" icono="Copy" onClick={copiar}>
              Copiar lo que falta
            </Boton>
          </div>
        </div>
      ) : null}
    </section>
  );
}
