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
import { encargos, sugerencias } from "./sugerencias";
import { VistaPrevia } from "./vista-previa";

const AVISO = "Machi puede equivocarse: revisa lo importante. Los teléfonos y correos no se envían a la IA.";

/** La pestaña de Machi: pedirle cosas, ver al lado lo que prepara y volver a charlas anteriores. */
export function PaginaMachi({ perfil, creditos }: { perfil: string; creditos: { usados: number; tope: number | null } | null }) {
  const { charla, charlas, conIa, vista, verVista, nueva, nombre, rol, gesto, enviar } = useMachi();
  const [texto, setTexto] = useState("");
  const entrada = useRef<HTMLTextAreaElement>(null);
  const cerrarVista = useCallback(() => verVista(null), [verVista]);
  useEffect(() => {
    if (window.matchMedia("(min-width: 640px)").matches) entrada.current?.focus();
  }, [charla.id]);

  const empezar = (t: string) => escribirEn(entrada, setTexto, t);

  if (!charla.mensajes.length)
    return (
      <main className="desplazable min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-3xl px-4 py-8 sm:py-12">
          <div className="flex flex-col items-center text-center">
            <CaraMachi gesto={gesto} tam={104} />
            <h1 className="mt-3 text-2xl font-semibold tracking-tight text-slate-800 sm:text-3xl">Hola, {nombre.split(" ")[0]}. ¿Qué hacemos hoy?</h1>
            <p className="mt-2 max-w-lg text-sm text-slate-600">
              {conIa ? "Pídeme lo que harías tú en el CRM. Antes de cambiar algo te lo muestro, y solo pasa si confirmas." : "Por ahora contesto con botones y te explico cómo se hace cada cosa."}
            </p>
          </div>
          <div className="mt-6">
            <Caja texto={texto} setTexto={setTexto} entrada={entrada} grande />
          </div>
          {conIa ? (
            <ul className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3">
              {encargos(rol, perfil).map((e) => (
                <li key={e.titulo}>
                  <button type="button" onClick={() => empezar(e.empieza)} className="h-full w-full rounded-xl border border-slate-200 bg-white p-3 text-left transition-colors hover:border-slate-300 hover:bg-slate-50">
                    <Icono nombre={e.icono} className="size-4 text-marca-600" />
                    <span className="mt-2 block text-sm font-medium text-slate-800">{e.titulo}</span>
                    <span className="mt-0.5 block text-xs text-slate-500">{e.ejemplo}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
          <ul className="mt-3 flex flex-wrap justify-center gap-2">
            {sugerencias(rol, conIa, false).map((s) => (
              <li key={s.texto}>
                <button type="button" onClick={() => enviar(s.texto, { atajo: s.atajo })} className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:border-slate-300 hover:bg-slate-50">
                  <Icono nombre={s.icono} className="size-3.5 text-slate-400" /> {s.texto}
                </button>
              </li>
            ))}
          </ul>
          {charlas.length ? (
            <section className="mt-10" aria-labelledby="machi-recientes">
              <h2 id="machi-recientes" className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
                Charlas recientes
              </h2>
              <ListaCharlas charlas={charlas.slice(0, 5)} />
              <p className="mt-3 text-xs text-slate-500">Quedan 30 días en este navegador, sin teléfonos ni correos, y se borran al cerrar sesión.</p>
            </section>
          ) : null}
          {conIa ? <p className="mt-6 text-center text-[11px] text-slate-500">{AVISO}</p> : null}
        </div>
      </main>
    );

  return (
    <main className="flex min-h-0 flex-1">
      <div className={clsx("flex min-w-0 flex-1 flex-col", vista && "has-[~[data-completa]]:hidden")}>
        <div className="flex h-12 shrink-0 items-center gap-1 border-b border-slate-200 bg-white px-3 sm:px-4">
          <Boton variante="fantasma" tamano="sm" icono="ChevronLeft" onClick={nueva} aria-label="Volver al inicio de Machi" className="px-2" />
          <h1 className="min-w-0 flex-1 truncate font-sans! text-sm! font-medium! text-slate-700">{tituloDeCharla(charla)}</h1>
          {creditos ? (
            <Link href="/consumo" title="Créditos usados este mes" className="mr-1 hidden rounded-full border border-slate-200 px-2.5 py-1 text-xs text-slate-500 tabular-nums hover:bg-slate-50 md:block">
              {num(creditos.usados)}
              {creditos.tope !== null ? ` / ${num(creditos.tope)}` : ""} créditos
            </Link>
          ) : null}
          <Historial />
          <Boton tamano="sm" icono="SquarePen" onClick={nueva} aria-label="Charla nueva">
            <span className="max-sm:hidden">Charla nueva</span>
          </Boton>
        </div>
        <div className="desplazable min-h-0 flex-1 overflow-y-auto">
          <div className="mx-auto max-w-2xl px-4 py-6">
            <Conversacion alVer={verVista} />
          </div>
        </div>
        <div className="shrink-0 px-4 pb-3">
          <div className="mx-auto max-w-2xl">
            <Caja texto={texto} setTexto={setTexto} entrada={entrada} />
            {conIa ? <p className="mt-2 text-center text-[11px] text-slate-500">{AVISO}</p> : null}
          </div>
        </div>
      </div>
      {vista ? <VistaPrevia vista={vista} alCerrar={cerrarVista} /> : null}
    </main>
  );
}

const HORA = new Intl.DateTimeFormat("es-CO", { hour: "numeric", minute: "2-digit" });
const DIA = new Intl.DateTimeFormat("es-CO", { day: "numeric", month: "short" });

function ListaCharlas({ charlas, alAbrir }: { charlas: Charla[]; alAbrir?: () => void }) {
  const { abrir, borrar, charla } = useMachi();
  return (
    <>
      {porFecha(charlas).map((g) => (
        <div key={g.grupo} className="mt-3">
          <p className="text-xs text-slate-500">{g.grupo}</p>
          <ul className="mt-1">
            {g.charlas.map((c) => (
              <li key={c.id} className={clsx("group flex items-center rounded-lg hover:bg-slate-100", c.id === charla.id && "bg-slate-100")}>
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
                  <span className="shrink-0 text-xs text-slate-500">{(g.grupo === "Hoy" || g.grupo === "Ayer" ? HORA : DIA).format(c.actualizada)}</span>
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

function Historial() {
  const { charlas } = useMachi();
  const [abierto, setAbierto] = useState(false);
  const [q, setQ] = useState("");
  const boton = useRef<HTMLButtonElement>(null);
  const cerrar = () => {
    setAbierto(false);
    setQ("");
  };
  const t = sinAcentos(q.trim());
  const lista = t ? charlas.filter((c) => sinAcentos(tituloDeCharla(c)).includes(t)) : charlas;
  return (
    <>
      <button ref={boton} type="button" onClick={() => setAbierto(!abierto)} aria-expanded={abierto} aria-label="Charlas anteriores" title="Charlas anteriores" className="rounded-full p-2 text-slate-500 hover:bg-slate-100">
        <Icono nombre="History" className="size-4" />
      </button>
      {abierto ? (
        <Flotante boton={boton} alCerrar={cerrar} ancho={340} etiqueta="Charlas anteriores" className="p-2">
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar una charla" aria-label="Buscar una charla" className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-base text-slate-800 placeholder:text-slate-400 sm:text-sm" />
          <div className="desplazable max-h-80 overflow-y-auto">{lista.length ? <ListaCharlas charlas={lista} alAbrir={cerrar} /> : <p className="py-6 text-center text-sm text-slate-500">No hay charlas con ese nombre.</p>}</div>
        </Flotante>
      ) : null}
    </>
  );
}
