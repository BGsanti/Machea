"use client";

import clsx from "clsx";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Boton, clasesBoton } from "@/ui/boton";
import { Icono, IconoObjeto } from "@/ui/icono";
import { rangoDeHoras, repartirCarriles } from "../agenda";
import { aHoraLocal, desdeHoraLocal, diaSemana, sumarDias, ZONA_HORARIA } from "../fechas";
import { FormularioRegistro } from "../ui/formulario-registro";

export interface EventoCalendario {
  id: string;
  asunto: string;
  inicio: string;
  fin: string;
  todoElDia: boolean;
  ubicacion: string | null;
  privado: boolean;
  /** De qué lead es la cita (null en una reunión interna o en una privada de otra persona). */
  lead: { nombre: string; href: string } | null;
}

/** Lo que dice una cita en el calendario: de quién es y qué es. Una privada de otra persona solo dice «Ocupado». */
const rotulo = (e: Pick<EventoCalendario, "asunto" | "privado" | "lead">) => (e.privado ? "Ocupado" : e.lead ? `${e.lead.nombre} · ${e.asunto}` : e.asunto);

const JORNADA: [number, number] = [7, 21];
const ALTO_HORA = 48;
/** Una cita: tinte suave de la marca, para que se lea el texto y no compita con «Nueva cita». */
const CITA = "border-marca-500 bg-marca-50 text-slate-800 hover:bg-marca-100";
const nombresDia = ["dom.", "lun.", "mar.", "mié.", "jue.", "vie.", "sáb."];

/** Minutos desde la medianoche de una hora "AAAA-MM-DDTHH:mm". */
const minutos = (local: string) => Number(local.slice(11, 13)) * 60 + Number(local.slice(14, 16));
/** Las horas como se dicen aquí y en el resto del CRM: «3:30 p. m.», no «15:30». */
const hora = (local: string) => {
  const h = Number(local.slice(11, 13));
  return `${h % 12 || 12}:${local.slice(14, 16)} ${h < 12 ? "a. m." : "p. m."}`;
};
const formatoTitulo = (fecha: string, opciones: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("es-CO", { ...opciones, timeZone: "UTC" }).format(new Date(`${fecha}T12:00:00Z`));

export function CalendarioCliente({
  app,
  vista,
  fecha,
  desde,
  dias,
  anterior,
  siguiente,
  hoy,
  todos,
  eventos,
}: {
  app: string;
  vista: "agenda" | "dia" | "semana" | "mes";
  fecha: string;
  desde: string;
  dias: number;
  anterior: string;
  siguiente: string;
  hoy: string;
  todos: boolean;
  eventos: EventoCalendario[];
}) {
  const router = useRouter();
  const [nuevo, setNuevo] = useState<Date | null>(null);
  const [ahoraLocal, setAhoraLocal] = useState<string | null>(null);   // se fija al montar para no desajustar la hidratación
  const cuadricula = useRef<HTMLDivElement>(null);
  const base = `/${app}/p/calendario`;
  const url = (cambios: Record<string, string | null>) => {
    const p = new URLSearchParams({ vista, fecha, ...(todos ? { todos: "1" } : {}) });
    for (const [k, v] of Object.entries(cambios)) {
      if (v === null) p.delete(k);
      else p.set(k, v);
    }
    return `${base}?${p.toString()}`;
  };
  // En el celular, siete columnas no se leen: si nadie eligió una vista, abre en «Lista».
  useEffect(() => {
    if (window.innerWidth < 640 && !new URLSearchParams(window.location.search).has("vista")) router.replace(url({ vista: "agenda" }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const listaDias = Array.from({ length: dias }, (_, i) => sumarDias(desde, i));
  // Inicio y fin de cada evento en la zona del negocio.
  const locales = eventos.map((e) => ({ ...e, ini: aHoraLocal(new Date(e.inicio)), fin: aHoraLocal(new Date(e.fin)) }));
  const delDia = (dia: string) =>
    locales.filter((e) => {
      // Un evento que termina justo a medianoche no ocupa el día siguiente.
      const ultimoDia = e.fin.slice(11) === "00:00" && e.fin > e.ini ? sumarDias(e.fin.slice(0, 10), -1) : e.fin.slice(0, 10);
      return e.ini.slice(0, 10) <= dia && dia <= ultimoDia;
    });
  // Un evento que empezó otro día arranca a medianoche; si termina otro día, ocupa hasta el final.
  const franja = (e: (typeof locales)[number], dia: string) => {
    const inicio = e.ini.slice(0, 10) === dia ? minutos(e.ini) : 0;
    // Al menos media hora: una cita sin duración también se tiene que poder leer y tocar.
    return { id: e.id, inicio, fin: Math.min(24 * 60, Math.max(inicio + 30, e.fin.slice(0, 10) === dia ? minutos(e.fin) : 24 * 60)) };
  };
  const conHora = (dia: string) => delDia(dia).filter((e) => !e.todoElDia);
  const [HORA_INICIO, HORA_FIN] = vista === "semana" || vista === "dia" ? rangoDeHoras(listaDias.flatMap((d) => conHora(d).map((e) => franja(e, d))), JORNADA) : JORNADA;
  // La línea de «ahora» se mueve cada minuto; al abrir, la cuadrícula baja a la hora actual (como el Planner de ClickUp).
  useEffect(() => {
    const poner = () => setAhoraLocal(aHoraLocal(new Date()));
    poner();
    const t = setInterval(poner, 60_000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    if (vista === "semana" || vista === "dia") {
      const h = Number(aHoraLocal(new Date()).slice(11, 13));
      cuadricula.current?.scrollTo({ top: Math.max(0, (h - 2 - HORA_INICIO) * ALTO_HORA) });
    }
  }, [vista, fecha, HORA_INICIO]);
  // Atajos: A agenda, D día, S semana, M mes, T hoy, N nuevo, ← → anterior y siguiente. No actúan al escribir en un campo.
  useEffect(() => {
    const alTeclear = (ev: KeyboardEvent) => {
      const el = ev.target as HTMLElement | null;
      if (ev.metaKey || ev.ctrlKey || ev.altKey || nuevo || (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)))) return;
      const tecla = ev.key.toLowerCase();
      const destino: Record<string, string> = {
        a: url({ vista: "agenda" }),
        d: url({ vista: "dia" }),
        s: url({ vista: "semana" }),
        m: url({ vista: "mes" }),
        t: url({ fecha: hoy }),
        arrowleft: url({ fecha: anterior }),
        arrowright: url({ fecha: siguiente }),
      };
      if (tecla === "n") {
        ev.preventDefault();
        setNuevo(desdeHoraLocal(`${fecha}T${String(Math.min(Math.max(Number(aHoraLocal(new Date()).slice(11, 13)) + 1, HORA_INICIO), HORA_FIN - 1)).padStart(2, "0")}:00`));
      } else if (destino[tecla]) {
        ev.preventDefault();
        router.push(destino[tecla]!);
      }
    };
    window.addEventListener("keydown", alTeclear);
    return () => window.removeEventListener("keydown", alTeclear);
  });
  const titulo =
    vista === "mes"
      ? formatoTitulo(fecha, { month: "long", year: "numeric" })
      : vista === "dia"
        ? formatoTitulo(fecha, { weekday: "long", day: "numeric", month: "long", year: "numeric" })
        : `${formatoTitulo(listaDias[0]!, { day: "numeric", month: "short" })} – ${formatoTitulo(listaDias[dias - 1]!, { day: "numeric", month: "short", year: "numeric" })}`;

  const crearEn = (dia: string, h: number) => setNuevo(desdeHoraLocal(`${dia}T${String(h).padStart(2, "0")}:00`));

  return (
    <div className="flex flex-col rounded-xl border border-slate-200 bg-white shadow-sm">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3">
        <div className="flex items-center gap-3">
          <IconoObjeto icono="CalendarDays" color="bg-marca-500" tamano="lg" />
          <div>
            <p className="text-xs text-slate-500">Agenda</p>
            <h1 className="text-xl font-semibold text-slate-800 first-letter:uppercase">{titulo}</h1>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex">
            <Link href={url({ fecha: anterior })} className={clasesBoton("secundario", "sm", "rounded-r-none")} aria-label="Anterior">
              <Icono nombre="ChevronLeft" />
            </Link>
            <Link href={url({ fecha: siguiente })} className={clasesBoton("secundario", "sm", "-ml-px rounded-l-none")} aria-label="Siguiente">
              <Icono nombre="ChevronRight" />
            </Link>
          </div>
          <Link href={url({ fecha: hoy })} className={clasesBoton("secundario", "sm")}>
            Hoy
          </Link>
          <div className="flex overflow-hidden rounded-md border border-slate-300 text-xs" role="group" aria-label="Vista">
            {(["agenda", "dia", "semana", "mes"] as const).map((v) => (
              <Link
                key={v}
                href={url({ vista: v })}
                title={`Atajo: ${v === "agenda" ? "A" : v === "dia" ? "D" : v === "semana" ? "S" : "M"}`}
                className={clsx("px-3 py-1.5", vista === v ? "bg-marca-50 font-semibold text-marca-800" : "bg-white hover:bg-slate-50")}
              >
                {v === "agenda" ? "Lista" : v === "dia" ? "Día" : v === "semana" ? "Semana" : "Mes"}
              </Link>
            ))}
          </div>
          <Link href={url({ todos: todos ? null : "1" })} className={clasesBoton("secundario", "sm", todos ? "border-marca-500 bg-marca-50 text-marca-800" : undefined)}>
            <Icono nombre="Users" /> {todos ? "Todo el equipo" : "Solo mis citas"}
          </Link>
          <button type="button" onClick={() => router.refresh()} className={clasesBoton("secundario", "sm")} aria-label="Actualizar">
            <Icono nombre="RefreshCw" />
          </button>
          <Boton variante="primario" tamano="sm" icono="Plus" onClick={() => crearEn(fecha, Math.min(Math.max(Number(aHoraLocal(new Date()).slice(11, 13)) + 1, HORA_INICIO), HORA_FIN - 1))}>
            Nueva cita
          </Boton>
        </div>
      </header>

      {vista === "agenda" ? (
        <div className="desplazable max-h-[calc(100vh-15rem)] divide-y divide-slate-100 overflow-auto">
          {(() => {
            const conEventos = listaDias.filter((d) => delDia(d).length > 0);
            if (conEventos.length === 0) {
              return (
                <div className="px-5 py-16 text-center">
                  <p className="text-sm font-medium text-slate-700">No hay citas en estos 14 días</p>
                  <p className="mt-1 text-xs text-slate-500">Cuando un lead acepte una cita o la agregues, aparece aquí.</p>
                  <div className="mt-4">
                    <Boton variante="primario" tamano="sm" icono="Plus" onClick={() => crearEn(fecha, 9)}>
                      Nueva cita
                    </Boton>
                  </div>
                </div>
              );
            }
            return conEventos.map((dia) => (
              <section key={dia} className="flex gap-4 px-5 py-3">
                <div className="w-16 shrink-0 text-center">
                  <p className="text-[11px] text-slate-500 uppercase">{nombresDia[diaSemana(dia)]}</p>
                  <p className={clsx("mx-auto inline-flex size-9 items-center justify-center rounded-full text-base font-semibold", dia === hoy ? "bg-marca-700 text-white" : "text-slate-800")}>
                    {Number(dia.slice(8, 10))}
                  </p>
                </div>
                <ul className="min-w-0 flex-1 space-y-1.5">
                  {delDia(dia).map((e) => (
                    <li key={e.id}>
                      <Link href={`/${app}/o/eventos/${e.id}`} className={clsx("flex items-center gap-x-3 rounded-lg border-l-4 px-3 py-2 text-sm max-sm:flex-col max-sm:items-start transition-colors", CITA)}>
                        <span className="w-40 shrink-0 text-xs font-medium tabular-nums">{e.todoElDia ? "Todo el día" : `${hora(e.ini)} – ${hora(e.fin)}`}</span>
                        <span className="min-w-0 max-w-full flex-1 truncate font-medium">{rotulo(e)}</span>
                        {e.ubicacion && !e.privado ? <span className="hidden truncate text-xs text-slate-600 sm:inline">{e.ubicacion}</span> : null}
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            ));
          })()}
        </div>
      ) : vista === "mes" ? (
        <div className="grid grid-cols-7">
          {nombresDia.map((n) => (
            <div key={n} className="border-b border-slate-200 px-2 py-1.5 text-center text-xs font-medium text-slate-500 uppercase">
              {n}
            </div>
          ))}
          {listaDias.map((dia) => {
            const otroMes = dia.slice(0, 7) !== fecha.slice(0, 7);
            const delDiaLista = delDia(dia);
            return (
              <div key={dia} onDoubleClick={() => crearEn(dia, 9)} className={clsx("min-h-28 border-r border-b border-slate-100 p-1.5", otroMes && "bg-slate-50")}>
                <Link
                  href={url({ vista: "dia", fecha: dia })}
                  className={clsx(
                    "inline-flex size-6 items-center justify-center rounded-full text-xs",
                    dia === hoy ? "bg-marca-700 font-semibold text-white" : otroMes ? "text-slate-400" : "text-slate-700 hover:bg-slate-100",
                  )}
                >
                  {Number(dia.slice(8, 10))}
                </Link>
                <ul className="mt-1 space-y-0.5">
                  {delDiaLista.slice(0, 3).map((e) => (
                    <li key={e.id}>
                      <Link href={`/${app}/o/eventos/${e.id}`} title={rotulo(e)} className="block truncate rounded bg-marca-50 px-1.5 py-0.5 text-[11px] text-slate-800 hover:bg-marca-100">
                        {e.todoElDia ? "" : `${hora(e.ini)} `}
                        {rotulo(e)}
                      </Link>
                    </li>
                  ))}
                  {delDiaLista.length > 3 ? (
                    <li>
                      <Link href={url({ vista: "dia", fecha: dia })} className="block rounded px-1.5 py-0.5 text-[11px] font-medium text-slate-600 hover:bg-slate-100">
                        +{delDiaLista.length - 3} más
                      </Link>
                    </li>
                  ) : null}
                </ul>
              </div>
            );
          })}
        </div>
      ) : (
        <div ref={cuadricula} className="desplazable max-h-[calc(100vh-15rem)] overflow-auto">
          <div className="sticky top-0 z-10 grid border-b border-slate-200 bg-white" style={{ gridTemplateColumns: `56px repeat(${dias}, minmax(0, 1fr))` }}>
            <div className="border-r border-slate-100" />
            {listaDias.map((dia) => (
              <div key={dia} className="border-r border-slate-100 px-2 py-1.5 text-center">
                <p className="text-[11px] text-slate-500 uppercase">{nombresDia[diaSemana(dia)]}</p>
                <p className={clsx("mx-auto inline-flex size-7 items-center justify-center rounded-full text-sm", dia === hoy ? "bg-marca-700 font-semibold text-white" : "text-slate-800")}>
                  {Number(dia.slice(8, 10))}
                </p>
                <ul className="mt-1 space-y-0.5 text-left">
                  {delDia(dia)
                    .filter((e) => e.todoElDia)
                    .map((e) => (
                      <li key={e.id}>
                        <Link href={`/${app}/o/eventos/${e.id}`} title={rotulo(e)} className="block truncate rounded bg-marca-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-800">
                          {rotulo(e)}
                        </Link>
                      </li>
                    ))}
                </ul>
              </div>
            ))}
          </div>
          <div className="grid" style={{ gridTemplateColumns: `56px repeat(${dias}, minmax(0, 1fr))` }}>
            <div className="border-r border-slate-100">
              {Array.from({ length: HORA_FIN - HORA_INICIO }, (_, i) => (
                <div key={i} className="relative border-b border-slate-50 pr-1 text-right text-[10px] text-slate-400" style={{ height: ALTO_HORA }}>
                  {`${(HORA_INICIO + i) % 12 || 12} ${HORA_INICIO + i < 12 ? "a. m." : "p. m."}`}
                </div>
              ))}
            </div>
            {listaDias.map((dia) => (
              <div key={dia} className="relative border-r border-slate-100">
                {Array.from({ length: HORA_FIN - HORA_INICIO }, (_, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => crearEn(dia, HORA_INICIO + i)}
                    className="block w-full border-b border-slate-50 hover:bg-marca-50/50"
                    style={{ height: ALTO_HORA }}
                    aria-label={`Nueva cita el ${dia} a las ${HORA_INICIO + i}:00`}
                  />
                ))}
                {ahoraLocal && ahoraLocal.slice(0, 10) === dia && minutos(ahoraLocal) >= HORA_INICIO * 60 && minutos(ahoraLocal) < HORA_FIN * 60 ? (
                  <div aria-hidden className="pointer-events-none absolute inset-x-0 z-10" style={{ top: ((minutos(ahoraLocal) - HORA_INICIO * 60) / 60) * ALTO_HORA }}>
                    <span className="absolute -top-[5px] -left-1 size-2.5 rounded-full bg-red-500" />
                    <span className="block h-px bg-red-500" />
                  </div>
                ) : null}
                {(() => {
                  const citas = conHora(dia).map((e) => ({ e, ...franja(e, dia) }));
                  const carriles = repartirCarriles(citas);
                  return citas.map(({ e, inicio, fin }) => {
                    const { carril, de } = carriles.get(e.id)!;
                    return (
                      <Link
                        key={e.id}
                        href={`/${app}/o/eventos/${e.id}`}
                        title={`${hora(e.ini)} – ${hora(e.fin)} · ${rotulo(e)}`}
                        className={clsx("absolute overflow-hidden rounded-md border-l-[3px] px-1.5 py-0.5 text-[11px] ring-1 ring-(--superficie) transition-shadow hover:z-10 hover:shadow-md", CITA)}
                        style={{
                          top: ((inicio - HORA_INICIO * 60) / 60) * ALTO_HORA + 1,
                          height: ((fin - inicio) / 60) * ALTO_HORA - 2,
                          left: `calc(${(carril / de) * 100}% + 2px)`,
                          width: `calc(${100 / de}% - 4px)`,
                        }}
                      >
                        <p className="truncate font-semibold">{rotulo(e)}</p>
                        {fin - inicio > 30 ? (
                          <p className="truncate text-slate-600">
                            {hora(e.ini)}
                            {e.ubicacion && !e.privado ? ` · ${e.ubicacion}` : ""}
                          </p>
                        ) : null}
                      </Link>
                    );
                  });
                })()}
              </div>
            ))}
          </div>
        </div>
      )}
      {nuevo ? (
        <FormularioRegistro
          objeto="eventos"
          app={app}
          abierto
          irAlRegistro={false}
          valoresIniciales={{ inicio: nuevo, fin: new Date(nuevo.getTime() + 3600000) }}
          alCerrar={() => setNuevo(null)}
        />
      ) : null}
    </div>
  );
}
