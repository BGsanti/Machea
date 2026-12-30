"use client";

import clsx from "clsx";
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent, type RefObject } from "react";
import { flushSync } from "react-dom";
import { Boton } from "@/ui/boton";
import { Icono } from "@/ui/icono";
import { buscarMenciones, type Mencion } from "../acciones";
import { Cosa, fichaDeCosa } from "../privacidad";
import { MAX_PREGUNTA } from "../tipos";
import { useMachi } from "./contexto";

const ICONOS: Record<Mencion["letra"], { icono: string; que: string }> = {
  L: { icono: "UserRound", que: "Lead" },
  P: { icono: "Users", que: "Equipo" },
  F: { icono: "ClipboardList", que: "Formulario" },
  K: { icono: "Share2", que: "Canal" },
  X: { icono: "Building2", que: "Empresa" },
};
/** «@lau» o «@laura gó» justo antes del cursor. */
const ARROBA = /(?:^|\s)@([^\s@]*(?: [^\s@]+)?)$/;

/** Pone un texto en la caja con el cursor donde sigue la frase, sin esperar a que React pinte: si no, lo que se teclea enseguida cae en otro lado. */
export function escribirEn(entrada: RefObject<HTMLTextAreaElement | null>, setTexto: (t: string) => void, texto: string, cursor = texto.length) {
  flushSync(() => setTexto(texto));
  entrada.current?.focus();
  entrada.current?.setSelectionRange(cursor, cursor);
}

/** Donde se le escribe a Machi. Con «@» se nombra un lead, una persona del equipo, un formulario o un canal sin que haya que buscarlo. */
export function Caja({ texto, setTexto, entrada, grande = false }: { texto: string; setTexto: (t: string) => void; entrada: RefObject<HTMLTextAreaElement | null>; grande?: boolean }) {
  const { conIa, paso, enviar, parar, charla } = useMachi();
  const [busca, setBusca] = useState<string | null>(null);
  const [opciones, setOpciones] = useState<Mencion[]>([]);
  const [activa, setActiva] = useState(0);
  const elegidas = useRef(new Map<string, Mencion>());
  const ocupado = paso !== null;
  const abierto = busca !== null && opciones.length > 0;

  useEffect(() => {
    if (busca === null) return setOpciones([]);
    let vigente = true;
    const t = window.setTimeout(async () => {
      const r = await buscarMenciones(busca).catch(() => []);
      if (!vigente) return;
      setOpciones(r);
      setActiva(0);
    }, 180);
    return () => {
      vigente = false;
      window.clearTimeout(t);
    };
  }, [busca]);

  const mirar = (v: string, cursor: number) => setBusca(conIa ? (v.slice(0, cursor).match(ARROBA)?.[1] ?? null) : null);
  function elegir(x: Mencion) {
    const cursor = entrada.current?.selectionStart ?? texto.length;
    const inicio = texto.slice(0, cursor).lastIndexOf("@");
    elegidas.current.set(x.nombre, x);
    escribirEn(entrada, setTexto, `${texto.slice(0, inicio)}@${x.nombre} ${texto.slice(cursor).trimStart()}`, inicio + x.nombre.length + 2);
    setBusca(null);
  }
  function mandar() {
    if (!texto.trim() || ocupado) return;
    const boveda = structuredClone(charla.boveda);
    let t = texto;
    // Los nombres largos primero: «@Ana Ruiz Mora» antes que «@Ana Ruiz».
    for (const [nombre, x] of [...elegidas.current].sort((a, b) => b[0].length - a[0].length)) if (t.includes(`@${nombre}`)) t = t.split(`@${nombre}`).join(`[${fichaDeCosa(new Cosa(x.letra, x.id, x.nombre), boveda)}]`);
    elegidas.current.clear();
    setTexto("");
    setBusca(null);
    void enviar(t, { boveda });
  }
  const tecla = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.nativeEvent.isComposing) return;
    if (abierto) {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        setActiva((a) => (a + (e.key === "ArrowDown" ? 1 : opciones.length - 1)) % opciones.length);
        return;
      }
      if (e.key === "Enter" || e.key === "Tab") {
        e.preventDefault();
        elegir(opciones[activa]!);
        return;
      }
      if (e.key === "Escape") {
        e.stopPropagation();
        setBusca(null);
        return;
      }
    }
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      mandar();
    }
  };

  return (
    <form
      onSubmit={(e: FormEvent) => {
        e.preventDefault();
        mandar();
      }}
      className="relative"
    >
      {abierto ? (
        <ul id="machi-menciones" role="listbox" aria-label="Nombrar algo del CRM" className={clsx("animate-aparecer absolute inset-x-0 z-20 max-h-64 overflow-y-auto rounded-xl border border-slate-200 bg-white p-1 shadow-xl", grande ? "top-full mt-1" : "bottom-full mb-1")}>
          {opciones.map((x, i) => (
            <li
              key={`${x.letra}${x.id}`}
              id={`machi-mencion-${i}`}
              role="option"
              aria-selected={i === activa}
              onMouseDown={(e) => {
                e.preventDefault();
                elegir(x);
              }}
              onMouseEnter={() => setActiva(i)}
              className={clsx("flex cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm text-slate-700", i === activa && "bg-slate-100")}
            >
              <Icono nombre={ICONOS[x.letra].icono} className="size-4 shrink-0 text-slate-400" />
              <span className="min-w-0 flex-1 truncate">{x.nombre}</span>
              <span className="text-xs text-slate-500">{ICONOS[x.letra].que}</span>
            </li>
          ))}
        </ul>
      ) : null}
      <div className={clsx("flex items-end gap-2 rounded-2xl border border-slate-200 bg-white p-2 transition-[border-color,box-shadow] focus-within:border-marca-600", grande && "shadow-sm focus-within:shadow-md")}>
        <textarea
          id="machi-caja"
          ref={entrada}
          value={texto}
          onChange={(e) => {
            setTexto(e.target.value);
            mirar(e.target.value, e.target.selectionStart);
          }}
          onBlur={() => setBusca(null)}
          onKeyDown={tecla}
          rows={grande ? 2 : 1}
          maxLength={MAX_PREGUNTA}
          aria-label="Escríbele a Machi"
          aria-autocomplete="list"
          aria-expanded={abierto}
          aria-controls={abierto ? "machi-menciones" : undefined}
          aria-activedescendant={abierto ? `machi-mencion-${activa}` : undefined}
          placeholder={conIa ? (grande ? "Pídeme algo. Con @ nombras un lead, a alguien del equipo o un formulario." : "Pregunta o pide algo…") : "¿Cómo hago para…?"}
          className="desplazable field-sizing-content max-h-40 min-h-9 min-w-0 flex-1 resize-none bg-transparent px-2 py-1.5 text-base text-slate-800 shadow-none! outline-none! placeholder:text-slate-400 sm:text-sm"
        />
        {ocupado ? (
          <Boton onClick={parar} aria-label="Parar" title="Parar" icono="Square" className="size-9 shrink-0 px-0 [&_svg]:size-3.5 [&_svg]:shrink-0" />
        ) : (
          <Boton type="submit" variante="primario" disabled={!texto.trim()} aria-label="Enviar" title="Enviar" icono="Send" className="size-9 shrink-0 px-0 [&_svg]:size-4 [&_svg]:shrink-0" />
        )}
      </div>
    </form>
  );
}
