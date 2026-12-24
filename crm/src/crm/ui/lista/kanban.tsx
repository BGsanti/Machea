"use client";

import clsx from "clsx";
import Link from "next/link";
import { useState, useTransition } from "react";
import { avisar } from "@/ui/avisos";
import { Icono } from "@/ui/icono";
import { formatoMoneda, formatoNumero, nombreVisible, type FilaConNombres } from "../../formato";
import { campoDe, obtenerObjeto } from "../../objetos";
import { actualizarCampo } from "../../servidor/acciones";
import { ValorCampo } from "../valor-campo";

export interface ColumnaKanban {
  valor: string;
  /** Cuántos hay de verdad en la base, no cuántas tarjetas se cargaron. */
  total: number;
  suma: number;
  /** La misma lista en tabla, filtrada por esta columna. */
  href: string;
}

/** Tablero por estado o etapa. Arrastrar una tarjeta a otra columna cambia su valor. */
export function Kanban({
  objeto,
  app,
  filas,
  columnas,
  moneda,
  editable = true,
}: {
  objeto: string;
  app: string;
  filas: FilaConNombres[];
  columnas: ColumnaKanban[];
  moneda: string;
  editable?: boolean;
}) {
  const def = obtenerObjeto(objeto)!;
  const campo = campoDe(def, def.campoKanban!)!;
  const suma = def.campoSumaKanban;
  const [locales, setLocales] = useState<Record<string, string>>({});
  const [previas, setPrevias] = useState(filas);
  const [sobre, setSobre] = useState<string | null>(null);
  const [arrastrando, setArrastrando] = useState<string | null>(null);
  const [, iniciar] = useTransition();
  const guardado = (f: FilaConNombres) => String(f[campo.nombre] ?? "");
  const valorDe = (f: FilaConNombres) => locales[f.id] ?? guardado(f);
  const secundarios = def.columnas.filter((c) => c !== def.camposNombre[0] && c !== campo.nombre && c !== "propietarioId").slice(0, 3);

  // Llegaron datos frescos: lo que el servidor ya guardó deja de ser un cambio local.
  if (previas !== filas) {
    setPrevias(filas);
    setLocales((l) => Object.fromEntries(Object.entries(l).filter(([id, v]) => filas.some((f) => f.id === id && guardado(f) !== v))));
  }

  const guardar = (id: string, valor: string, deshacerA: string | null) => {
    setLocales((l) => ({ ...l, [id]: valor }));
    iniciar(async () => {
      const r = await actualizarCampo(objeto, id, campo.nombre, valor);
      if (!r.ok) {
        avisar(r.mensaje ?? "No se pudo mover la tarjeta.", "error");
        setLocales(({ [id]: _quitado, ...resto }) => resto);
        return;
      }
      if (deshacerA === null) return;
      const destino = campo.opciones?.find((o) => o.valor === valor)?.etiqueta ?? valor;
      // «Deshacer» guarda directo: comparar con el estado de cuando se movió lo dejaba sin hacer nada.
      avisar(`Movido a «${destino}»`, "exito", { accion: { texto: "Deshacer", alClic: () => guardar(id, deshacerA, null) }, duracion: 6000 });
    });
  };
  const mover = (id: string, valor: string) => {
    const fila = filas.find((f) => f.id === id);
    if (fila && valorDe(fila) !== valor) guardar(id, valor, valorDe(fila));
  };

  return (
    <div className="desplazable flex snap-x gap-3 overflow-x-auto p-4">
      {campo.opciones?.map((op) => {
        const tarjetas = filas.filter((f) => valorDe(f) === op.valor);
        const col = columnas.find((c) => c.valor === op.valor);
        // El total de la base, corregido con lo que se acaba de mover y el servidor aún no devolvió.
        const llegaron = filas.filter((f) => valorDe(f) === op.valor && guardado(f) !== op.valor);
        const salieron = filas.filter((f) => valorDe(f) !== op.valor && guardado(f) === op.valor);
        const total = (col?.total ?? 0) + llegaron.length - salieron.length;
        const importe = (l: FilaConNombres[]) => l.reduce((s, f) => s + Number(suma ? (f[suma] ?? 0) : 0), 0);
        const restantes = total - tarjetas.length;
        return (
          <section
            key={op.valor}
            aria-label={`${op.etiqueta}: ${total}`}
            onDragOver={(e) => {
              if (!editable) return;
              e.preventDefault();
              setSobre(op.valor);
            }}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setSobre(null);
            }}
            onDrop={(e) => {
              e.preventDefault();
              setSobre(null);
              setArrastrando(null);
              mover(e.dataTransfer.getData("text/plain"), op.valor);
            }}
            className={clsx(
              "flex max-h-[calc(100vh-17rem)] min-h-64 w-72 shrink-0 snap-start flex-col rounded-xl bg-slate-100/70 transition-[box-shadow,background-color] duration-150",
              sobre === op.valor && "bg-marca-50 ring-2 ring-marca-500",
            )}
          >
            <header className="px-3 pt-3 pb-2">
              <div className="flex items-center justify-between gap-2">
                <span className={clsx("rounded-full px-2.5 py-0.5 text-xs font-semibold", op.color ?? "bg-slate-200 text-slate-700")}>{op.etiqueta}</span>
                <span className="text-sm font-semibold tabular-nums text-slate-700">{formatoNumero(total)}</span>
              </div>
              {suma ? <p className="mt-1 text-xs text-slate-500">{formatoMoneda((col?.suma ?? 0) + importe(llegaron) - importe(salieron), moneda)}</p> : null}
            </header>
            <div className="desplazable flex min-h-24 flex-1 flex-col gap-2 overflow-y-auto p-2 pt-1">
              {tarjetas.length === 0 ? <p className="rounded-lg border border-dashed border-slate-300 px-3 py-6 text-center text-xs text-slate-500">{editable ? "Arrastra aquí una tarjeta" : "Sin registros"}</p> : null}
              {tarjetas.map((f) => (
                <article
                  key={f.id}
                  draggable={editable}
                  onDragStart={(e) => {
                    e.dataTransfer.setData("text/plain", f.id);
                    e.dataTransfer.effectAllowed = "move";
                    setArrastrando(f.id);
                  }}
                  onDragEnd={() => {
                    setArrastrando(null);
                    setSobre(null);
                  }}
                  className={clsx(
                    "animate-aparecer shrink-0 rounded-lg border border-slate-200 bg-white p-3 shadow-sm transition-[box-shadow,opacity,transform,border-color] duration-150 hover:border-slate-300 hover:shadow-md",
                    editable && "cursor-grab active:cursor-grabbing",
                    arrastrando === f.id && "scale-95 opacity-40",
                  )}
                >
                  <Link href={`/${app}/o/${objeto}/${f.id}`} draggable={false} className="line-clamp-2 text-sm font-semibold break-words text-slate-800 hover:text-marca-700">
                    {nombreVisible(def, f)}
                  </Link>
                  <dl className="mt-1.5 space-y-1 text-xs text-slate-600">
                    {secundarios.map((n) => {
                      const c = campoDe(def, n);
                      const v = f[n];
                      return c && v !== null && v !== undefined && v !== "" ? (
                        <div key={n} className="truncate">
                          <dt className="sr-only">{c.etiqueta}</dt>
                          <dd className="truncate">
                            <ValorCampo campo={c} fila={f} app={app} moneda={moneda} />
                          </dd>
                        </div>
                      ) : null;
                    })}
                  </dl>
                  {editable ? (
                    <label className="relative mt-2 flex items-center gap-1 text-xs text-slate-500 hover:text-slate-800">
                      <Icono nombre="ArrowRightLeft" className="size-3" />
                      <span aria-hidden>Mover</span>
                      <select aria-label={`Mover ${nombreVisible(def, f)} a`} value={valorDe(f)} onChange={(e) => mover(f.id, e.target.value)} className="absolute inset-0 w-full cursor-pointer opacity-0">
                        {campo.opciones?.map((o) => (
                          <option key={o.valor} value={o.valor}>
                            {o.etiqueta}
                          </option>
                        ))}
                      </select>
                    </label>
                  ) : null}
                </article>
              ))}
              {restantes > 0 && col ? (
                <Link href={col.href} className="shrink-0 rounded-lg px-3 py-2 text-center text-xs font-medium text-slate-600 hover:bg-white hover:text-marca-700">
                  Ver los otros {formatoNumero(restantes)}
                </Link>
              ) : null}
            </div>
          </section>
        );
      })}
    </div>
  );
}
