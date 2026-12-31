"use client";

import clsx from "clsx";
import { useState } from "react";
import { confirmar } from "@/ui/confirmar";
import { claseInput, Etiqueta } from "@/ui/basicos";
import { Boton } from "@/ui/boton";
import { Icono } from "@/ui/icono";
import { Modal } from "@/ui/modal";
import { borrarEvento, crearEvento, encenderEvento, ponerValor, probarMeta, reintentarAhora, verCalidad } from "../acciones";
import type { CalidadEvento } from "../salud";
import { useAccion } from "./usar-accion";

export interface EventoDelPanel {
  id: string;
  /** De fábrica: se apaga, no se borra. */
  base: boolean;
  /** «Lead» siempre va. */
  fijo: boolean;
  evento: string;
  cuando: string;
  activa: boolean;
  valorTipo: string;
  valorFijo: number | null;
  valorTexto: string;
  esVenta: boolean;
  ok: number;
  fallo: number;
  enCola: number;
}
export interface PasoDelPanel {
  disparador: string;
  etiqueta: string;
  condiciones: { valor: string; etiqueta: string }[];
}

function CampoValor({ tipo, fijo, esVenta }: { tipo: string; fijo: number | null; esVenta: boolean }) {
  const [v, setV] = useState(tipo);
  const elegido = v === "importe" && !esVenta ? "ninguno" : v;
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <div>
        <Etiqueta htmlFor="valorTipo">¿Cuánto vale para ti?</Etiqueta>
        <select id="valorTipo" name="valorTipo" value={elegido} onChange={(e) => setV(e.target.value)} className={claseInput}>
          <option value="ninguno">Sin valor</option>
          <option value="fijo">Un valor fijo</option>
          {esVenta ? <option value="importe">El valor de la oportunidad</option> : null}
        </select>
      </div>
      {elegido === "fijo" ? (
        <div>
          <Etiqueta htmlFor="valorFijo" requerido>
            Valor
          </Etiqueta>
          <input id="valorFijo" name="valorFijo" required inputMode="numeric" defaultValue={fijo ?? ""} placeholder="50000" className={claseInput} />
        </div>
      ) : null}
      <p className="text-xs text-slate-500 sm:col-span-2">Con un valor, Meta puede buscar a quien más te deja y no solo a quien llega.</p>
    </div>
  );
}

function NuevoEvento({ pasos, sugeridos, alCerrar }: { pasos: PasoDelPanel[]; sugeridos: readonly string[]; alCerrar: () => void }) {
  const { pendiente, correr } = useAccion();
  const [paso, setPaso] = useState(pasos[0]!.disparador);
  const actual = pasos.find((p) => p.disparador === paso)!;
  return (
    <Modal
      abierto
      alCerrar={alCerrar}
      titulo="Nuevo evento"
      pie={
        <>
          <Boton onClick={alCerrar}>Cancelar</Boton>
          <Boton variante="primario" type="submit" form="form-evento" cargando={pendiente}>
            Crear evento
          </Boton>
        </>
      }
    >
      <form id="form-evento" action={(d) => correr(() => crearEvento(d), alCerrar)} className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <Etiqueta htmlFor="disparador">Se manda cuando</Etiqueta>
            <select id="disparador" name="disparador" value={paso} onChange={(e) => setPaso(e.target.value)} className={claseInput}>
              {pasos.map((p) => (
                <option key={p.disparador} value={p.disparador}>
                  {p.etiqueta}
                </option>
              ))}
            </select>
          </div>
          {actual.condiciones.length ? (
            <div>
              <Etiqueta htmlFor="condicion">A</Etiqueta>
              <select key={paso} id="condicion" name="condicion" className={claseInput}>
                {actual.condiciones.map((c) => (
                  <option key={c.valor} value={c.valor}>
                    {c.etiqueta}
                  </option>
                ))}
              </select>
            </div>
          ) : null}
        </div>
        <div>
          <Etiqueta htmlFor="evento" requerido>
            Nombre en Meta
          </Etiqueta>
          <input id="evento" name="evento" required maxLength={40} list="eventos-meta" autoComplete="off" placeholder="EnNegociacion" className={claseInput} />
          <datalist id="eventos-meta">
            {sugeridos.map((s) => (
              <option key={s} value={s} />
            ))}
          </datalist>
          <p className="mt-1 text-xs text-slate-500">Elige uno estándar de la lista o escribe el tuyo, sin espacios ni tildes. Los estándar se pueden elegir de una vez en tus anuncios; con uno propio, crea antes una conversión personalizada en Meta.</p>
        </div>
        <CampoValor key={paso} tipo="ninguno" fijo={null} esVenta={paso === "oportunidad_etapa"} />
      </form>
    </Modal>
  );
}

function EditarValor({ e, alCerrar }: { e: EventoDelPanel; alCerrar: () => void }) {
  const { pendiente, correr } = useAccion();
  return (
    <Modal
      abierto
      alCerrar={alCerrar}
      titulo={`Valor de «${e.evento}»`}
      ancho="cita"
      pie={
        <>
          <Boton onClick={alCerrar}>Cancelar</Boton>
          <Boton variante="primario" type="submit" form="form-valor" cargando={pendiente}>
            Guardar
          </Boton>
        </>
      }
    >
      <form id="form-valor" action={(d) => correr(() => ponerValor(e.id, d), alCerrar)}>
        <CampoValor tipo={e.valorTipo} fijo={e.valorFijo} esVenta={e.esVenta} />
      </form>
    </Modal>
  );
}

/** Qué paso del CRM manda qué evento a Meta: los de fábrica y los que crea la empresa. */
export function EventosMeta({ eventos, pasos, sugeridos, puedeProbar }: { eventos: EventoDelPanel[]; pasos: PasoDelPanel[]; sugeridos: readonly string[]; puedeProbar: boolean }) {
  const { pendiente, correr } = useAccion();
  const [creando, setCreando] = useState(false);
  const [valor, setValor] = useState<EventoDelPanel | null>(null);
  return (
    <div className="space-y-3">
      <ul className="divide-y divide-slate-100">
        {eventos.map((e) => (
          <li key={e.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3 first:pt-0">
            <div className={clsx("min-w-0 flex-1 basis-40 sm:basis-56", !e.activa && "opacity-55")}>
              <p className="text-sm font-medium text-slate-800">{e.cuando}</p>
              <p className="text-xs text-slate-500">
                {e.evento}
                {e.valorTexto ? ` · ${e.valorTexto}` : ""}
              </p>
            </div>
            <p className="w-24 text-right text-xs sm:w-28 sm:text-left text-slate-500 tabular-nums">
              <span className="block text-sm font-semibold text-slate-800">{e.ok}</span>
              {e.fallo ? <span className="text-rose-700">{e.fallo === 1 ? "1 falló" : `${e.fallo} fallaron`}</span> : e.enCola ? `${e.enCola} en cola` : "en 30 días"}
            </p>
            <div className="-ml-3 flex w-full items-center gap-1 sm:ml-0 sm:w-72 sm:justify-end">
              {puedeProbar ? (
                <Boton variante="fantasma" tamano="sm" disabled={pendiente} onClick={() => correr(() => probarMeta(e.evento))}>
                  Probar
                </Boton>
              ) : null}
              {e.fijo ? null : (
                <>
                  <Boton variante="fantasma" tamano="sm" disabled={pendiente} onClick={() => setValor(e)}>
                    Valor
                  </Boton>
                  <Boton variante="fantasma" tamano="sm" disabled={pendiente} aria-pressed={e.activa} onClick={() => correr(() => encenderEvento(e.id, !e.activa))}>
                    {e.activa ? "Apagar" : "Encender"}
                  </Boton>
                </>
              )}
              {e.base ? null : (
                <Boton
                  variante="fantasma"
                  tamano="sm"
                  disabled={pendiente}
                  aria-label={`Borrar ${e.evento}`}
                  onClick={async () => {
                    if (await confirmar({ titulo: `¿Borrar «${e.evento}»?`, texto: "Deja de mandarse. Lo que Meta ya recibió se queda en Meta.", boton: "Borrar", peligro: true })) correr(() => borrarEvento(e.id));
                  }}
                >
                  <Icono nombre="Trash2" className="size-4" />
                </Boton>
              )}
            </div>
          </li>
        ))}
      </ul>
      <Boton icono="Plus" onClick={() => setCreando(true)}>
        Crear evento
      </Boton>
      {creando ? <NuevoEvento pasos={pasos} sugeridos={sugeridos} alCerrar={() => setCreando(false)} /> : null}
      {valor ? <EditarValor e={valor} alCerrar={() => setValor(null)} /> : null}
    </div>
  );
}

export function BotonReintentar() {
  const { pendiente, correr } = useAccion();
  return (
    <Boton tamano="sm" icono="RefreshCw" cargando={pendiente} onClick={() => correr(reintentarAhora)}>
      Reintentar ahora
    </Boton>
  );
}

/** La nota de Meta se pide solo al tocar el botón: es una consulta a Meta, no algo que se vea cada vez que se abre la pantalla. */
export function CalidadSegunMeta() {
  const [estado, setEstado] = useState<{ cargando?: boolean; error?: string; eventos?: CalidadEvento[] }>({});
  return (
    <div className="space-y-2">
      <Boton
        tamano="sm"
        icono="Gauge"
        cargando={estado.cargando}
        onClick={async () => {
          setEstado({ cargando: true });
          const r = await verCalidad();
          setEstado(r.ok ? { eventos: r.eventos } : { error: r.error });
        }}
      >
        Ver la nota que pone Meta
      </Boton>
      {estado.error ? <p className="text-sm text-rose-700">{estado.error}</p> : null}
      {estado.eventos ? (
        estado.eventos.length ? (
          <ul className="space-y-1 text-sm text-slate-700">
            {estado.eventos.map((e) => (
              <li key={e.evento}>
                {e.evento}: <strong className="font-semibold tabular-nums">{e.nota === null ? "sin nota todavía" : `${e.nota.toLocaleString("es-CO")} de 10`}</strong>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-slate-500">Meta todavía no tiene suficientes eventos de tu sitio para calificarlos.</p>
        )
      ) : null}
    </div>
  );
}
