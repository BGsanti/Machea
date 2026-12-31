"use client";

import clsx from "clsx";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { avisar } from "@/ui/avisos";
import { Boton } from "@/ui/boton";
import { Icono } from "@/ui/icono";
import type { Mensaje, PropuestaVista } from "../charlas";
import { aTexto, trozos } from "../privacidad";
import type { Boveda, LetraCosa, Vista } from "../tipos";
import { useMachi } from "./contexto";

export async function copiar(texto: string) {
  try {
    await navigator.clipboard.writeText(texto);
    avisar("Copiado.");
  } catch {
    avisar("No se pudo copiar.", "error");
  }
}

/** Los mensajes de la charla, con las tarjetas para confirmar. `alVer` abre la vista previa donde quepa. */
export function Conversacion({ alVer }: { alVer: (v: Vista) => void }) {
  const { charla, paso, desde, conIa, enviar } = useMachi();
  const final = useRef<HTMLDivElement>(null);
  useEffect(() => {
    final.current?.scrollIntoView({ block: "end" });
  }, [charla.mensajes, paso]);
  // Si ya se confirmó lo que propuso, puede haber quedado un paso que dependía de eso.
  const ultima = charla.mensajes.findLast((m) => m.de === "persona" || m.propuestas);
  const seguir = conIa && paso === null && ultima?.propuestas?.some((p) => p.estado === "hecha") && !ultima.propuestas.some((p) => p.estado === "pendiente" || p.estado === "guardando");

  return (
    <>
      <div className="space-y-5" role="log" aria-live="polite">
        {charla.mensajes.map((m) =>
          m.de === "persona" ? (
            <div key={m.id} className="animate-subir ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-md bg-slate-100 px-3.5 py-2 text-sm text-slate-800">
              <Texto texto={m.texto} boveda={charla.boveda} />
            </div>
          ) : (
            <DeMachi key={m.id} m={m} boveda={charla.boveda} alVer={alVer} />
          ),
        )}
        {paso !== null ? <Trabajando paso={paso} desde={desde} /> : null}
        {seguir ? (
          <button type="button" onClick={() => enviar("Listo, ya confirmé. Sigue con lo que falte.")} className="animate-aparecer inline-flex items-center gap-1.5 rounded-full border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:border-slate-300 hover:bg-slate-50">
            Seguir con lo que falte <Icono nombre="ArrowRight" className="size-3" />
          </button>
        ) : null}
      </div>
      <div ref={final} className="scroll-mb-6" />
    </>
  );
}

function Trabajando({ paso, desde }: { paso: string; desde: number }) {
  const [ahora, setAhora] = useState(desde);
  useEffect(() => {
    setAhora(Date.now());
    const t = window.setInterval(() => setAhora(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [desde]);
  const s = Math.max(0, Math.floor((ahora - desde) / 1000));
  return (
    <p className="flex items-center gap-2 text-sm text-slate-500">
      <Icono nombre="LoaderCircle" className="size-4 animate-spin" />
      <span role="status">{paso ? `${paso}…` : "Pensando…"}</span>
      {s > 1 ? <span aria-hidden className="text-xs text-slate-400 tabular-nums">{s} s</span> : null}
    </p>
  );
}

function DeMachi({ m, boveda, alVer }: { m: Mensaje; boveda: Boveda; alVer: (v: Vista) => void }) {
  const { confirmar } = useMachi();
  // Lo que no se puede deshacer o pide marcar una casilla se confirma aparte, siempre.
  const juntas = m.propuestas?.filter((p) => p.estado === "pendiente" && !p.peligro && !p.casilla) ?? [];
  return (
    <div className="animate-subir text-sm text-slate-700">
      {m.pasos?.length ? (
        <details className="group/pasos mb-1.5 text-xs text-slate-500">
          <summary className="flex w-fit cursor-pointer list-none items-center gap-1 rounded hover:text-slate-700 [&::-webkit-details-marker]:hidden">
            Revisó el CRM · {m.segundos} s <Icono nombre="ChevronRight" className="size-3 transition-transform group-open/pasos:rotate-90" />
          </summary>
          <ul className="mt-1 space-y-0.5 border-l border-slate-200 pl-3">
            {m.pasos.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        </details>
      ) : null}
      <Texto texto={m.texto} boveda={boveda} />
      {m.propuestas?.length ? (
        <div className="mt-3 space-y-2">
          {m.propuestas.map((p) => (
            <Tarjeta key={p.id} mensajeId={m.id} p={p} alVer={alVer} sola={juntas.length < 2} />
          ))}
          {juntas.length > 1 ? (
            <Boton tamano="sm" variante="primario" icono="ListChecks" onClick={() => confirmar(m.id, juntas)}>
              Confirmar las {juntas.length}
            </Boton>
          ) : null}
        </div>
      ) : null}
      <div className="mt-2 flex flex-wrap items-center gap-2 empty:hidden">
        {m.vista ? (
          <button type="button" onClick={() => alVer(m.vista!)} className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:border-slate-300 hover:bg-slate-50">
            <Icono nombre="Eye" className="size-3.5" /> {VER_VISTA[m.vista.tipo]}
          </button>
        ) : null}
        {m.copiar ? (
          <span className="flex w-full flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 p-2.5">
            <code className="min-w-0 flex-1 truncate text-xs text-slate-600">{m.copiar.valor}</code>
            <Boton tamano="sm" icono="Copy" onClick={() => copiar(m.copiar!.valor)}>
              {m.copiar.etiqueta}
            </Boton>
          </span>
        ) : null}
        {m.enlaces?.map((e) => (
          <Link key={e.href} href={e.href} className="inline-flex items-center gap-1 rounded-full border border-slate-200 px-3 py-1.5 text-xs font-medium text-marca-700 hover:bg-slate-50">
            {e.texto} <Icono nombre="ArrowRight" className="size-3" />
          </Link>
        ))}
        {!m.fallo && !m.propuestas && !m.copiar && m.texto.length > 60 ? (
          <button type="button" onClick={() => copiar(aTexto(m.texto, boveda))} className="inline-flex items-center gap-1 rounded-full px-2 py-1.5 text-xs text-slate-500 hover:bg-slate-100">
            <Icono nombre="Copy" className="size-3" /> Copiar
          </button>
        ) : null}
      </div>
    </div>
  );
}

const VER_VISTA: Record<Vista["tipo"], string> = { formulario: "Ver el formulario", dia: "Ver el día", documento: "Ver el documento", pantalla: "Abrir la pantalla", llamadas: "Abrir la lista", reporte: "Ver el reporte", flujo: "Ver cómo funciona", mensaje: "Ver el mensaje", pasos: "Ver los pasos" };

const RUTA_COSA: Partial<Record<LetraCosa, (id: string) => string>> = {
  F: (id) => `/formularios/${id}`,
  E: (id) => `/ventas/o/eventos/${id}`,
  A: (id) => `/ventas/o/tareas/${id}`,
  K: () => "/canales",
  X: () => "/prospeccion",
  U: (id) => `/automatizacion/p/flujo?id=${id}`,
  R: () => "/ventas/p/analisis",
  Y: (id) => `/ventas/o/proyectos/${id}`,
};

/** Párrafos y listas con guiones; nada de HTML ni de enlaces que no sean de algo del CRM. */
export function Texto({ texto, boveda }: { texto: string; boveda: Boveda }) {
  const pintar = (linea: string) =>
    trozos(linea, boveda).map((x, i) => {
      const href = x.t === "lead" ? `/ventas/o/candidatos/${x.id}` : x.t === "cosa" ? RUTA_COSA[x.letra]?.(x.id) : undefined;
      if (href)
        return (
          <Link key={i} href={href} className="font-medium text-marca-700 hover:underline">
            {x.texto}
          </Link>
        );
      if (x.t === "negrita" || x.t === "cosa") return <strong key={i} className="font-semibold text-slate-800">{x.texto}</strong>;
      if (x.t !== "dato") return x.texto;
      const marcar = /^\+?[\d\s.()-]{10,}$/.test(x.texto) ? x.texto.replace(/[^\d+]/g, "") : null;
      return marcar ? (
        <a key={i} href={`tel:${marcar}`} className="whitespace-nowrap hover:underline">{x.texto}</a>
      ) : (
        <span key={i} className="break-all">{x.texto}</span>
      );
    });
  return (
    <div className="space-y-1.5 leading-relaxed break-words">
      {texto
        .split("\n")
        .filter((l) => l.trim())
        .map((l, i) => {
          const punto = l.match(/^\s*(?:[-*•]|(\d+)[.)])\s+(.*)$/);
          return punto ? (
            <p key={i} className="flex gap-2">
              <span aria-hidden className="shrink-0 text-slate-400">{punto[1] ? `${punto[1]}.` : "•"}</span>
              <span className="min-w-0">{pintar(punto[2]!)}</span>
            </p>
          ) : (
            <p key={i}>{pintar(l)}</p>
          );
        })}
    </div>
  );
}

const FIN: Partial<Record<PropuestaVista["estado"], string>> = { hecha: "Confirmado", descartada: "Descartado", vencida: "No se confirmó" };

function Tarjeta({ mensajeId, p, alVer, sola }: { mensajeId: string; p: PropuestaVista; alVer: (v: Vista) => void; sola: boolean }) {
  const { confirmar, descartar } = useMachi();
  const [acepto, setAcepto] = useState(false);
  const guardando = p.estado === "guardando";
  const fin = FIN[p.estado];
  if (fin && p.estado !== "hecha")
    return (
      <p className="flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-500">
        <Icono nombre={p.icono} className="size-3.5 shrink-0" /> <span className="min-w-0 flex-1 truncate">{p.titulo}</span> {fin}
      </p>
    );
  return (
    <div className={clsx("rounded-xl border p-3", fin ? "border-si-borde bg-si-suave" : p.peligro ? "border-rose-200 bg-rose-50" : "border-slate-200 bg-slate-50")}>
      <p className="flex items-center gap-2 font-semibold text-slate-800">
        <Icono nombre={p.icono} className={clsx("size-4 shrink-0", p.peligro ? "text-rose-600" : "text-marca-600")} /> {p.titulo}
      </p>
      {p.lineas.length ? (
        <dl className="mt-2 space-y-1">
          {p.lineas.map((l, i) => (
            <div key={i} className="flex gap-2">
              <dt className="w-24 shrink-0 text-slate-500">{l.etiqueta}</dt>
              <dd className="min-w-0 break-words text-slate-800">{l.valor}</dd>
            </div>
          ))}
        </dl>
      ) : null}
      {p.aviso && !fin ? (
        <p className={clsx("mt-2 flex gap-1.5 text-xs", p.peligro ? "text-rose-800" : "text-amber-800")}>
          <Icono nombre={p.peligro ? "TriangleAlert" : "Info"} className="mt-0.5 size-3 shrink-0" /> {p.aviso}
        </p>
      ) : null}
      {p.casilla && !fin ? (
        <label className="mt-3 flex cursor-pointer gap-2 text-xs text-slate-700">
          <input type="checkbox" checked={acepto} onChange={(e) => setAcepto(e.target.checked)} disabled={guardando} className="mt-0.5 size-4 shrink-0 accent-marca-600" /> {p.casilla}
        </label>
      ) : null}
      {fin ? (
        <p className="mt-2 text-xs font-medium text-slate-600">{fin}</p>
      ) : (
        <div className="mt-3 flex flex-wrap gap-2">
          <Boton tamano="sm" variante={p.peligro ? "peligro" : sola ? "primario" : "secundario"} icono={p.peligro ? "Trash2" : "Check"} cargando={guardando} disabled={Boolean(p.casilla) && !acepto} onClick={() => confirmar(mensajeId, [p], acepto)}>
            {p.peligro ? "Sí, hazlo" : "Confirmar"}
          </Boton>
          <Boton tamano="sm" disabled={guardando} onClick={() => descartar(mensajeId, p.id)}>
            Descartar
          </Boton>
          {p.vista ? (
            <Boton tamano="sm" variante="fantasma" icono="Eye" onClick={() => alVer(p.vista!)}>
              Ver
            </Boton>
          ) : null}
        </div>
      )}
    </div>
  );
}
