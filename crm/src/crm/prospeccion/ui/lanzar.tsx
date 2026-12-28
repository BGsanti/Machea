"use client";

import clsx from "clsx";
import { useMemo, useState, useTransition } from "react";
import { avisar } from "@/ui/avisos";
import { claseInput, Etiqueta } from "@/ui/basicos";
import { Boton } from "@/ui/boton";
import { Icono } from "@/ui/icono";
import { Modal } from "@/ui/modal";
import { lanzarCanal, marcarCamila, moverFechas } from "../acciones";
import type { ProspectoVista } from "../datos";
import { CAMILA, CANALES, diaHabil, repartirDias, type Responsables } from "../secuencia";
import { ciudadesDe, contar, sePuedeLanzar, type CanalLanzable } from "../vista";
import { fechaCorta, IconoCanal, Logo } from "./piezas";

const empresas = (n: number) => `${n} ${n === 1 ? "empresa" : "empresas"}`;
const CUANTAS = [10, 20, 50];

/** Cuántas quedan cada día: «20 el 29 dic · 4 el 30 dic». */
function Calendario({ n, porDia, desde }: { n: number; porDia: number; desde: string }) {
  if (!n) return null;
  const porFecha = new Map<string, number>();
  for (const d of repartirDias(n, porDia, desde)) porFecha.set(d, (porFecha.get(d) ?? 0) + 1);
  const dias = [...porFecha];
  return (
    <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-600">
      <Icono nombre="CalendarClock" className="size-4 text-slate-500" />
      {dias.slice(0, 5).map(([d, k]) => (
        <span key={d} className="rounded-md bg-slate-100 px-2 py-1 whitespace-nowrap">
          <strong className="font-semibold text-slate-800">{fechaCorta(d)}</strong> · {k}
        </span>
      ))}
      {dias.length > 5 ? <span>y sigue hasta el {fechaCorta(dias.at(-1)![0])}</span> : null}
    </div>
  );
}

/** Pone en marcha un canal: a quiénes, quién lo hace y cuándo. Con `elegidas` va solo sobre esas; si no, se escogen aquí mismo. */
export function Lanzar({ prospectos, elegidas, canalInicial, equipo, yo, responsables, hoy, alCerrar, alListo }: { prospectos: ProspectoVista[]; elegidas: ProspectoVista[] | null; canalInicial: CanalLanzable; equipo: { id: string; nombre: string }[]; yo: string; responsables: Responsables; hoy: string; alCerrar: () => void; alListo: () => void }) {
  const deQuien = (c: CanalLanzable) => (c === "llamada" ? CAMILA : (equipo.find((e) => e.id === responsables[c])?.id ?? yo));
  const [canal, setCanal] = useState(canalInicial);
  const [quien, setQuien] = useState(() => deQuien(canalInicial));
  const [ciudad, setCiudad] = useState("");
  const [tipo, setTipo] = useState("");
  const [prioridad, setPrioridad] = useState("");
  const [conFecha, setConFecha] = useState(false);
  const [cuantas, setCuantas] = useState<number | null>(elegidas ? null : 20);
  const [porDia, setPorDia] = useState("20");
  const [desde, setDesde] = useState(() => diaHabil(hoy));
  const [pendiente, iniciar] = useTransition();
  const conCamila = canal === "llamada" && quien === CAMILA;

  const base = useMemo(() => (elegidas ?? prospectos).filter((p) => sePuedeLanzar(p, canal, conCamila)), [elegidas, prospectos, canal, conCamila]);
  const yaTienen = elegidas ? 0 : base.filter((p) => p.proximoEn !== null).length;
  const libres = useMemo(() => (elegidas || conFecha ? base : base.filter((p) => p.proximoEn === null)), [base, elegidas, conFecha]);
  const ciudades = useMemo(() => contar(libres, ciudadesDe), [libres]);
  const audiencia = libres.filter((p) => (!ciudad || ciudadesDe(p).includes(ciudad)) && (!tipo || p.tipo === tipo) && (!prioridad || p.prioridad === prioridad));
  const van = cuantas === null ? audiencia : audiencia.slice(0, cuantas);
  const enCola = elegidas?.filter((p) => p.conCamila) ?? [];
  const fuera = elegidas ? elegidas.length - van.length - (conCamila ? enCola.length : 0) : 0;
  const ritmo = Math.min(100, Math.max(1, Math.trunc(Number(porDia)) || 20));

  const correr = (accion: () => ReturnType<typeof lanzarCanal>) =>
    iniciar(async () => {
      const r = await accion();
      avisar(r.mensaje ?? "", r.ok ? "exito" : "error");
      if (r.ok) alListo();
    });
  const cambiarCanal = (c: CanalLanzable) => {
    setCanal(c);
    setQuien(deQuien(c));
    setCiudad("");
  };

  return (
    <Modal
      abierto
      alCerrar={alCerrar}
      titulo={elegidas ? `Contactar ${empresas(elegidas.length)}` : "Contactar empresas"}
      ancho="md"
      pie={
        <>
          {conCamila && enCola.length ? (
            <Boton className="mr-auto" disabled={pendiente} onClick={() => correr(() => marcarCamila(enCola.map((p) => p.id), false))}>
              Sacar {enCola.length} de la cola
            </Boton>
          ) : null}
          <Boton onClick={alCerrar}>Cancelar</Boton>
          <Boton variante="primario" icono={conCamila ? "Bot" : "CalendarClock"} cargando={pendiente} disabled={!van.length} onClick={() => correr(() => lanzarCanal(van.map((p) => p.id), { canal, quien, porDia: ritmo, desde }))}>
            {conCamila ? `Poner ${van.length} en la cola` : `Programar ${van.length}`}
          </Boton>
        </>
      }
    >
      <div className="space-y-5">
        <div role="group" aria-label="Por dónde" className="grid grid-cols-3 gap-2">
          {(["llamada", "linkedin", "correo"] as const).map((c) => (
            <button key={c} type="button" aria-pressed={canal === c} onClick={() => cambiarCanal(c)} className={clsx("flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-sm font-medium transition-colors", canal === c ? "border-marca-600 bg-marca-50 text-slate-800" : "border-slate-200 text-slate-600 hover:border-slate-300")}>
              <IconoCanal canal={c} />
              {CANALES[c]}
            </button>
          ))}
        </div>

        {elegidas ? null : (
          <fieldset className="space-y-3">
            <legend className="mb-2 text-sm font-semibold text-slate-800">A quiénes</legend>
            <div className="grid gap-2 sm:grid-cols-3">
              <select aria-label="Ciudad" value={ciudad} onChange={(e) => setCiudad(e.target.value)} className={claseInput}>
                <option value="">Todas las ciudades</option>
                {ciudades.map((c) => (
                  <option key={c.valor} value={c.valor}>
                    {c.valor} ({c.n})
                  </option>
                ))}
              </select>
              <select aria-label="Tipo" value={tipo} onChange={(e) => setTipo(e.target.value)} className={claseInput}>
                <option value="">Todos los tipos</option>
                <option value="inmobiliaria">Inmobiliarias</option>
                <option value="constructora">Constructoras</option>
              </select>
              <select aria-label="Prioridad" value={prioridad} onChange={(e) => setPrioridad(e.target.value)} className={claseInput}>
                <option value="">Cualquier prioridad</option>
                <option value="A">Prioridad A</option>
                <option value="B">Prioridad B</option>
                <option value="C">Prioridad C</option>
              </select>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="mr-1 text-sm text-slate-600">Cuántas</span>
              {[...CUANTAS.filter((n) => n < audiencia.length), null].map((n) => {
                const activa = n === cuantas || (n === null && cuantas !== null && cuantas >= audiencia.length);
                return (
                  <button key={n ?? "todas"} type="button" aria-pressed={activa} onClick={() => setCuantas(n)} className={clsx("rounded-full px-3 py-1 text-xs font-medium tabular-nums", activa ? "bg-slate-800 text-slate-50" : "bg-slate-100 text-slate-700 hover:bg-slate-200")}>
                    {n ?? `Todas (${audiencia.length})`}
                  </button>
                );
              })}
            </div>
            {yaTienen ? (
              <label className="flex items-center gap-2 text-sm text-slate-600">
                <input type="checkbox" checked={conFecha} onChange={(e) => setConFecha(e.target.checked)} />
                Incluir {yaTienen} que ya tienen fecha por otro canal
              </label>
            ) : null}
          </fieldset>
        )}

        <fieldset>
          <legend className="mb-2 text-sm font-semibold text-slate-800">Quién y cuándo</legend>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-[1fr_9.5rem_6rem]">
            <div className="col-span-2 sm:col-span-1">
              <Etiqueta htmlFor="l-quien">Lo hace</Etiqueta>
              <select id="l-quien" value={quien} onChange={(e) => setQuien(e.target.value)} className={claseInput}>
                {canal === "llamada" ? <option value={CAMILA}>Camila, en automático</option> : null}
                {equipo.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.nombre}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <Etiqueta htmlFor="l-desde">Desde el</Etiqueta>
              <input id="l-desde" type="date" min={hoy} value={desde} onChange={(e) => e.target.value && setDesde(e.target.value)} className={claseInput} />
            </div>
            <div>
              <Etiqueta htmlFor="l-ritmo">Al día</Etiqueta>
              <input id="l-ritmo" type="number" min={1} max={100} value={porDia} onChange={(e) => setPorDia(e.target.value)} className={claseInput} />
            </div>
          </div>
        </fieldset>

        <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5">
          {van.length ? (
            <>
              <div className="flex items-center gap-3">
                <span className="flex -space-x-2">
                  {van.slice(0, 4).map((p) => (
                    <span key={p.id} className="rounded-lg bg-white">
                      <Logo p={p} />
                    </span>
                  ))}
                </span>
                <p className="min-w-0 text-sm text-slate-600">
                  <strong className="font-semibold text-slate-800">{empresas(van.length)}</strong>, primero las de más prioridad
                  <span className="block truncate text-xs text-slate-500">{van.slice(0, 3).map((p) => p.nombre).join(", ")}{van.length > 3 ? ` y ${van.length - 3} más` : ""}</span>
                </p>
              </div>
              <Calendario n={van.length} porDia={ritmo} desde={desde} />
            </>
          ) : (
            <p className="text-sm text-slate-600">Ninguna empresa cumple con esto y se puede contactar por aquí.</p>
          )}
          <p className="text-xs text-slate-500">
            {fuera > 0 ? `${empresas(fuera)} no ${fuera === 1 ? "entra" : "entran"}: les falta ese dato, ya respondieron o pidieron que no las contacten. ` : ""}
            {conCamila ? "Camila llama al teléfono de la empresa, hasta 3 veces, en horario legal y cuando sus llamadas en frío estén encendidas." : "Quedan en «Hoy te toca» de esa persona, con el mensaje listo para enviar."}
          </p>
        </div>
      </div>
    </Modal>
  );
}

/** Cambia de una vez la fecha de las que ya están programadas. */
export function MoverFechas({ elegidas, hoy, alCerrar, alListo }: { elegidas: ProspectoVista[]; hoy: string; alCerrar: () => void; alListo: () => void }) {
  const van = elegidas.filter((p) => p.proximoEn !== null && !p.noContactar && ["sin_empezar", "en_secuencia", "respondio"].includes(p.estado));
  const [porDia, setPorDia] = useState("20");
  const [desde, setDesde] = useState(() => diaHabil(hoy));
  const [pendiente, iniciar] = useTransition();
  const ritmo = Math.min(100, Math.max(1, Math.trunc(Number(porDia)) || 20));
  return (
    <Modal
      abierto
      alCerrar={alCerrar}
      titulo="Cambiar la fecha"
      ancho="sm"
      pie={
        <>
          <Boton onClick={alCerrar}>Cancelar</Boton>
          <Boton
            variante="primario"
            cargando={pendiente}
            disabled={!van.length}
            onClick={() =>
              iniciar(async () => {
                const r = await moverFechas(van.map((p) => p.id), { porDia: ritmo, desde });
                avisar(r.mensaje ?? "", r.ok ? "exito" : "error");
                if (r.ok) alListo();
              })
            }
          >
            Mover {van.length}
          </Boton>
        </>
      }
    >
      {van.length ? (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Etiqueta htmlFor="m-desde">Desde el</Etiqueta>
              <input id="m-desde" type="date" min={hoy} value={desde} onChange={(e) => e.target.value && setDesde(e.target.value)} className={claseInput} />
            </div>
            <div>
              <Etiqueta htmlFor="m-ritmo">Al día</Etiqueta>
              <input id="m-ritmo" type="number" min={1} max={100} value={porDia} onChange={(e) => setPorDia(e.target.value)} className={claseInput} />
            </div>
          </div>
          <Calendario n={van.length} porDia={ritmo} desde={desde} />
          {van.length < elegidas.length ? <p className="text-xs text-slate-500">{empresas(elegidas.length - van.length)} todavía no {elegidas.length - van.length === 1 ? "tiene" : "tienen"} fecha: prográmalas con «Contactar».</p> : null}
        </div>
      ) : (
        <p className="text-sm text-slate-600">Ninguna de las elegidas está programada todavía. Usa «Contactar» para ponerles fecha.</p>
      )}
    </Modal>
  );
}
