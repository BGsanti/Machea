"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { avisar } from "@/ui/avisos";
import { claseInput, Etiqueta } from "@/ui/basicos";
import { Boton } from "@/ui/boton";
import { Modal } from "@/ui/modal";
import { marcarCamila, repartirPorCanal } from "../acciones";
import type { ProspectoVista } from "../datos";
import { CAMILA, CANALES, diaHabil, pasoInicial, PASOS, type Paso, type Responsables } from "../secuencia";
import { mediosDeVista } from "../vista";
import { IconoCanal } from "./piezas";

type CanalPaso = Paso["canal"];
const CANALES_PASO: CanalPaso[] = ["linkedin", "correo", "llamada"];
const cuantas = (n: number) => `${n} ${n === 1 ? "empresa" : "empresas"}`;

/** Quién lleva cada canal, y cada empresa empieza por el suyo. */
export function Repartir({ elegidas, equipo, yo, responsables, hoy, alCerrar, alListo }: { elegidas: ProspectoVista[]; equipo: { id: string; nombre: string }[]; yo: string; responsables: Responsables; hoy: string; alCerrar: () => void; alListo: () => void }) {
  const guardado = Object.keys(responsables).length > 0;
  const vigente = (id: string | undefined) => (id === CAMILA || equipo.some((e) => e.id === id) ? id! : "");
  const [quien, setQuien] = useState<Record<CanalPaso, string>>(() => ({ linkedin: vigente(responsables.linkedin), correo: guardado ? vigente(responsables.correo) : vigente(yo), llamada: guardado ? vigente(responsables.llamada) : CAMILA }));
  const [porDia, setPorDia] = useState<Record<CanalPaso, string>>({ linkedin: "15", correo: "20", llamada: "20" });
  const [desde, setDesde] = useState(() => diaHabil(hoy));
  const [pendiente, iniciar] = useTransition();
  const nuevas = elegidas.filter((p) => p.estado === "sin_empezar" && !p.noContactar);
  const canalDe = (p: ProspectoVista) => {
    const i = pasoInicial(mediosDeVista(p));
    return i === null ? null : PASOS[i]!.canal;
  };
  // Camila solo llama al teléfono de la empresa, nunca al de una persona.
  const n = Object.fromEntries(CANALES_PASO.map((c) => [c, nuevas.filter((p) => canalDe(p) === c && (c !== "llamada" || quien.llamada !== CAMILA || p.telefonos.length)).length])) as Record<CanalPaso, number>;
  const sinCanal = nuevas.filter((p) => canalDe(p) === null).length;
  const soloPersonal = nuevas.filter((p) => canalDe(p) === "llamada").length - n.llamada;
  const van = CANALES_PASO.reduce((s, c) => s + (quien[c] ? n[c] : 0), 0);
  return (
    <Modal
      abierto
      alCerrar={alCerrar}
      titulo={`Repartir ${cuantas(nuevas.length)}`}
      ancho="md"
      pie={
        <>
          <Boton onClick={alCerrar}>Cancelar</Boton>
          <Boton
            variante="primario"
            cargando={pendiente}
            disabled={!van}
            onClick={() =>
              iniciar(async () => {
                const r = await repartirPorCanal(
                  nuevas.map((p) => p.id),
                  { responsables: quien, porDia: Object.fromEntries(CANALES_PASO.map((c) => [c, Number(porDia[c])])), desde },
                );
                avisar(r.mensaje ?? "", r.ok ? "exito" : "error");
                if (r.ok) alListo();
              })
            }
          >
            Repartir {van}
          </Boton>
        </>
      }
    >
      <p className="text-sm text-slate-600">Cada empresa empieza por el mejor dato que tenemos de ella. Si no responde, pasa sola al canal siguiente y a quien lo lleva.</p>
      <ul className="mt-4 divide-y divide-slate-100 border-y border-slate-100">
        {CANALES_PASO.map((c) => (
          <li key={c} className="grid grid-cols-[1fr_auto] items-center gap-3 py-3 sm:grid-cols-[9rem_1fr_6.5rem]">
            <span className="flex items-center gap-2.5 text-sm text-slate-800">
              <IconoCanal canal={c} />
              <span>
                <span className="block font-medium">{c === "llamada" ? "Llamadas" : CANALES[c]}</span>
                <span className="block text-xs text-slate-500">{cuantas(n[c])}</span>
              </span>
            </span>
            <select aria-label={`Quién lleva ${c === "llamada" ? "las llamadas" : CANALES[c]}`} value={quien[c]} onChange={(e) => setQuien({ ...quien, [c]: e.target.value })} className={`${claseInput} order-last col-span-2 sm:order-none sm:col-span-1`}>
              <option value="">Nadie por ahora</option>
              {c === "llamada" ? <option value={CAMILA}>Camila, en automático</option> : null}
              {equipo.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.nombre}
                </option>
              ))}
            </select>
            <label className="flex items-center gap-1.5 text-xs text-slate-500">
              <input type="number" min={1} max={100} aria-label={`Al día por ${CANALES[c]}`} value={porDia[c]} onChange={(e) => setPorDia({ ...porDia, [c]: e.target.value })} className={`${claseInput} !w-16`} />
              al día
            </label>
          </li>
        ))}
      </ul>
      <div className="mt-4 max-w-48">
        <Etiqueta htmlFor="r-desde">Empezar el</Etiqueta>
        <input id="r-desde" type="date" min={hoy} value={desde} onChange={(e) => setDesde(e.target.value)} className={claseInput} />
      </div>
      <div className="mt-3 space-y-1.5 text-sm text-slate-600">
        {!quien.linkedin && n.linkedin ? (
          <p>
            Las {n.linkedin} de LinkedIn quedan sin repartir hasta que elijas quién las lleva.{" "}
            {equipo.length < 2 ? (
              <Link href="/equipo" className="font-medium text-marca-700 hover:underline">
                Invitar a alguien al equipo
              </Link>
            ) : null}
          </p>
        ) : null}
        {soloPersonal ? <p>{cuantas(soloPersonal)} solo {soloPersonal === 1 ? "tiene" : "tienen"} el teléfono de una persona: Camila no {soloPersonal === 1 ? "la" : "las"} llama.</p> : null}
        {sinCanal ? <p>{cuantas(sinCanal)} sin persona, correo ni teléfono: falta buscarle un contacto.</p> : null}
        <p className="text-slate-500">No se programa nada en fines de semana, festivos ni el 31 de diciembre.</p>
      </div>
    </Modal>
  );
}

/** Pone o saca empresas de la cola de llamadas de Camila. */
export function Camila({ elegidas, hoy, alCerrar, alListo }: { elegidas: ProspectoVista[]; hoy: string; alCerrar: () => void; alListo: () => void }) {
  const [porDia, setPorDia] = useState("20");
  const [desde, setDesde] = useState(() => diaHabil(hoy));
  const [pendiente, iniciar] = useTransition();
  const yaEstan = elegidas.filter((p) => p.conCamila);
  const van = elegidas.filter((p) => !p.conCamila && p.telefonos.length && !p.noContactar && ["sin_empezar", "en_secuencia", "sin_respuesta"].includes(p.estado));
  const fuera = elegidas.length - van.length - yaEstan.length;
  const hacer = (lista: ProspectoVista[], conCamila: boolean) =>
    iniciar(async () => {
      const r = await marcarCamila(
        lista.map((p) => p.id),
        conCamila,
        { porDia: Number(porDia), desde },
      );
      avisar(r.mensaje ?? "", r.ok ? "exito" : "error");
      if (r.ok) alListo();
    });
  return (
    <Modal
      abierto
      alCerrar={alCerrar}
      titulo="Llamadas de Camila"
      ancho="sm"
      pie={
        <>
          <Boton onClick={alCerrar}>Cancelar</Boton>
          {yaEstan.length ? (
            <Boton disabled={pendiente} onClick={() => hacer(yaEstan, false)}>
              Sacar {yaEstan.length} de la cola
            </Boton>
          ) : null}
          {van.length ? (
            <Boton variante="primario" cargando={pendiente} onClick={() => hacer(van, true)}>
              Poner {van.length} en la cola
            </Boton>
          ) : null}
        </>
      }
    >
      <div className="space-y-3 text-sm text-slate-700">
        <p>Camila las llama sola, al teléfono de la empresa, hasta 3 veces. Lo que pase en cada llamada queda aquí en su historial, y si alguien responde por otro canal, sale de la cola.</p>
        {van.length ? (
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Etiqueta htmlFor="c-por-dia">Nuevas al día</Etiqueta>
              <input id="c-por-dia" type="number" min={1} max={100} value={porDia} onChange={(e) => setPorDia(e.target.value)} className={claseInput} />
            </div>
            <div>
              <Etiqueta htmlFor="c-desde">Empezar el</Etiqueta>
              <input id="c-desde" type="date" min={hoy} value={desde} onChange={(e) => setDesde(e.target.value)} className={claseInput} />
            </div>
          </div>
        ) : null}
        {fuera ? <p className="text-slate-500">{cuantas(fuera)} no {fuera === 1 ? "va: no tiene" : "van: no tienen"} teléfono de empresa, ya respondieron o pidieron que no las contacten.</p> : null}
      </div>
    </Modal>
  );
}
