"use client";

import clsx from "clsx";
import { Tarjeta } from "@/ui/basicos";
import { Boton } from "@/ui/boton";
import { Icono } from "@/ui/icono";
import type { ProspectoVista } from "../datos";
import { sePuedeLanzar, type CanalLanzable } from "../vista";
import { IconoCanal } from "./piezas";

const CARTAS: { canal: CanalLanzable; titulo: string; dato: string; boton: string; camino: (n: number) => string }[] = [
  { canal: "llamada", titulo: "Llamadas", dato: "por llamar", boton: "Llamar con Camila", camino: (n) => `${n} en cola` },
  { canal: "linkedin", titulo: "LinkedIn", dato: "por escribir", boton: "Programar", camino: (n) => `${n} con fecha` },
  { canal: "correo", titulo: "Correo", dato: "por escribir", boton: "Programar", camino: (n) => `${n} con fecha` },
];

/** Lo que se puede poner en marcha con un clic: cuántas empresas hay listas por cada canal. */
export function AccionesRapidas({ prospectos, enCamino, alLanzar, alRepartir }: { prospectos: ProspectoVista[]; enCamino: Record<CanalLanzable, number>; alLanzar: (canal: CanalLanzable) => void; alRepartir?: () => void }) {
  const libres = prospectos.filter((p) => p.proximoEn === null);
  return (
    <Tarjeta
      titulo="Acciones rápidas"
      sinRelleno
      acciones={
        alRepartir ? (
          <Boton tamano="sm" variante="fantasma" icono="Workflow" title="Cada empresa por su mejor canal" onClick={alRepartir}>
            Repartir todas
          </Boton>
        ) : null
      }
    >
      <ul className="grid divide-y divide-slate-100 md:grid-cols-3 md:divide-x md:divide-y-0">
        {CARTAS.map((c, i) => {
          const n = libres.filter((p) => sePuedeLanzar(p, c.canal)).length;
          return (
            <li key={c.canal} className="flex items-center gap-3 p-4 md:flex-col md:items-stretch xl:flex-row xl:items-center">
              <div className="flex min-w-0 flex-1 items-center gap-3">
                <span className={clsx("flex size-10 shrink-0 items-center justify-center rounded-xl", i === 0 ? "bg-marca-50 text-marca-700" : "bg-slate-100 text-slate-700")}>{c.canal === "llamada" ? <Icono nombre="Bot" className="size-5" /> : <IconoCanal canal={c.canal} className="size-5" />}</span>
                <div className="min-w-0">
                  <p className="text-xs font-medium text-slate-500">{c.titulo}</p>
                  <p className="text-2xl leading-tight font-semibold text-slate-800 tabular-nums">{n}</p>
                  <p className="text-xs text-slate-500">
                    {c.dato}
                    {enCamino[c.canal] ? ` · ${c.camino(enCamino[c.canal])}` : ""}
                  </p>
                </div>
              </div>
              <Boton aria-label={`${c.boton}: ${c.titulo}`} variante={i === 0 ? "primario" : "secundario"} disabled={!n} onClick={() => alLanzar(c.canal)}>
                {c.boton}
              </Boton>
            </li>
          );
        })}
      </ul>
    </Tarjeta>
  );
}
