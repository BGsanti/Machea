"use client";

import { useState, useTransition } from "react";
import { Boton } from "@/ui/boton";
import { Icono } from "@/ui/icono";
import { responderPedido } from "../acciones";

const VE = ["Tus leads, con sus llamadas y sus notas", "Tu agenda y tus tareas", "Qué trae cada canal, si tu rol lo permite"];
const NO_PUEDE = "No puede borrar nada, llamar ni mandar mensajes.";

export function Permitir({ pedido, puedeEscribir }: { pedido: Record<string, string>; puedeEscribir: boolean }) {
  const [escribir, setEscribir] = useState(puedeEscribir);
  const [error, setError] = useState("");
  const [cual, setCual] = useState<"si" | "no" | null>(null);
  const [pendiente, iniciar] = useTransition();
  const responder = (si: boolean) => {
    setCual(si ? "si" : "no");
    iniciar(async () => {
      const r = await responderPedido(pedido, si, escribir).catch(() => ({ ok: false as const, mensaje: "Se cortó la conexión. Intenta de nuevo." }));
      if (r.ok) window.location.assign(r.url);
      else setError(r.mensaje);
    });
  };
  return (
    <div className="mt-5 space-y-4">
      <ul className="space-y-1.5 text-sm text-slate-700">
        {VE.map((t) => (
          <li key={t} className="flex items-start gap-2">
            <Icono nombre="Check" className="mt-0.5 size-4 shrink-0 text-emerald-600" />
            {t}
          </li>
        ))}
      </ul>
      {puedeEscribir ? (
        <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-slate-200 px-3.5 py-3 text-sm text-slate-700 hover:bg-slate-50">
          <input type="checkbox" className="mt-0.5 size-4" checked={escribir} onChange={(e) => setEscribir(e.target.checked)} />
          <span>
            También puede crear y actualizar leads, tareas y citas
            <span className="block text-xs text-slate-500">{NO_PUEDE}</span>
          </span>
        </label>
      ) : (
        <p className="text-xs text-slate-500">Solo puede leer. {NO_PUEDE}</p>
      )}
      {error ? (
        <p role="alert" className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
          {error}
        </p>
      ) : null}
      <div className="flex gap-2">
        <Boton variante="primario" className="flex-1" cargando={pendiente && cual === "si"} disabled={pendiente} onClick={() => responder(true)}>
          Permitir
        </Boton>
        <Boton cargando={pendiente && cual === "no"} disabled={pendiente} onClick={() => responder(false)}>
          Cancelar
        </Boton>
      </div>
    </div>
  );
}
