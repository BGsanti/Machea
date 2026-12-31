"use client";

import clsx from "clsx";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { num } from "@/crm/creditos/tarifas";
import { Boton } from "@/ui/boton";
import { Flotante } from "@/ui/flotante";
import { Icono } from "@/ui/icono";
import { sinAcentos } from "@/crm/servidor/texto";
import { porFecha, tituloDeCharla, type Charla } from "../charlas";
import { Caja, escribirEn } from "./caja";
import { CaraMachi } from "./cara";
import { useMachi } from "./contexto";
import { Conversacion } from "./conversacion";
import { acciones, encargos } from "./sugerencias";
import { VistaPrevia } from "./vista-previa";

const AVISO = "Machi puede equivocarse: revisa lo importante. Los teléfonos y correos no se envían a la IA.";

/** La pestaña de Machi: pedirle cosas, ver al lado lo que prepara y volver a charlas anteriores. */
export function PaginaMachi({ perfil, creditos }: { perfil: string; creditos: { usados: number; tope: number | null } | null }) {
  const { charla, conIa, vista, verVista, nueva, nombre, rol, gesto, enviar } = useMachi();
  const [texto, setTexto] = useState("");
  const entrada = useRef<HTMLTextAreaElement>(null);
  const cerrarVista = useCallback(() => verVista(null), [verVista]);
  useEffect(() => {
    if (window.matchMedia("(min-width: 640px)").matches) entrada.current?.focus();
  }, [charla.id]);

  const empezar = (t: string) => escribirEn(entrada, setTexto, t);
  const vacia = !charla.mensajes.length;

  return (
    <main className="flex min-h-0 flex-1">
      <BarraCharlas estrecha={Boolean(vista)} />
      <div className={clsx("flex min-w-0 flex-1 flex-col", vista && "has-[~[data-completa]]:hidden")}>
        <div className={clsx("flex h-12 shrink-0 items-center gap-1 border-b border-slate-200 bg-white px-3 sm:px-4", vacia && !vista && "lg:hidden")}>
          <h1 className="min-w-0 flex-1 truncate font-sans! text-sm! font-medium! text-slate-700">{vacia ? "Charla nueva" : tituloDeCharla(charla)}</h1>
          {creditos ? (
            <Link href="/consumo" title="Créditos usados este mes" className="mr-1 hidden rounded-full border border-slate-200 px-2.5 py-1 text-xs text-slate-500 tabular-nums hover:bg-slate-50 md:block">
              {num(creditos.usados)}
              {creditos.tope !== null ? ` / ${num(creditos.tope)}` : ""} créditos
            </Link>
          ) : null}
          <span className={clsx("flex items-center gap-1", vista ? "2xl:hidden" : "lg:hidden")}>
            <Historial />
            <Boton tamano="sm" icono="SquarePen" onClick={nueva} disabled={vacia}>
              Charla nueva
            </Boton>
          </span>
        </div>
        <div className="desplazable min-h-0 flex-1 overflow-y-auto">
          {vacia ? (
            <div className="mx-auto max-w-3xl px-4 py-8 sm:py-12">
              <div className="flex flex-col items-center text-center">
                <CaraMachi gesto={gesto} tam={104} />
                <h2 className="mt-3 text-2xl font-semibold tracking-tight text-slate-800 sm:text-3xl">Hola, {nombre.split(" ")[0]}. ¿Qué hacemos hoy?</h2>
                <p className="mt-2 max-w-lg text-sm text-slate-600">
                  {conIa ? "Toca un botón o pídemelo con tus palabras. No tienes que saber usar el CRM: lo hago yo o te voy guiando." : "Toca un botón y lo hacemos juntos."}
                </p>
              </div>
              <ul className="mt-6 grid grid-cols-1 gap-2 min-[420px]:grid-cols-2 sm:grid-cols-3">
                {acciones(rol, conIa).map((x) => (
                  <li key={x.texto}>
                    <button type="button" onClick={() => enviar(x.texto, { atajo: x.atajo })} className="flex h-full w-full items-start gap-3 rounded-xl border border-slate-200 bg-white p-3.5 text-left transition-colors hover:border-marca-500 hover:bg-marca-50 sm:block">
                      <Icono nombre={x.icono} className="size-5 shrink-0 text-marca-600" />
                      <span className="min-w-0 sm:mt-2 sm:block">
                        <span className="block text-sm font-semibold text-slate-800">{x.texto}</span>
                        <span className="mt-0.5 block text-xs text-slate-500">{x.que}</span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
              <div className="mt-5">
                <Caja texto={texto} setTexto={setTexto} entrada={entrada} grande />
              </div>
              {conIa ? (
                <ul className="mt-3 flex flex-wrap justify-center gap-2" aria-label="Frases para empezar">
                  {encargos(rol, perfil).map((e) => (
                    <li key={e.titulo}>
                      <button type="button" onClick={() => empezar(e.empieza)} className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:border-slate-300 hover:bg-slate-50">
                        <Icono nombre={e.icono} className="size-3.5 text-slate-400" /> {e.titulo}
                      </button>
                    </li>
                  ))}
                </ul>
              ) : null}
              {conIa ? <p className="mt-6 text-center text-[11px] text-slate-500">{AVISO}</p> : null}
            </div>
          ) : (
            <div className="mx-auto max-w-2xl px-4 py-6">
              <Conversacion alVer={verVista} />
            </div>
          )}
        </div>
        {vacia ? null : (
          <div className="shrink-0 px-4 pb-3">
            <div className="mx-auto max-w-2xl">
              <Caja texto={texto} setTexto={setTexto} entrada={entrada} />
              {conIa ? <p className="mt-2 text-center text-[11px] text-slate-500">{AVISO}</p> : null}
            </div>
          </div>
        )}
      </div>
      {vista ? <VistaPrevia vista={vista} alCerrar={cerrarVista} /> : null}
    </main>
  );
}

function ListaCharlas({ charlas, alAbrir }: { charlas: Charla[]; alAbrir?: () => void }) {
  const { abrir, borrar, charla } = useMachi();
  return (
    <>
      {porFecha(charlas).map((g) => (
        <div key={g.grupo} className="mt-3">
          <p className="text-xs text-slate-500">{g.grupo}</p>
          <ul className="mt-1">
            {g.charlas.map((c) => (
              <li key={c.id} className={clsx("group flex items-center rounded-lg hover:bg-slate-200/60", c.id === charla.id && "bg-slate-200/60")}>
                <button
                  type="button"
                  onClick={() => {
                    if (c.id !== charla.id) abrir(c);
                    alAbrir?.();
                  }}
                  className="flex min-w-0 flex-1 items-center gap-2.5 px-2 py-2 text-left text-sm text-slate-700"
                >
                  <Icono nombre="MessageSquare" className="size-4 shrink-0 text-slate-400" />
                  <span className="min-w-0 flex-1 truncate">{tituloDeCharla(c)}</span>
                </button>
                <button type="button" onClick={() => borrar(c.id)} aria-label={`Borrar la charla «${tituloDeCharla(c)}»`} title="Borrar" className="mr-1 rounded-full p-1.5 text-slate-400 hover:bg-slate-200 hover:text-slate-700 focus-visible:opacity-100 sm:opacity-0 sm:group-hover:opacity-100">
                  <Icono nombre="Trash2" className="size-3.5" />
                </button>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </>
  );
}

/** Las charlas, siempre a la vista en el computador. Con algo abierto al lado, solo si queda espacio. */
function BarraCharlas({ estrecha }: { estrecha: boolean }) {
  const { nueva, charla } = useMachi();
  return (
    <aside aria-label="Tus charlas" className={clsx("w-60 shrink-0 flex-col border-r border-slate-200 bg-(--fondo-lateral) max-lg:hidden", estrecha ? "hidden 2xl:flex" : "flex")}>
      <div className="p-3">
        <Boton icono="Plus" onClick={nueva} disabled={!charla.mensajes.length} className="w-full justify-center">
          Charla nueva
        </Boton>
      </div>
      <div className="desplazable min-h-0 flex-1 overflow-y-auto px-2 pb-3">
        <BuscarCharlas />
      </div>
      <p className="border-t border-slate-200 p-3 text-[11px] leading-snug text-slate-500">Quedan 30 días en este navegador, sin teléfonos ni correos, y se borran al cerrar sesión.</p>
    </aside>
  );
}

function BuscarCharlas({ alAbrir }: { alAbrir?: () => void }) {
  const { charlas } = useMachi();
  const [q, setQ] = useState("");
  const t = sinAcentos(q.trim());
  const lista = t ? charlas.filter((c) => sinAcentos(tituloDeCharla(c)).includes(t)) : charlas;
  if (!charlas.length) return <p className="px-2 py-6 text-center text-sm text-slate-500">Aquí quedan tus charlas.</p>;
  return (
    <>
      {charlas.length > 5 ? <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar una charla" aria-label="Buscar una charla" className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-base text-slate-800 placeholder:text-slate-400 sm:text-sm" /> : null}
      {lista.length ? <ListaCharlas charlas={lista} alAbrir={alAbrir} /> : <p className="py-6 text-center text-sm text-slate-500">No hay charlas con ese nombre.</p>}
    </>
  );
}

function Historial() {
  const [abierto, setAbierto] = useState(false);
  const boton = useRef<HTMLButtonElement>(null);
  const cerrar = () => setAbierto(false);
  return (
    <>
      <button ref={boton} type="button" onClick={() => setAbierto(!abierto)} aria-expanded={abierto} aria-label="Tus charlas" title="Tus charlas" className="rounded-full p-2 text-slate-500 hover:bg-slate-100">
        <Icono nombre="History" className="size-4" />
      </button>
      {abierto ? (
        <Flotante boton={boton} alCerrar={cerrar} ancho={340} etiqueta="Tus charlas" className="p-2">
          <div className="desplazable max-h-96 overflow-y-auto">
            <BuscarCharlas alAbrir={cerrar} />
          </div>
        </Flotante>
      ) : null}
    </>
  );
}
