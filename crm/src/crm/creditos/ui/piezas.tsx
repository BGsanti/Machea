import clsx from "clsx";
import Link from "next/link";
import { EstadoVacio } from "@/ui/basicos";
import { Icono } from "@/ui/icono";
import type { ConsumoEmpresa, Movimiento } from "../datos";
import { num, ORDEN_TIPOS, pesos, PLANES, TIPOS, valorExcedente, type PlanId, type Tarifa } from "../tarifas";
import { COLOR_NIVEL } from "./contador";

const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
export const nombreMes = (desde: string) => `${MESES[Number(desde.slice(5, 7)) - 1]} de ${desde.slice(0, 4)}`;

/** Flechas para ver otros meses. `ruta` es la página donde se está. */
export function SelectorMes({ desde, actual, ruta }: { desde: string; actual: string; ruta: string }) {
  const mover = (n: number) => {
    const d = new Date(Date.UTC(Number(desde.slice(0, 4)), Number(desde.slice(5, 7)) - 1 + n, 1));
    return d.toISOString().slice(0, 7);
  };
  const boton = "inline-flex size-8 items-center justify-center rounded-full border border-slate-200 text-slate-600 transition-colors hover:bg-slate-50";
  return (
    <div className="flex items-center gap-2">
      <Link href={`${ruta}?mes=${mover(-1)}`} aria-label="Mes anterior" className={boton}>
        <Icono nombre="ChevronLeft" className="size-4" />
      </Link>
      <span className="min-w-32 text-center text-sm font-medium text-slate-700 first-letter:uppercase">{nombreMes(desde)}</span>
      {desde < actual ? (
        <Link href={`${ruta}?mes=${mover(1)}`} aria-label="Mes siguiente" className={boton}>
          <Icono nombre="ChevronRight" className="size-4" />
        </Link>
      ) : (
        <span className="size-8" />
      )}
    </div>
  );
}

export function Resumen({ c }: { c: ConsumoEmpresa }) {
  const { saldo } = c;
  const pct = Math.min(100, saldo.pct ?? 0);
  const extra = valorExcedente(c.plan, saldo.excedente);
  return (
    <div className="p-5">
      <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-3">
        <div>
          <p className="text-sm text-slate-500">Créditos usados</p>
          <p className="text-3xl font-semibold tracking-tight text-slate-800 tabular-nums">
            {num(saldo.usados)}
            {saldo.tope !== null ? <span className="text-base font-normal text-slate-500"> de {num(saldo.tope)}</span> : null}
          </p>
        </div>
        <dl className="flex flex-wrap gap-x-8 gap-y-2 text-sm">
          <Dato etiqueta="Plan" valor={c.plan ? PLANES[c.plan as PlanId].etiqueta : saldo.tope !== null ? "A la medida" : "Sin tope asignado"} />
          {saldo.quedan !== null ? <Dato etiqueta="Te quedan" valor={num(saldo.quedan)} /> : null}
          {saldo.proyeccion !== null ? <Dato etiqueta="A este ritmo cierras en" valor={num(saldo.proyeccion)} alerta={saldo.tope !== null && saldo.proyeccion > saldo.tope} /> : null}
        </dl>
      </div>
      {saldo.tope !== null ? (
        <div className="mt-4 h-2.5 overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Créditos usados del mes">
          <div className={clsx("h-full rounded-full transition-[width] duration-700", COLOR_NIVEL[saldo.nivel])} style={{ width: `${pct}%` }} />
        </div>
      ) : null}
      {saldo.nivel === "atento" ? <p className="mt-3 text-sm text-amber-700">Ya usaste el {saldo.pct}% de tus créditos de este mes.</p> : null}
      {saldo.nivel === "agotado" ? (
        <p className="mt-3 text-sm text-rose-700">
          {c.plan === "prueba" ? "Usaste todos los créditos de tu prueba. Escríbenos para pasar a un plan." : `Tus agentes siguen funcionando. Llevas ${num(saldo.excedente)} créditos adicionales${extra ? `: ${pesos(extra)} con IVA, aparte de tu plan` : ", que se cobran aparte de tu plan"}.`}
        </p>
      ) : null}
    </div>
  );
}

function Dato({ etiqueta, valor, alerta }: { etiqueta: string; valor: string; alerta?: boolean }) {
  return (
    <div>
      <dt className="text-xs text-slate-500">{etiqueta}</dt>
      <dd className={clsx("font-semibold tabular-nums", alerta ? "text-amber-700" : "text-slate-800")}>{valor}</dd>
    </div>
  );
}

/** En qué se fueron los créditos: una fila por tipo, siempre todas, para que se vea qué se mide. */
export function PorTipo({ c }: { c: ConsumoEmpresa }) {
  const max = Math.max(1, ...ORDEN_TIPOS.map((t) => c.porTipo[t]?.creditos ?? 0));
  return (
    <ul className="divide-y divide-slate-100">
      {ORDEN_TIPOS.map((t) => {
        const def = TIPOS[t];
        const v = c.porTipo[t] ?? { cantidad: 0, veces: 0, creditos: 0 };
        return (
          <li key={t} className="flex items-center gap-3 px-4 py-3">
            <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg" style={{ backgroundColor: `${def.color}1f`, color: def.color }}>
              <Icono nombre={def.icono} className="size-4" />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex items-baseline justify-between gap-3 text-sm">
                <span className="truncate font-medium text-slate-700">{def.etiqueta}</span>
                <span className="shrink-0 font-semibold text-slate-800 tabular-nums">{num(v.creditos)}</span>
              </div>
              <div className="mt-1 flex items-center gap-3">
                <div aria-hidden className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100">
                  {v.creditos > 0 ? <div className="h-full rounded-full" style={{ width: `${Math.max(2, (v.creditos / max) * 100)}%`, backgroundColor: def.color }} /> : null}
                </div>
                <span className="w-32 shrink-0 text-right text-xs text-slate-500 tabular-nums">{t === "llamada" ? `${num(v.veces)} · ${num(v.cantidad)} min` : `${num(v.cantidad)} ${def.unidad}`}</span>
              </div>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

export function PorDia({ c }: { c: ConsumoEmpresa }) {
  const max = Math.max(...c.porDia);
  if (max === 0) return <p className="py-10 text-center text-sm text-slate-500">Nada gastó créditos este mes.</p>;
  return (
    <div role="img" aria-label={`Créditos por día. El día más alto fue el ${c.porDia.indexOf(max) + 1}, con ${num(max)}.`}>
      <p className="mb-1 text-right text-xs text-slate-500 tabular-nums">Máximo: {num(max)}</p>
      <div className="flex h-36 items-end gap-0.5 border-b border-slate-200">
        {c.porDia.map((v, i) => (
          <div key={i} title={`${i + 1} de ${nombreMes(c.desde)}: ${num(v)} créditos`} className="group flex h-full flex-1 items-end">
            <div className="w-full rounded-t bg-marca-500 transition-opacity group-hover:opacity-70" style={{ height: v > 0 ? `${Math.max(2, (v / max) * 100)}%` : 0 }} />
          </div>
        ))}
      </div>
      <div className="mt-1 flex justify-between text-xs text-slate-500 tabular-nums">
        <span>1</span>
        <span>{Math.round(c.dias / 2)}</span>
        <span>{c.dias}</span>
      </div>
    </div>
  );
}

const hora = new Intl.DateTimeFormat("es-CO", { timeZone: "America/Bogota", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

export function Movimientos({ lista }: { lista: Movimiento[] }) {
  if (!lista.length) return <EstadoVacio icono="Gauge" titulo="Todavía no hay movimientos" texto="Cada llamada, WhatsApp y respuesta de la IA va a aparecer aquí con lo que gastó." />;
  return (
    <ul className="divide-y divide-slate-100">
      {lista.map((m) => (
        <li key={m.id} className="flex items-center gap-3 px-4 py-2.5 text-sm">
          <Icono nombre={TIPOS[m.tipo]?.icono ?? "Gauge"} className="size-4 shrink-0 text-slate-400" />
          <span className="min-w-0 flex-1 truncate text-slate-700">{m.que}</span>
          <time dateTime={m.cuando.toISOString()} className="hidden shrink-0 text-xs text-slate-500 sm:block">
            {hora.format(m.cuando)}
          </time>
          <span className="w-16 shrink-0 text-right font-medium text-slate-800 tabular-nums">{num(m.creditos)}</span>
        </li>
      ))}
    </ul>
  );
}

export function CuantoCuesta({ t }: { t: Tarifa }) {
  const filas = [
    ["Minuto de llamada contestada", t.minuto],
    ["Llamada que cae en buzón", t.buzon],
    ["Llamada que no contestan", t.sinRespuesta],
    ["Llamada que no sale", 0],
    ["WhatsApp de seguimiento", t.whatsapp],
    ["Automatización", t.automatizacion],
  ] as const;
  return (
    <>
      <dl className="grid gap-x-8 text-sm sm:grid-cols-2">
        {filas.map(([que, v]) => (
          <div key={que} className="flex justify-between gap-3 border-b border-slate-100 py-2">
            <dt className="text-slate-600">{que}</dt>
            <dd className="font-medium text-slate-800 tabular-nums">{num(v)}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-3 text-xs text-slate-500">Los minutos se cuentan completos: una llamada de 1 min 10 s son 2. El contador vuelve a cero el primer día de cada mes.</p>
    </>
  );
}
