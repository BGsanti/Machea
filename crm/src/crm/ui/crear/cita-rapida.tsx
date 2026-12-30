"use client";

import clsx from "clsx";
import Link from "next/link";
import { useEffect, useState } from "react";
import { avisar } from "@/ui/avisos";
import { claseInput, Etiqueta } from "@/ui/basicos";
import { Boton, clasesBoton } from "@/ui/boton";
import { Icono } from "@/ui/icono";
import { Modal } from "@/ui/modal";
import { IconoMarca } from "@/ui/marca-app";
import { enlaceRegistro } from "../../apps";
import { aHoraLocal, fechaLocal, proximaHoraDeCita } from "../../fechas";
import { enlaceWhatsApp } from "../../formato";
import { diaEnPalabras, duracionDe, DURACIONES, enlaceGoogleCalendar, HORAS, horaCorta, mensajeDeConfirmacion, seCruza, tiposDeCita, type Ocupado } from "../../seguimiento";
import { agendarCita, horasOcupadas, moverCita } from "../../servidor/seguimiento";
import type { CitaAgendada } from "../../servidor/seguimiento-datos";
import { BusquedaRegistro } from "../busqueda-registro";
import { AvisoError, ElegirDia, ElegirPersona, Ficha, Grupo, type Seleccion } from "./piezas";

export interface PedidoCita {
  /** El día y la hora que se tocaron en la agenda. */
  inicio?: Date;
  lead?: { id: string; nombre: string };
  /** Cambiar la hora de una cita que ya existe: solo se pregunta cuándo. */
  mover?: { id: string; asunto: string; minutos: number };
  alCerrar?: () => void;
}

type Hecha = Extract<CitaAgendada, { ok: true }>;

/**
 * Agendar en segundos: con quién (buscando o creándolo ahí mismo), qué día y a qué hora. Las horas ocupadas se ven antes de
 * elegir. Lo demás (lugar, nota, quién atiende) está plegado: casi nunca hace falta.
 */
export function CitaRapida({ pedido, deEmpresas, reparte, alCerrar }: { pedido: PedidoCita; deEmpresas: boolean; reparte: boolean; alCerrar: () => void }) {
  const tipos = tiposDeCita(deEmpresas);
  const [primera] = useState(() => aHoraLocal(pedido.inicio ?? proximaHoraDeCita(new Date())));
  const [quien, setQuien] = useState<Seleccion | null>(pedido.lead ? { tipo: "lead", ...pedido.lead } : null);
  const [interna, setInterna] = useState(false);
  const [asunto, setAsunto] = useState("");
  const [tipo, setTipo] = useState(tipos[0]!);
  const [dia, setDia] = useState(primera.slice(0, 10));
  const [hora, setHora] = useState(primera.slice(11, 16));
  const [minutos, setMinutos] = useState(pedido.mover?.minutos ?? duracionDe(tipos[0]!));
  const [mas, setMas] = useState(false);
  const [lugar, setLugar] = useState("");
  const [nota, setNota] = useState("");
  const [atiende, setAtiende] = useState<string | null>(null);
  const [ocupadas, setOcupadas] = useState<Ocupado[]>([]);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<Extract<CitaAgendada, { ok: false }> | null>(null);
  const [hecha, setHecha] = useState<Hecha | null>(null);

  useEffect(() => {
    let vigente = true;
    setOcupadas([]);
    horasOcupadas(dia, atiende)
      .then((r) => vigente && setOcupadas(r))
      .catch(() => undefined);
    return () => {
      vigente = false;
    };
  }, [dia, atiende]);

  const ahora = aHoraLocal(new Date());
  const cruza = (h: string) => seCruza(ocupadas, `${dia}T${h}`, minutos);
  const listo = Boolean(pedido.mover || (interna ? asunto.trim() : quien && (quien.tipo !== "nuevo" || quien.nombre.trim()))) && Boolean(hora);

  const guardar = async (aunqueSeCruce = false, con: Seleccion | null = quien) => {
    setOcupado(true);
    setError(null);
    const sinRed = { ok: false as const, mensaje: "No hay conexión. Inténtalo de nuevo." };
    const inicio = `${dia}T${hora}`;
    if (pedido.mover) {
      const r = await moverCita(pedido.mover.id, inicio, minutos, aunqueSeCruce).catch(() => ({ ...sinRed, cruce: false }));
      setOcupado(false);
      if (!r.ok) return setError({ ok: false, mensaje: r.mensaje ?? "No se pudo cambiar.", cruce: r.cruce });
      avisar(r.mensaje ?? "Cita cambiada.");
      return alCerrar();
    }
    const r = await agendarCita({
      quien: interna || !con ? null : con.tipo === "nuevo" ? { tipo: "nuevo", nombre: con.nombre, telefono: con.telefono, empresa: con.empresa } : { tipo: con.tipo, id: con.id },
      inicio,
      minutos,
      tipo: interna ? asunto : tipo,
      lugar,
      nota,
      atiendeId: atiende,
      aunqueSeCruce,
    }).catch((): CitaAgendada => sinRed);
    setOcupado(false);
    if (r.ok) setHecha(r);
    else setError(r);
  };

  if (hecha) return <CitaLista cita={hecha} tipo={interna ? "Cita" : tipo} lugar={lugar} alCerrar={alCerrar} />;

  return (
    <Modal
      abierto
      alCerrar={alCerrar}
      titulo={pedido.mover ? "Cambiar la hora" : "Nueva cita"}
      ancho="cita"
      pie={
        <>
          <p className="mr-auto self-center text-sm text-slate-600 first-letter:uppercase max-sm:w-full" aria-live="polite">
            {hora ? `${diaEnPalabras(dia, fechaLocal())}, ${horaCorta(hora)} · ${minutos} min` : "Elige la hora"}
          </p>
          <Boton onClick={alCerrar}>Cancelar</Boton>
          <Boton variante="primario" icono="CalendarCheck" disabled={!listo} cargando={ocupado} onClick={() => void guardar()}>
            {pedido.mover ? "Guardar" : "Agendar"}
          </Boton>
        </>
      }
    >
      <div className="space-y-5">
        {pedido.mover ? (
          <p className="text-sm font-medium text-slate-800">{pedido.mover.asunto}</p>
        ) : (
          <>
            <Grupo
              titulo={interna ? "De qué es" : "Con quién"}
              extra={
                pedido.lead ? null : (
                  <button type="button" onClick={() => setInterna(!interna)} className="text-xs font-medium text-slate-500 hover:text-slate-800 hover:underline">
                    {interna ? "Es con un lead" : "Es una reunión interna"}
                  </button>
                )
              }
            >
              {interna ? (
                <input autoFocus value={asunto} onChange={(e) => setAsunto(e.target.value)} maxLength={120} placeholder="Reunión del equipo" aria-label="De qué es la cita" className={claseInput} />
              ) : (
                <ElegirPersona elegida={quien} alElegir={(q) => { setQuien(q); setError(null); }} deEmpresas={deEmpresas} error={error} />
              )}
            </Grupo>
            {interna ? null : (
              <Grupo titulo="Qué es">
                <div className="flex flex-wrap gap-1.5">
                  {tipos.map((t) => (
                    <Ficha key={t} elegida={t === tipo} onClick={() => { setTipo(t); setMinutos(duracionDe(t)); }}>
                      {t}
                    </Ficha>
                  ))}
                </div>
              </Grupo>
            )}
          </>
        )}

        <Grupo titulo="Día">
          <ElegirDia dia={dia} alElegir={(d) => { setDia(d); setError(null); }} />
        </Grupo>

        <Grupo
          titulo="Hora"
          extra={
            <label className="flex items-center gap-1.5 text-xs text-slate-600">
              Dura
              <select value={minutos} onChange={(e) => setMinutos(Number(e.target.value))} className="rounded-md border border-slate-200 bg-white px-1.5 py-1 text-xs font-medium text-slate-800">
                {[...new Set([...DURACIONES, minutos])].sort((a, b) => a - b).map((m) => (
                  <option key={m} value={m}>
                    {m} min
                  </option>
                ))}
              </select>
            </label>
          }
        >
          {([["Mañana", HORAS.filter((h) => h < "12:00")], ["Tarde", HORAS.filter((h) => h >= "12:00")]] as const).map(([titulo, horas]) => (
            <div key={titulo} className="mb-2 flex gap-3">
              <p className="w-12 shrink-0 pt-2 text-xs text-slate-500">{titulo}</p>
              <div className="grid flex-1 grid-cols-4 gap-1.5 sm:grid-cols-8 sm:gap-1">
                {horas.map((h) => {
                  const lleno = cruza(h);
                  return (
                    <Ficha
                      key={h}
                      elegida={h === hora}
                      disabled={`${dia}T${h}` < ahora}
                      onClick={() => { setHora(h); setError(null); }}
                      title={lleno ? "Ya hay otra cita a esa hora" : undefined}
                      aria-label={`${horaCorta(h)}${lleno ? ", ocupada" : ""}`}
                      className={clsx("h-8 px-0 text-[13px]", lleno && h !== hora && "border-dashed bg-slate-50 text-slate-400 line-through")}
                    >
                      {horaCorta(h).split(" ")[0]}
                    </Ficha>
                  );
                })}
              </div>
            </div>
          ))}
          <label className="flex items-center gap-3 text-xs text-slate-500">
            <span className="w-12 shrink-0">Exacta</span>
            <input type="time" value={hora} onChange={(e) => { setHora(e.target.value); setError(null); }} className="h-8 rounded-[10px] border border-slate-200 bg-white px-2.5 text-sm text-slate-800 focus:border-marca-600 focus:outline-none" />
          </label>
        </Grupo>

        {pedido.mover ? null : mas ? (
          <div className="animate-aparecer grid gap-3 sm:grid-cols-2">
            <div className={reparte ? undefined : "sm:col-span-2"}>
              <Etiqueta htmlFor="cita-lugar">Lugar o enlace</Etiqueta>
              <input id="cita-lugar" value={lugar} onChange={(e) => setLugar(e.target.value)} maxLength={200} placeholder={deEmpresas ? "Google Meet, Zoom, oficina…" : "Sala de ventas, enlace…"} className={claseInput} />
            </div>
            {reparte ? (
              <div>
                <Etiqueta>La atiende</Etiqueta>
                <BusquedaRegistro nombre="atiende" objeto="usuarios" alSeleccionar={(o) => setAtiende(o?.id ?? null)} />
              </div>
            ) : null}
            <div className="sm:col-span-2">
              <Etiqueta htmlFor="cita-nota">Nota</Etiqueta>
              <textarea id="cita-nota" value={nota} onChange={(e) => setNota(e.target.value)} rows={2} maxLength={2000} className={claseInput} />
            </div>
          </div>
        ) : (
          <button type="button" onClick={() => setMas(true)} className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900">
            <Icono nombre="Plus" className="size-4" /> Lugar{reparte ? ", nota o quién la atiende" : " o nota"}
          </button>
        )}

        {error ? (
          <AvisoError>
            <span className="min-w-0 flex-1 basis-52">{error.mensaje}</span>
            {error.cruce ? (
              <Boton tamano="sm" onClick={() => void guardar(true)}>
                Agendar igual
              </Boton>
            ) : error.existe ? (
              <Boton
                tamano="sm"
                onClick={() => {
                  const l: Seleccion = { tipo: "lead", id: error.existe!.id, nombre: error.existe!.nombre };
                  setQuien(l);
                  void guardar(false, l);
                }}
              >
                Agendar con ese lead
              </Boton>
            ) : null}
          </AvisoError>
        ) : null}
      </div>
    </Modal>
  );
}

/** La cita ya quedó: lo que suele seguir es confirmársela a la persona y tenerla en el calendario propio. */
function CitaLista({ cita, tipo, lugar, alCerrar }: { cita: Hecha; tipo: string; lugar: string; alCerrar: () => void }) {
  const local = aHoraLocal(new Date(cita.inicio));
  const whatsapp = cita.nombre ? enlaceWhatsApp(cita.telefono, mensajeDeConfirmacion(cita.nombre, tipo, cita.inicio, lugar.trim() || null)) : null;
  return (
    <Modal abierto alCerrar={alCerrar} titulo="Cita agendada" ancho="sm">
      <div className="text-center">
        <span className="animate-sello mx-auto inline-flex size-14 items-center justify-center rounded-full bg-si text-si-sobre">
          <Icono nombre="CalendarCheck" className="size-7" />
        </span>
        <p className="mt-4 text-base font-semibold text-slate-800">{cita.asunto}</p>
        <p className="mt-0.5 text-sm text-slate-600">
          {diaEnPalabras(local.slice(0, 10), fechaLocal())}, {horaCorta(local.slice(11))}
        </p>
      </div>
      <div className="mt-5 grid gap-2">
        {whatsapp ? (
          <a href={whatsapp} target="_blank" rel="noopener noreferrer" className={clasesBoton("secundario", "md", "h-10")}>
            <IconoMarca marca="whatsapp" className="size-4" /> Confirmarle por WhatsApp
          </a>
        ) : null}
        <a href={enlaceGoogleCalendar({ ...cita, lugar: lugar.trim() || null })} target="_blank" rel="noopener noreferrer" className={clasesBoton("secundario", "md", "h-10")}>
          <Icono nombre="CalendarPlus" /> Agregar a Google Calendar
        </a>
        <Boton variante="primario" className="h-10" onClick={alCerrar} data-foco>
          Listo
        </Boton>
        {cita.leadId ? (
          <Link href={enlaceRegistro("candidatos", cita.leadId)} onClick={alCerrar} className="py-1 text-center text-xs font-medium text-slate-500 hover:text-slate-800 hover:underline">
            Abrir la ficha de {cita.nombre}
          </Link>
        ) : null}
      </div>
    </Modal>
  );
}
