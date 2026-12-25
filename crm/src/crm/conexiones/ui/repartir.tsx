"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { avisar } from "@/ui/avisos";
import { claseInput, Etiqueta, Tarjeta } from "@/ui/basicos";
import { Boton } from "@/ui/boton";
import { reactivarLeads } from "../acciones";
import { diasParaLlamar } from "../habiles";

const acotar = (v: string, max: number) => Math.min(Math.max(Math.trunc(Number(v)) || 0, 0), max);
const fecha = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("es-CO", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });

export function Repartir({ filtro, total, maximo, asesores, desde, texto }: { filtro: { dias: number; de: string }; total: number; maximo: number; asesores: number; desde: string; texto: string }) {
  const router = useRouter();
  const tope = Math.min(total, maximo);
  const [cuantos, setCuantos] = useState(String(Math.min(tope, 50)));
  const [porDia, setPorDia] = useState("10");
  const [autoriza, setAutoriza] = useState(false);
  const [pendiente, iniciar] = useTransition();
  const n = acotar(cuantos, tope);
  const d = acotar(porDia, 80);
  const dias = n && d ? diasParaLlamar(desde, Math.ceil(n / asesores / d)) : [];
  const enviar = () =>
    iniciar(async () => {
      const r = await reactivarLeads({ ...filtro, cuantos: n, porDia: d, autoriza });
      avisar(r.mensaje ?? "", r.ok ? "exito" : "error");
      if (r.ok) {
        setAutoriza(false);
        router.refresh();
      }
    });
  return (
    <Tarjeta titulo="Repartir en llamadas">
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <div>
            <Etiqueta htmlFor="cuantos">Cuántos leads</Etiqueta>
            <input id="cuantos" type="number" min={1} max={tope} className={claseInput} value={cuantos} onChange={(e) => setCuantos(e.target.value)} />
          </div>
          <div>
            <Etiqueta htmlFor="por-dia">Por día y asesor</Etiqueta>
            <input id="por-dia" type="number" min={1} max={80} className={claseInput} value={porDia} onChange={(e) => setPorDia(e.target.value)} />
          </div>
        </div>
        {dias.length ? (
          <p className="rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-700">
            {n} {n === 1 ? "llamada" : "llamadas"} entre {asesores} {asesores === 1 ? "persona" : "personas"}, {dias.length > 1 ? `del ${fecha(dias[0]!)} al ${fecha(dias.at(-1)!)}` : `el ${fecha(dias[0]!)}`}. Sin domingos ni festivos.
          </p>
        ) : null}
        <label className="flex cursor-pointer items-start gap-2 text-sm text-slate-700">
          <input type="checkbox" className="mt-0.5 size-4 shrink-0" checked={autoriza} onChange={(e) => setAutoriza(e.target.checked)} />
          {texto}
        </label>
        <Boton variante="primario" icono="PhoneCall" className="w-full" cargando={pendiente} disabled={!n || !d || !autoriza} onClick={enviar}>
          Crear {n || ""} {n === 1 ? "tarea" : "tareas"} de llamada
        </Boton>
        <p className="text-xs text-slate-500">Llama tu equipo, no un robot. Quien pida que no lo llamen más se marca «No contactar» y no vuelve a salir aquí.</p>
      </div>
    </Tarjeta>
  );
}
