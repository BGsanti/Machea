"use client";

import clsx from "clsx";
import Link from "next/link";
import { useEffect, useState } from "react";
import { sePuedeLlamar } from "@/crm/conexiones/habiles";
import { aHoraLocal } from "@/crm/fechas";
import { registrarResultadoLlamada, type ResultadoLlamada } from "@/crm/servidor/especiales";
import { AccionesContacto } from "@/crm/ui/acciones-contacto";
import { avisar } from "@/ui/avisos";
import { Boton } from "@/ui/boton";
import { Icono } from "@/ui/icono";
import type { Vista } from "../tipos";

const RESULTADOS: { valor: ResultadoLlamada; etiqueta: string; corto: string; icono: string }[] = [
  { valor: "contesto_interesado", etiqueta: "Le interesa", corto: "Le interesa", icono: "CircleCheck" },
  { valor: "no_contesto", etiqueta: "No contestó", corto: "No contestó", icono: "PhoneOff" },
  { valor: "contesto_no_interesado", etiqueta: "No le interesa", corto: "No le interesa", icono: "Ban" },
  { valor: "numero_equivocado", etiqueta: "Número equivocado", corto: "Equivocado", icono: "TriangleAlert" },
];
const LLAVE = "machi-llamadas";
const leer = (): Record<string, ResultadoLlamada> => {
  try {
    return JSON.parse(sessionStorage.getItem(LLAVE) ?? "{}");
  } catch {
    return {};
  }
};

/** El horario de la Ley 2300: lunes a viernes de 7 a. m. a 7 p. m. y sábados de 8 a. m. a 3 p. m.; ni domingos ni festivos. */
export function fueraDeHorario(local: string): string | null {
  const dia = local.slice(0, 10);
  const hora = Number(local.slice(11, 13));
  if (!sePuedeLlamar(dia)) return "Hoy es domingo o festivo: la ley no deja hacer llamadas comerciales. Déjalas para el próximo día hábil.";
  const sabado = new Date(`${dia}T12:00:00Z`).getUTCDay() === 6;
  if (sabado ? hora < 8 || hora >= 15 : hora < 7 || hora >= 19) return `A esta hora no se deben hacer llamadas comerciales. ${sabado ? "Los sábados es de 8 a. m. a 3 p. m." : "Entre semana es de 7 a. m. a 7 p. m."}`;
  return null;
}

/** La fila para llamar: una persona a la vez. Se llama, se anota cómo salió con un toque y sigue la siguiente. */
export function Llamadas({ vista }: { vista: Extract<Vista, { tipo: "llamadas" }> }) {
  const [hechas, setHechas] = useState<Record<string, ResultadoLlamada>>({});
  const [ahora, setAhora] = useState<number | null>(null);
  const [nota, setNota] = useState("");
  const [guardando, setGuardando] = useState<ResultadoLlamada | null>(null);
  const [horario, setHorario] = useState<string | null>(null);
  useEffect(() => {
    setHechas(leer());
    const mirar = () => setHorario(fueraDeHorario(aHoraLocal(new Date())));
    mirar();
    const t = window.setInterval(mirar, 60_000);
    return () => window.clearInterval(t);
  }, [vista]);

  const { gente, soloLectura } = vista;
  const lista = (i: number) => Boolean(gente[i]?.id && hechas[gente[i]!.id!]);
  const siguiente = (desde: number, h = hechas) => {
    const orden = [...gente.keys()].map((n) => (desde + n) % gente.length);
    return orden.find((n) => !gente[n]!.id || !h[gente[n]!.id!]) ?? -1;
  };
  const i = ahora !== null && !lista(ahora) ? ahora : siguiente(ahora ?? 0);
  const p = gente[i];
  const van = gente.filter((_, n) => lista(n)).length;

  const anotar = async (resultado: ResultadoLlamada) => {
    if (!p?.id || guardando) return;
    setGuardando(resultado);
    const r = await registrarResultadoLlamada("candidatos", p.id, resultado, nota).catch(() => ({ ok: false, mensaje: "No hay conexión. Inténtalo de nuevo." }));
    setGuardando(null);
    if (!r.ok) return avisar(r.mensaje ?? "No se pudo anotar.", "error");
    const h = { ...hechas, [p.id]: resultado };
    setHechas(h);
    try {
      sessionStorage.setItem(LLAVE, JSON.stringify(h));
    } catch {
      // sin almacenamiento: solo se olvida al recargar
    }
    setNota("");
    setAhora(Math.max(0, siguiente(i + 1, h)));
  };

  return (
    <div className="space-y-4">
      {horario ? (
        <p className="flex gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900" role="status">
          <Icono nombre="Clock" className="mt-0.5 size-4 shrink-0" /> {horario}
        </p>
      ) : null}
      {p ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-5" aria-live="polite">
          {gente.length > 1 ? <p className="text-xs font-medium text-slate-500 tabular-nums">{van} de {gente.length} llamados</p> : null}
          <p className="mt-1 text-xl font-semibold break-words text-slate-800">{p.nombre}</p>
          <p className="mt-0.5 text-base text-slate-600 tabular-nums">{p.telefono}</p>
          {p.detalle ? <p className="mt-1 text-sm break-words text-slate-500">{p.detalle}</p> : null}
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <AccionesContacto telefono={p.telefono} nombre={p.id ? p.nombre : undefined} tamano="md" destacar />
            {p.id ? (
              <Link href={`/ventas/o/candidatos/${p.id}`} className="px-2 text-sm font-medium text-marca-700 hover:underline">
                Ver su ficha
              </Link>
            ) : null}
          </div>
          {p.id && !soloLectura ? (
            <div className="mt-5 border-t border-slate-100 pt-4">
              <p className="text-sm font-medium text-slate-700">¿Cómo te fue?</p>
              <div className="mt-2 grid grid-cols-2 gap-2">
                {RESULTADOS.map((r) => (
                  <Boton key={r.valor} icono={r.icono} cargando={guardando === r.valor} disabled={guardando !== null} onClick={() => void anotar(r.valor)} className="h-auto min-h-10 min-w-0 justify-start px-3! text-left whitespace-normal!">
                    {r.etiqueta}
                  </Boton>
                ))}
              </div>
              <input value={nota} onChange={(e) => setNota(e.target.value)} maxLength={500} placeholder="Nota (opcional)" aria-label="Nota de la llamada" className="mt-2 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-base text-slate-800 placeholder:text-slate-400 sm:text-sm" />
            </div>
          ) : null}
          {gente.length > 1 && gente.length - van > 1 ? (
            <button type="button" onClick={() => setAhora(siguiente(i + 1))} className="mt-3 text-sm font-medium text-slate-500 hover:text-slate-800 hover:underline">
              Saltar por ahora
            </button>
          ) : null}
        </div>
      ) : (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center">
          <p className="text-lg font-semibold text-slate-800">Terminaste la lista</p>
          <p className="mt-1 text-sm text-slate-600">
            {RESULTADOS.map((r) => [r.corto, gente.filter((x) => x.id && hechas[x.id] === r.valor).length] as const)
              .filter(([, n]) => n)
              .map(([t, n]) => `${t}: ${n}`)
              .join(" · ")}
          </p>
          <p className="mt-2 text-sm text-slate-500">A quienes no contestaron les quedó «Volver a llamar» para mañana.</p>
        </div>
      )}
      {gente.length > 1 ? (
        <ol className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
          {gente.map((x, n) => (
            <li key={x.id ?? n} className="border-b border-slate-100 last:border-0">
              <button type="button" onClick={() => setAhora(n)} disabled={lista(n)} aria-current={n === i || undefined} className={clsx("flex w-full items-center gap-3 px-4 py-2.5 text-left text-sm", n === i ? "bg-marca-50" : "enabled:hover:bg-slate-50")}>
                <span className={clsx("min-w-0 flex-1 truncate", lista(n) ? "text-slate-400" : "text-slate-800")}>{x.nombre}</span>
                <span className="shrink-0 text-xs text-slate-500">{lista(n) ? RESULTADOS.find((r) => r.valor === hechas[x.id!])?.corto : n === i ? "Ahora" : ""}</span>
              </button>
            </li>
          ))}
        </ol>
      ) : null}
      {vista.total > gente.length ? <p className="text-center text-xs text-slate-500">Son {vista.total} en total. Al terminar estos, pídeme los que siguen.</p> : null}
    </div>
  );
}
