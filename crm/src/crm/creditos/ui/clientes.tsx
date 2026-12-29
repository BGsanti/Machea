"use client";

import clsx from "clsx";
import { useState, useTransition } from "react";
import { claseInput, Etiqueta } from "@/ui/basicos";
import { Boton } from "@/ui/boton";
import { Modal } from "@/ui/modal";
import { asignarPlan } from "../acciones";
import type { ClienteConsumo } from "../datos";
import { esPlan, num, pesos, PLANES, valorExcedente, type PlanId } from "../tarifas";
import { COLOR_NIVEL } from "./contador";

const usd = new Intl.NumberFormat("es-CO", { style: "currency", currency: "USD" });

export function TablaClientes({ clientes }: { clientes: ClienteConsumo[] }) {
  const [editando, setEditando] = useState<ClienteConsumo | null>(null);
  return (
    <>
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-slate-200 text-left text-xs text-slate-500">
            <th className="py-2.5 pr-3 pl-5 font-medium">Cliente</th>
            <th className="px-3 py-2.5 font-medium">Créditos</th>
            <th className="hidden px-3 py-2.5 text-right font-medium md:table-cell">Llamadas</th>
            <th className="hidden px-3 py-2.5 text-right font-medium lg:table-cell">WhatsApp</th>
            <th className="hidden px-3 py-2.5 text-right font-medium sm:table-cell">Nos cuesta</th>
            <th className="py-2.5 pr-5 pl-3">
              <span className="sr-only">Cambiar plan</span>
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 tabular-nums">
          {clientes.map((c) => (
            <tr key={c.id} className="hover:bg-slate-50">
              <td className="py-3 pr-3 pl-5">
                <span className="block font-medium text-slate-800">{c.nombre}</span>
                <span className="block text-xs text-slate-500">
                  {c.plan ? PLANES[c.plan as PlanId].etiqueta : c.saldo.tope !== null ? "A la medida" : c.enPrueba ? "En prueba, sin tope" : "Sin tope"}
                </span>
              </td>
              <td className="px-3 py-3">
                <span className="font-semibold text-slate-800">{num(c.saldo.usados)}</span>
                {c.saldo.tope !== null ? (
                  <>
                    <span className="text-xs whitespace-nowrap text-slate-500 max-sm:block">
                      {" "}
                      de {num(c.saldo.tope)} · {c.saldo.pct}%
                    </span>
                    {valorExcedente(c.plan, c.saldo.excedente) ? (
                      <span className="block text-xs font-medium text-rose-700">Por cobrar: {pesos(valorExcedente(c.plan, c.saldo.excedente) ?? 0)}</span>
                    ) : null}
                    <span aria-hidden className="mt-1.5 block h-1.5 max-w-40 overflow-hidden rounded-full bg-slate-100">
                      <span className={clsx("block h-full rounded-full", COLOR_NIVEL[c.saldo.nivel])} style={{ width: `${Math.min(100, c.saldo.pct ?? 0)}%` }} />
                    </span>
                  </>
                ) : null}
              </td>
              <td className="hidden px-3 py-3 text-right whitespace-nowrap md:table-cell">
                {num((c.porTipo.llamada?.veces ?? 0) + (c.porTipo.sin_contacto?.veces ?? 0))}
                <span className="block text-xs text-slate-500">{num(c.porTipo.llamada?.cantidad ?? 0)} min</span>
              </td>
              <td className="hidden px-3 py-3 text-right lg:table-cell">{num(c.porTipo.whatsapp?.cantidad ?? 0)}</td>
              <td className="hidden px-3 py-3 text-right whitespace-nowrap sm:table-cell">{usd.format(c.saldo.usados / 1000)}</td>
              <td className="py-3 pr-5 pl-3 text-right whitespace-nowrap">
                <Boton tamano="sm" onClick={() => setEditando(c)} aria-label={`Plan y tope de ${c.nombre}`}>
                  Plan<span className="hidden sm:inline"> y tope</span>
                </Boton>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {editando ? <EditarPlan key={editando.id} cliente={editando} alCerrar={() => setEditando(null)} /> : null}
    </>
  );
}

function EditarPlan({ cliente, alCerrar }: { cliente: ClienteConsumo; alCerrar: () => void }) {
  const [plan, setPlan] = useState<string>(cliente.plan ?? "");
  const [tope, setTope] = useState(cliente.creditosMes === null ? "" : String(cliente.creditosMes));
  const [error, setError] = useState<string | null>(null);
  const [guardando, empezar] = useTransition();
  const guardar = () =>
    empezar(async () => {
      const limpio = tope.replace(/[.\s]/g, "");
      const r = await asignarPlan({ empresaId: cliente.id, plan: esPlan(plan) ? plan : null, creditosMes: limpio === "" ? null : Number(limpio) }).catch(() => null);
      if (r?.ok) alCerrar();
      else setError(r?.mensaje ?? "No se pudo guardar. Revisa tu conexión e inténtalo otra vez.");
    });
  return (
    <Modal
      abierto
      alCerrar={alCerrar}
      titulo={`Plan de ${cliente.nombre}`}
      ancho="sm"
      pie={
        <>
          <Boton onClick={alCerrar}>Cancelar</Boton>
          <Boton variante="primario" cargando={guardando} onClick={guardar}>
            Guardar
          </Boton>
        </>
      }
    >
      <div className="space-y-4">
        <div>
          <Etiqueta htmlFor="plan">Plan</Etiqueta>
          <select id="plan" value={plan} onChange={(e) => setPlan(e.target.value)} className={claseInput}>
            <option value="">Sin plan (solo medir)</option>
            {(Object.keys(PLANES) as PlanId[]).map((p) => (
              <option key={p} value={p}>
                {PLANES[p].etiqueta} · {num(PLANES[p].creditos)} créditos
              </option>
            ))}
          </select>
        </div>
        <div>
          <Etiqueta htmlFor="tope">Créditos al mes, si acordaron otra cantidad</Etiqueta>
          <input id="tope" inputMode="numeric" value={tope} onChange={(e) => setTope(e.target.value)} placeholder={esPlan(plan) ? num(PLANES[plan].creditos) : "Sin tope"} className={claseInput} />
        </div>
        <p className="text-xs text-slate-500">El cliente ve este tope en su contador. Al pasar el 100 % sus agentes siguen y lo adicional se cobra aparte.</p>
        {error ? <p role="alert" className="text-sm text-rose-700">{error}</p> : null}
      </div>
    </Modal>
  );
}
