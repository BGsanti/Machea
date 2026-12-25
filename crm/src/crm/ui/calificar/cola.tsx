"use client";

import clsx from "clsx";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { avisar } from "@/ui/avisos";
import { EnlaceBoton } from "@/ui/boton";
import { Icono } from "@/ui/icono";
import { enlaceRegistro } from "../../apps";
import { COLAS, haceCuanto, MOTIVOS, PLAZOS, sugerirDecision, type Cola, type Decision } from "../../calificacion";
import { formatoCita, formatoNumero } from "../../formato";
import type { LeadPorCalificar } from "../../servidor/calificacion-datos";
import { deshacerCalificacion, calificarLead, masPorCalificar, type ExtraDecision, type ResultadoCalificar } from "../../servidor/calificar";
import { AccionesContacto } from "../acciones-contacto";
import { AvatarLead, InsigniaEstado, InsigniaTemperatura } from "../insignias-lead";
import { useCalificar } from "./contexto";
import { AgendarBoton, OpcionesCalificar, Tecla, type Paso } from "./opciones";

interface Hecha {
  lead: LeadPorCalificar;
  decision: Decision;
  guardado: Promise<ResultadoCalificar>;
}

const RESUMEN: Record<Decision, string> = { si: "calificó", no: "no califica", seguimiento: "queda para más adelante", no_contesto: "no contestó, vuelve mañana" };

/**
 * «Calificar leads»: la fila de leads por decidir, uno a la vez. La decisión se guarda por detrás y la pantalla pasa al
 * siguiente de inmediato; la última siempre se puede deshacer. Teclas: 1 a 4 responden, → salta y Z deshace.
 */
export function ColaCalificar({ cola, cuentas, iniciales, ahora }: { cola: Cola; cuentas: Record<Cola, number>; iniciales: LeadPorCalificar[]; ahora: string }) {
  const { agendar } = useCalificar();
  const [fila, setFila] = useState(iniciales);
  const [hechas, setHechas] = useState<Hecha[]>([]);
  const [paso, setPaso] = useState<Paso>("decidir");
  const [nota, setNota] = useState("");
  const [saltados, setSaltados] = useState(0);
  const [buscando, setBuscando] = useState(false);
  const [fin, setFin] = useState(iniciales.length < 8);
  // Una decisión nunca se adelanta a un «Deshacer» que va en camino: si no, el servidor las recibiría al revés.
  const enCamino = useRef<Promise<unknown>>(Promise.resolve());
  const vistos = useRef(new Set(iniciales.map((l) => l.id)));
  // El total con el que empezó la tanda: así el avance no salta cuando entra un lead nuevo mientras se trabaja.
  const [total] = useState(Math.max(cuentas[cola], iniciales.length));

  const lead = fila[0];
  const ultima = hechas.at(-1);
  const van = hechas.length + saltados;
  const faltan = Math.max(total - van, fila.length);
  const cuenta = (d: Decision) => hechas.filter((h) => h.decision === d).length;

  // Trae los siguientes antes de que se acaben, para que nunca haya que esperar.
  useEffect(() => {
    if (fin || buscando || fila.length > 3) return;
    setBuscando(true);
    masPorCalificar(cola, [...vistos.current])
      .then((mas) => {
        const nuevos = mas.filter((l) => !vistos.current.has(l.id));
        for (const l of nuevos) vistos.current.add(l.id);
        if (nuevos.length === 0) setFin(true);
        setFila((f) => [...f, ...nuevos]);
      })
      .catch(() => {
        setFin(true);
        avisar("No se pudieron traer más leads. Recarga la página para seguir.", "error");
      })
      .finally(() => setBuscando(false));
  }, [fila.length, fin, buscando, cola]);

  const avanzar = () => {
    setFila((f) => f.slice(1));
    setPaso("decidir");
    setNota("");
  };
  const decidir = (decision: Decision, extra?: ExtraDecision) => {
    if (!lead) return;
    const guardado = enCamino.current.then(() => calificarLead(lead.id, decision, { ...extra, nota })).catch((): ResultadoCalificar => ({ ok: false, mensaje: "No hay conexión." }));
    const hecha = { lead, decision, guardado };
    setHechas((h) => [...h, hecha]);
    avanzar();
    void guardado.then((r) => {
      if (r.ok) return;
      // No se guardó: el lead vuelve a la fila en vez de perderse en silencio.
      setHechas((h) => h.filter((x) => x !== hecha));
      setFila((f) => [lead, ...f]);
      avisar(`No se guardó lo de ${lead.nombre}. ${r.mensaje ?? ""}`, "error");
    });
  };
  const saltar = () => {
    if (!lead) return;
    setSaltados((n) => n + 1);
    avanzar();
  };
  const deshacer = () => {
    const h = hechas.at(-1);
    if (!h) return;
    setHechas((x) => x.filter((y) => y !== h));
    setFila((f) => [h.lead, ...f]);
    setPaso("decidir");
    enCamino.current = h.guardado
      .then(async (r) => {
        const d = r.deshacer ? await deshacerCalificacion(r.deshacer) : null;
        if (d && !d.ok) avisar(d.mensaje ?? "No se pudo deshacer.", "error");
      })
      .catch(() => avisar("No se pudo deshacer. Revisa tu conexión.", "error"));
  };

  // Los atajos leen siempre la versión más nueva de las funciones, sin volver a registrarse en cada decisión.
  const alTeclear = useRef<(e: KeyboardEvent) => void>(() => undefined);
  useEffect(() => {
    alTeclear.current = (e) => {
      const o = e.target as HTMLElement | null;
      if (e.metaKey || e.ctrlKey || e.altKey || e.repeat || o?.closest("input,textarea,select,[contenteditable=true]") || document.querySelector("[role=dialog]")) return;
      const n = Number(e.key);
      let hecho = true;
      if (e.key.toLowerCase() === "z") deshacer();
      else if (!lead) hecho = false;
      else if (e.key === "Escape" && paso !== "decidir") setPaso("decidir");
      else if (e.key === "ArrowRight") saltar();
      else if (paso === "no" && MOTIVOS[n - 1]) decidir("no", { motivo: MOTIVOS[n - 1]!.valor });
      else if (paso === "luego" && PLAZOS[n - 1]) decidir("seguimiento", { dias: PLAZOS[n - 1]!.dias });
      else if (paso === "decidir" && n === 1) decidir("si");
      else if (paso === "decidir" && n === 2) setPaso("no");
      else if (paso === "decidir" && n === 3) setPaso("luego");
      else if (paso === "decidir" && n === 4) decidir("no_contesto");
      else hecho = false;
      if (hecho) e.preventDefault();
    };
  });
  useEffect(() => {
    const f = (e: KeyboardEvent) => alTeclear.current(e);
    window.addEventListener("keydown", f);
    return () => window.removeEventListener("keydown", f);
  }, []);

  return (
    <div className="mx-auto flex min-h-full max-w-4xl flex-col gap-4 px-4 py-4 sm:py-5 lg:px-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-800">Calificar leads</h1>
          <p className="mt-1 text-sm text-slate-500 max-sm:hidden">Mira lo que se sabe, llama si hace falta y decide. Al responder, pasa solo al siguiente.</p>
        </div>
        <nav aria-label="Qué leads" className="sin-barra flex max-w-full gap-1 overflow-x-auto rounded-full bg-slate-100 p-1">
          {COLAS.map((c) => (
            <Link
              key={c.id}
              href={c.id === "todos" ? "/calificar" : `/calificar?cola=${c.id}`}
              aria-current={c.id === cola ? "true" : undefined}
              className={clsx("inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors duration-150", c.id === cola ? "bg-white text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900")}
            >
              {c.etiqueta}
              <span className="tabular-nums text-slate-500">{formatoNumero(cuentas[c.id])}</span>
            </Link>
          ))}
        </nav>
      </header>

      {total > 0 ? (
        <div>
          <div className="flex items-center justify-between gap-3 text-xs text-slate-500">
            <span className="tabular-nums">
              {lead ? (
                <>
                  Lead <strong className="font-semibold text-slate-800">{van + 1}</strong> de {formatoNumero(van + faltan)}
                </>
              ) : (
                "Terminaste"
              )}
            </span>
            <span className="flex items-center gap-3 tabular-nums">
              {cuenta("si") > 0 ? (
                <span className="inline-flex items-center gap-1 font-medium text-si-texto">
                  <Icono nombre="BadgeCheck" className="size-3.5" /> {cuenta("si")} calificado{cuenta("si") === 1 ? "" : "s"}
                </span>
              ) : null}
              {lead ? (
                <button type="button" onClick={saltar} className="inline-flex items-center gap-1.5 rounded-md px-1.5 py-0.5 font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900">
                  Saltar <Icono nombre="SkipForward" className="size-3.5" /> <Tecla>→</Tecla>
                </button>
              ) : null}
            </span>
          </div>
          <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-slate-200" role="progressbar" aria-label="Avance" aria-valuemin={0} aria-valuemax={van + faltan} aria-valuenow={van}>
            <div className="h-full rounded-full bg-si transition-[width] duration-300" style={{ width: `${(van / Math.max(1, van + faltan)) * 100}%` }} />
          </div>
        </div>
      ) : null}

      {/* Lo que se acaba de decidir: queda a la vista, con el siguiente paso y la forma de echarse atrás. */}
      {ultima ? (
        <div
          key={`${ultima.lead.id}-${hechas.length}`}
          role="status"
          className={clsx("animate-bajar flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border px-4 py-2.5 text-sm", ultima.decision === "si" ? "border-si-borde bg-si-suave text-si-texto" : "border-slate-200 bg-white text-slate-600")}
        >
          <Icono nombre={ultima.decision === "si" ? "BadgeCheck" : ultima.decision === "no" ? "Ban" : ultima.decision === "seguimiento" ? "Clock" : "PhoneOff"} className={clsx("size-5 shrink-0", ultima.decision === "si" && "animate-sello")} />
          <p className="min-w-0 flex-1">
            <Link href={enlaceRegistro("candidatos", ultima.lead.id)} className="font-semibold hover:underline">
              {ultima.lead.nombre}
            </Link>{" "}
            {RESUMEN[ultima.decision]}.
          </p>
          {ultima.decision === "si" && !ultima.lead.cita ? <AgendarBoton lead={ultima.lead} /> : null}
          <button type="button" onClick={deshacer} className="inline-flex h-8 items-center gap-1.5 rounded-[10px] px-2 text-xs font-medium hover:bg-slate-500/10">
            <Icono nombre="Undo2" className="size-3.5" /> Deshacer <Tecla>Z</Tecla>
          </button>
        </div>
      ) : null}

      {lead ? (
        <article key={lead.id} aria-label={lead.nombre} className="animate-entra-lado flex flex-col rounded-2xl border border-slate-200 bg-white shadow-sm">
          <FichaParaDecidir lead={lead} ahora={ahora} />
          <div className="sticky bottom-0 rounded-b-2xl border-t border-slate-200 bg-white px-5 py-4 shadow-[0_-8px_24px_-18px_rgb(0_0_0/0.35)]">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-semibold text-slate-800">¿{lead.nombre.split(" ")[0]} califica?</p>
              <label className="min-w-0 flex-1 basis-40 sm:max-w-sm">
                <span className="sr-only">Nota sobre {lead.nombre}</span>
                <input
                  value={nota}
                  onChange={(e) => setNota(e.target.value)}
                  maxLength={500}
                  placeholder="Nota (opcional): qué te dijo…"
                  className="h-8 w-full rounded-[10px] border border-slate-200 bg-slate-50 px-3 text-xs text-slate-800 placeholder:text-slate-500 focus:border-marca-600 focus:bg-white focus:outline-none"
                />
              </label>
            </div>
            <OpcionesCalificar enFila teclas paso={paso} alCambiarPaso={setPaso} alDecidir={decidir} sugerencia={sugerirDecision({ valoracion: lead.valoracion, cita: Boolean(lead.cita), intentosSinRespuesta: lead.intentos })} />
          </div>
        </article>
      ) : buscando && !fin ? (
        <p className="py-16 text-center text-sm text-slate-500">Trayendo los siguientes…</p>
      ) : (
        <Final hechas={hechas} saltados={saltados} cola={cola} pendientes={cuentas.todos} agendar={agendar} />
      )}
    </div>
  );
}

function FichaParaDecidir({ lead, ahora }: { lead: LeadPorCalificar; ahora: string }) {
  const llego = [haceCuanto(lead.creadoEn, ahora), lead.canal ? `por ${lead.canal}` : null].filter(Boolean).join(" ");
  const nada = !lead.interes && !lead.llamada && !lead.respuestas.length && !lead.notas && !lead.compania;
  return (
    <div className="space-y-5 px-5 py-5">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <AvatarLead nombre={lead.nombre} estado={lead.estado} tamano="lg" />
        <div className="min-w-0 flex-1 sm:basis-56">
          <h2 className="text-xl font-semibold text-slate-800">
            <Link href={enlaceRegistro("candidatos", lead.id)} className="hover:text-marca-700" title="Abrir la ficha completa">
              {lead.nombre}
            </Link>
          </h2>
          <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-slate-500">
            <InsigniaTemperatura valor={lead.valoracion} />
            <InsigniaEstado estado={lead.estado} />
            <span>Llegó {llego}</span>
            {lead.asesor ? <span>Asesor: {lead.asesor}</span> : null}
          </p>
        </div>
        <div className="flex flex-col items-end gap-1 max-sm:w-full max-sm:flex-row-reverse max-sm:items-center max-sm:justify-end max-sm:gap-3">
          <AccionesContacto telefono={lead.telefono} nombre={lead.nombre} tamano="md" />
          <span className="text-xs whitespace-nowrap text-slate-500 tabular-nums">{lead.telefono ?? lead.email ?? "Sin teléfono"}</span>
        </div>
      </div>

      {lead.cita || lead.intentos > 0 ? (
        <div className="flex flex-wrap gap-2 text-sm">
          {lead.cita ? (
            <span className="inline-flex items-center gap-1.5 rounded-lg bg-si-suave px-3 py-1.5 font-medium text-si-texto">
              <Icono nombre="CalendarCheck" className="size-4" /> Tiene cita: {formatoCita(lead.cita.inicio)}
            </span>
          ) : null}
          {lead.intentos > 0 ? (
            <span className="inline-flex items-center gap-1.5 rounded-lg bg-amber-50 px-3 py-1.5 font-medium text-amber-800">
              <Icono nombre="PhoneOff" className="size-4" /> No ha contestado {lead.intentos} {lead.intentos === 1 ? "vez" : "veces"}
            </span>
          ) : null}
        </div>
      ) : null}

      {lead.interes || lead.compania ? (
        <dl className="grid gap-4 sm:grid-cols-2">
          {lead.interes ? <Dato titulo="Qué busca" valor={lead.interes} /> : null}
          {lead.compania ? <Dato titulo="Empresa" valor={lead.compania} /> : null}
        </dl>
      ) : null}

      {lead.llamada ? (
        <section aria-label={`Lo que habló con ${lead.llamada.agente}`} className="rounded-xl bg-slate-50 p-4 text-sm">
          <h3 className="flex items-center gap-1.5 text-xs font-semibold text-slate-600">
            <Icono nombre="PhoneCall" className="size-3.5" /> Lo que habló con {lead.llamada.agente} · {haceCuanto(lead.llamada.fecha, ahora)}
          </h3>
          {lead.llamada.resumen.map((r, i) => (
            <p key={i} className="mt-2 text-slate-800">
              {r}
            </p>
          ))}
          {lead.llamada.objecion ? (
            <p className="mt-2 text-slate-600">
              <strong className="font-medium text-slate-800">Su duda:</strong> {lead.llamada.objecion}
            </p>
          ) : null}
          {lead.llamada.recomendacion ? (
            <p className="mt-2 text-slate-600">
              <strong className="font-medium text-slate-800">Qué hacer:</strong> {lead.llamada.recomendacion}
            </p>
          ) : null}
        </section>
      ) : null}

      {lead.respuestas.length ? (
        <section aria-label="Lo que contestó en el formulario">
          <h3 className="text-xs font-semibold text-slate-600">Lo que contestó en el formulario</h3>
          <dl className="mt-2 grid gap-x-8 sm:grid-cols-2">
            {lead.respuestas.map((r, i) => (
              <div key={i} className="border-b border-slate-100 py-2">
                <dt className="text-xs text-slate-500">{r.etiqueta}</dt>
                <dd className="text-sm font-medium whitespace-pre-line text-slate-800">{r.valor}</dd>
              </div>
            ))}
          </dl>
        </section>
      ) : null}

      {lead.notas ? <Dato titulo="Notas" valor={lead.notas} /> : null}

      {nada ? (
        <p className="rounded-xl border border-dashed border-slate-300 px-4 py-6 text-center text-sm text-slate-500">
          Todavía no sabemos qué busca. {lead.telefono ? "Llámalo o escríbele y luego responde aquí abajo." : "Tampoco dejó teléfono."}
        </p>
      ) : null}
    </div>
  );
}

function Dato({ titulo, valor }: { titulo: string; valor: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs font-semibold text-slate-600">{titulo}</dt>
      <dd className="mt-1 text-base break-words whitespace-pre-line text-slate-800">{valor}</dd>
    </div>
  );
}

function Final({ hechas, saltados, cola, pendientes, agendar }: { hechas: Hecha[]; saltados: number; cola: Cola; pendientes: number; agendar: ReturnType<typeof useCalificar>["agendar"] }) {
  const si = hechas.filter((h) => h.decision === "si");
  const sinCita = si.filter((h) => !h.lead.cita);
  const n = (d: Decision) => hechas.filter((h) => h.decision === d).length;
  return (
    <section className="animate-escalar rounded-2xl border border-slate-200 bg-white px-6 py-10 text-center shadow-sm">
      <span className="mx-auto inline-flex size-14 items-center justify-center rounded-full bg-si-suave text-si-texto">
        <Icono nombre="BadgeCheck" className="animate-sello size-7" />
      </span>
      <h2 className="mt-4 text-xl font-semibold text-slate-800">{hechas.length ? `Revisaste ${hechas.length} lead${hechas.length === 1 ? "" : "s"}` : "No hay leads por calificar aquí"}</h2>
      {hechas.length ? (
        <p className="mt-1 text-sm text-slate-500">
          {[`${si.length} calificado${si.length === 1 ? "" : "s"}`, `${n("no")} no califica${n("no") === 1 ? "" : "n"}`, n("seguimiento") + n("no_contesto") ? `${n("seguimiento") + n("no_contesto")} para después` : null, saltados ? `${saltados} saltado${saltados === 1 ? "" : "s"}` : null]
            .filter(Boolean)
            .join(" · ")}
        </p>
      ) : (
        <p className="mx-auto mt-1 max-w-md text-sm text-slate-500">Cuando llegue uno nuevo, o toque retomar uno que dejaste para después, aparece aquí.</p>
      )}
      {sinCita.length ? (
        <div className="mx-auto mt-6 max-w-md text-left">
          <h3 className="text-sm font-semibold text-slate-800">Siguiente paso: ponles cita</h3>
          <ul className="mt-2 divide-y divide-slate-100 rounded-xl border border-slate-200">
            {sinCita.map((h) => (
              <li key={h.lead.id} className="flex items-center gap-3 px-3 py-2.5">
                <AvatarLead nombre={h.lead.nombre} estado="calificado" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium text-slate-800">{h.lead.nombre}</span>
                  {h.lead.interes ? <span className="block truncate text-xs text-slate-500">{h.lead.interes}</span> : null}
                </span>
                <button type="button" onClick={() => agendar(h.lead)} className="inline-flex h-8 items-center gap-1.5 rounded-[10px] bg-si px-2.5 text-xs font-semibold text-si-sobre hover:bg-si-fuerte">
                  <Icono nombre="CalendarPlus" className="size-3.5" /> Agendar cita
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <div className="mt-6 flex flex-wrap justify-center gap-2">
        {cola !== "todos" && pendientes > 0 ? (
          <EnlaceBoton href="/calificar" variante="primario">
            Seguir con los demás
          </EnlaceBoton>
        ) : null}
        <EnlaceBoton href="/ventas/o/candidatos?vista=calificados" icono="BadgeCheck">
          Ver los calificados
        </EnlaceBoton>
        <EnlaceBoton href="/inicio">Ir al inicio</EnlaceBoton>
      </div>
    </section>
  );
}
