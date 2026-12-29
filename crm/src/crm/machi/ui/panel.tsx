"use client";

import clsx from "clsx";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { puede } from "@/auth/permisos";
import { avisar } from "@/ui/avisos";
import { Boton } from "@/ui/boton";
import { Icono } from "@/ui/icono";
import { confirmarPropuesta, pedirAtajo } from "../acciones";
import { EVENTO_MACHI } from "../evento";
import { aTexto, trozos } from "../privacidad";
import { bovedaVacia, MAX_PREGUNTA, type Boveda, type Enlace, type Evento, type Propuesta, type Respuesta } from "../tipos";
import { CaraMachi, type Gesto } from "./cara";

type EstadoPropuesta = "pendiente" | "guardando" | "hecha" | "descartada";
interface Mensaje {
  id: string;
  de: "persona" | "machi";
  texto: string;
  enlaces?: Enlace[];
  propuesta?: Propuesta;
  estado?: EstadoPropuesta;
  fallo?: boolean;
}
interface Charla {
  mensajes: Mensaje[];
  boveda: Boveda;
}
const vacia = (): Charla => ({ mensajes: [], boveda: bovedaVacia() });
const nuevoId = () => Math.random().toString(36).slice(2);
const MAX_GUARDADOS = 40;

interface Sugerencia {
  texto: string;
  icono: string;
  atajo?: string;
}
function sugerencias(rol: string, conIa: boolean, enLead: boolean): Sugerencia[] {
  const s: (Sugerencia | false)[] = [
    conIa && enLead && { texto: "Resúmeme este lead", icono: "UserRound" },
    { texto: "¿Cómo va mi día?", icono: "CalendarCheck", atajo: "hoy" },
    { texto: "¿A quién llamo primero?", icono: "Phone", atajo: "llamar" },
    { texto: "¿Qué leads puedo retomar?", icono: "RotateCcw", atajo: "reactivar" },
    conIa && puede(rol, "formularios") && { texto: "¿Qué canal nos trajo más citas este mes?", icono: "Share2" },
    conIa && puede(rol, "formularios") && { texto: "Créame un formulario para un proyecto nuevo", icono: "ClipboardList" },
    !conIa && puede(rol, "formularios") && { texto: "¿Cómo creo un formulario?", icono: "ClipboardList", atajo: "ayuda:formularios" },
    !conIa && puede(rol, "importar") && { texto: "¿Cómo subo un Excel con leads?", icono: "Upload", atajo: "ayuda:importar" },
    { texto: "¿Cómo encuentro algo rápido?", icono: "Search", atajo: "ayuda:buscar" },
  ];
  return s.filter((x) => x !== false).slice(0, 6);
}

/** Lo que se le cuenta a Machi de los turnos anteriores, con lo que pasó con cada propuesta. */
const historialDe = (m: Mensaje[]) =>
  m
    .filter((x) => !x.fallo)
    .slice(-10)
    .map((x) => ({ de: x.de, texto: (x.propuesta ? `${x.texto}\n(Propuse «${x.propuesta.titulo}»: ${x.estado === "hecha" ? "la persona confirmó y ya quedó hecho" : x.estado === "descartada" ? "la persona la descartó" : "sin confirmar"}.)` : x.texto).slice(0, 4000) }));

export function PanelMachi({ usuarioId, nombre, rol, conIa }: { usuarioId: string; nombre: string; rol: string; conIa: boolean }) {
  const ruta = usePathname();
  const router = useRouter();
  const [abierto, setAbierto] = useState(false);
  const [charla, setCharla] = useState<Charla>(vacia);
  const [texto, setTexto] = useState("");
  const [paso, setPaso] = useState<string | null>(null);
  const [gesto, setGesto] = useState<Gesto>("saluda");
  const corte = useRef<AbortController | null>(null);
  const entrada = useRef<HTMLTextAreaElement>(null);
  const final = useRef<HTMLDivElement>(null);
  const antes = useRef<Element | null>(null);
  const clave = `machi:${usuarioId}`;
  const ocupado = paso !== null;
  const leadAbierto = ruta.match(/^\/ventas\/o\/candidatos\/([0-9a-f-]{36})$/i)?.[1] ?? null;

  // La charla vive en esta pestaña: se conserva al recargar y se borra al cerrarla.
  useEffect(() => {
    try {
      const g = JSON.parse(sessionStorage.getItem(clave) ?? "null") as (Charla & { abierto?: boolean }) | null;
      if (!g) return;
      setCharla({ boveda: g.boveda, mensajes: g.mensajes.map((m) => (m.estado === "guardando" ? { ...m, estado: "pendiente" } : m)) });
      if (g.abierto && window.innerWidth >= 1280) setAbierto(true);
    } catch {}
  }, [clave]);
  useEffect(() => {
    if (!charla.mensajes.length && !abierto) return;
    try {
      sessionStorage.setItem(clave, JSON.stringify({ ...charla, mensajes: charla.mensajes.slice(-MAX_GUARDADOS), abierto }));
    } catch {}
  }, [charla, abierto, clave]);

  const cerrar = useCallback(() => {
    setAbierto(false);
    if (antes.current instanceof HTMLElement) antes.current.focus();
  }, []);
  useEffect(() => {
    const alternar = () =>
      setAbierto((a) => {
        if (!a) antes.current = document.activeElement;
        return !a;
      });
    const tecla = (e: globalThis.KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "j") {
        e.preventDefault();
        alternar();
      }
    };
    window.addEventListener(EVENTO_MACHI, alternar);
    window.addEventListener("keydown", tecla);
    return () => {
      window.removeEventListener(EVENTO_MACHI, alternar);
      window.removeEventListener("keydown", tecla);
    };
  }, []);
  // En el celular no se abre el teclado solo: taparía las sugerencias.
  useEffect(() => {
    if (abierto && window.matchMedia("(min-width: 640px)").matches) entrada.current?.focus();
  }, [abierto]);
  // Al tocar un lead desde el celular, el panel se quita para dejar ver la ficha.
  useEffect(() => {
    if (window.innerWidth < 1280) setAbierto(false);
  }, [ruta]);
  useEffect(() => {
    final.current?.scrollIntoView({ block: "end" });
  }, [charla.mensajes, paso, abierto]);
  useEffect(() => () => corte.current?.abort(), []);

  const animar = (g: Gesto, ms = 2600) => {
    setGesto(g);
    window.setTimeout(() => setGesto((x) => (x === g ? "quieto" : x)), ms);
  };
  const cambiar = (id: string, c: Partial<Mensaje>) => setCharla((x) => ({ ...x, mensajes: x.mensajes.map((m) => (m.id === id ? { ...m, ...c } : m)) }));
  const agregar = (m: Omit<Mensaje, "id">, boveda?: Boveda) => setCharla((x) => ({ boveda: boveda ?? x.boveda, mensajes: [...x.mensajes, { ...m, id: nuevoId() }] }));
  const recibir = (r: Respuesta) => {
    agregar({ de: "machi", texto: r.texto, enlaces: r.enlaces, propuesta: r.propuesta, estado: r.propuesta ? "pendiente" : undefined }, r.boveda);
    animar("habla");
  };
  const fallar = (t: string) => {
    agregar({ de: "machi", texto: t, fallo: true });
    setGesto("quieto");
  };

  async function preguntar(pregunta: string) {
    const control = new AbortController();
    corte.current = control;
    const r = await fetch(`${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/api/machi`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ pregunta, historial: historialDe(charla.mensajes), boveda: charla.boveda, leadAbierto }),
      signal: control.signal,
    });
    if (!r.body) throw new Error("sin cuerpo");
    const lector = r.body.pipeThrough(new TextDecoderStream()).getReader();
    let resto = "";
    let contesto = false;
    const atender = (linea: string) => {
      if (!linea.trim()) return;
      const e = JSON.parse(linea) as Evento;
      if (e.t === "paso") setPaso(e.texto);
      else {
        contesto = true;
        if (e.t === "respuesta") recibir(e);
        else fallar(e.texto);
      }
    };
    for (;;) {
      const { value, done } = await lector.read();
      resto += value ?? "";
      const lineas = resto.split("\n");
      resto = lineas.pop() ?? "";
      lineas.forEach(atender);
      if (done) break;
    }
    atender(resto);
    if (!contesto) throw new Error("sin respuesta");
  }

  async function enviar(pregunta: string, atajo?: string) {
    const limpia = pregunta.trim();
    if (!limpia || ocupado) return;
    setTexto("");
    agregar({ de: "persona", texto: limpia });
    setPaso("");
    setGesto("piensa");
    try {
      if (atajo) {
        const r = await pedirAtajo(atajo, charla.boveda);
        if (r.ok) recibir(r.respuesta);
        else fallar(r.mensaje);
      } else await preguntar(limpia);
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") fallar("Lo dejé ahí.");
      else fallar("No pude conectarme. Revisa tu internet e intenta de nuevo.");
    } finally {
      corte.current = null;
      setPaso(null);
    }
  }

  async function confirmar(m: Mensaje) {
    if (!m.propuesta || m.estado !== "pendiente") return;
    cambiar(m.id, { estado: "guardando" });
    try {
      const { id, herramienta, args } = m.propuesta;
      const r = await confirmarPropuesta({ id, herramienta, args });
      if (!r.ok) {
        cambiar(m.id, { estado: "pendiente" });
        fallar(r.mensaje);
        return;
      }
      cambiar(m.id, { estado: "hecha" });
      agregar({ de: "machi", texto: r.mensaje, enlaces: r.enlace ? [r.enlace] : undefined });
      animar("feliz");
      router.refresh();
    } catch {
      cambiar(m.id, { estado: "pendiente" });
      fallar("No pude guardarlo. Revisa tu internet e intenta de nuevo.");
    }
  }

  async function copiar(m: Mensaje) {
    try {
      await navigator.clipboard.writeText(aTexto(m.texto, charla.boveda));
      avisar("Copiado.");
    } catch {
      avisar("No se pudo copiar.", "error");
    }
  }

  function empezarDeNuevo() {
    corte.current?.abort();
    setCharla(vacia());
    try {
      sessionStorage.removeItem(clave);
    } catch {}
    animar("saluda", 3400);
    entrada.current?.focus();
  }

  if (!abierto) return null;
  const inicio = charla.mensajes.length === 0;
  const tecla = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void enviar(texto);
    }
  };

  return (
    <>
      <button type="button" tabIndex={-1} aria-label="Cerrar a Machi" onClick={cerrar} className="fixed inset-0 z-40 hidden cursor-default bg-black/30 sm:block xl:hidden" />
      <aside
        aria-label="Machi, tu asistente"
        onKeyDown={(e) => e.key === "Escape" && cerrar()}
        className="animate-entra-lado fixed inset-0 z-50 flex flex-col bg-white sm:left-auto sm:w-[400px] sm:border-l sm:border-slate-200 sm:shadow-2xl xl:static xl:z-auto xl:w-[380px] xl:shrink-0 xl:shadow-none"
      >
        <div className="flex h-14 shrink-0 items-center gap-2.5 border-b border-slate-200 px-3">
          <CaraMachi gesto={inicio ? "quieto" : gesto} tam={40} />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-slate-800">Machi</p>
            <p className="truncate text-xs text-slate-500">{conIa ? "Tu asistente en Machea" : "Ayuda y accesos rápidos"}</p>
          </div>
          {!inicio ? (
            <button type="button" onClick={empezarDeNuevo} className="rounded-full p-2 text-slate-500 hover:bg-slate-100" aria-label="Empezar una charla nueva" title="Charla nueva">
              <Icono nombre="RefreshCw" className="size-4" />
            </button>
          ) : null}
          <button type="button" onClick={cerrar} className="rounded-full p-2 text-slate-500 hover:bg-slate-100" aria-label="Cerrar a Machi" title="Cerrar">
            <Icono nombre="X" className="size-5" />
          </button>
        </div>

        <div className="desplazable min-h-0 flex-1 overflow-y-auto px-4 py-4">
          {inicio ? (
            <div>
              <CaraMachi gesto={gesto} tam={112} />
              <p className="mt-2 text-lg font-semibold text-slate-800">Hola, {nombre.split(" ")[0]}</p>
              <p className="mt-1 text-sm text-slate-600">
                {conIa ? "Pregúntame por tus leads o tu agenda, o pídeme que cree algo. Antes de cambiar cualquier cosa, te la muestro para que confirmes." : "Toca un botón o pregúntame cómo se hace algo en el CRM."}
              </p>
              <ul className="mt-4 space-y-1.5">
                {sugerencias(rol, conIa, Boolean(leadAbierto)).map((s) => (
                  <li key={s.texto}>
                    <button type="button" onClick={() => enviar(s.texto, s.atajo)} className="flex w-full items-center gap-2.5 rounded-xl border border-slate-200 px-3 py-2.5 text-left text-sm text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-50">
                      <Icono nombre={s.icono} className="size-4 shrink-0 text-marca-600" />
                      {s.texto}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <div className="space-y-4" role="log" aria-live="polite">
              {charla.mensajes.map((m) =>
                m.de === "persona" ? (
                  <p key={m.id} className="animate-subir ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-md bg-slate-100 px-3.5 py-2 text-sm break-words whitespace-pre-wrap text-slate-800">
                    {m.texto}
                  </p>
                ) : (
                  <div key={m.id} className="animate-subir group text-sm text-slate-700">
                    <Texto texto={m.texto} boveda={charla.boveda} />
                    {m.propuesta ? <Tarjeta m={m} alConfirmar={() => confirmar(m)} alDescartar={() => cambiar(m.id, { estado: "descartada" })} /> : null}
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      {m.enlaces?.map((e) => (
                        <Link key={e.href} href={e.href} className="inline-flex items-center gap-1 rounded-full border border-slate-200 px-3 py-1.5 text-xs font-medium text-marca-700 hover:bg-slate-50">
                          {e.texto} <Icono nombre="ArrowRight" className="size-3" />
                        </Link>
                      ))}
                      {!m.fallo && !m.propuesta && m.texto.length > 60 ? (
                        <button type="button" onClick={() => copiar(m)} className="inline-flex items-center gap-1 rounded-full px-2 py-1.5 text-xs text-slate-500 hover:bg-slate-100">
                          <Icono nombre="Copy" className="size-3" /> Copiar
                        </button>
                      ) : null}
                    </div>
                  </div>
                ),
              )}
              {ocupado ? (
                <p className="flex items-center gap-2 text-sm text-slate-500" role="status">
                  <Icono nombre="LoaderCircle" className="size-4 animate-spin" /> {paso ? `${paso}…` : "Pensando…"}
                </p>
              ) : null}
            </div>
          )}
          <div ref={final} />
        </div>

        <form
          onSubmit={(e: FormEvent) => {
            e.preventDefault();
            void enviar(texto);
          }}
          className="shrink-0 border-t border-slate-200 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
        >
          <div className="flex items-end gap-2">
            <textarea
              ref={entrada}
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
              onKeyDown={tecla}
              rows={1}
              maxLength={MAX_PREGUNTA}
              aria-label="Escríbele a Machi"
              placeholder={conIa ? "Pregunta o pide algo…" : "¿Cómo hago para…?"}
              className="desplazable field-sizing-content max-h-32 min-h-10 min-w-0 flex-1 resize-none rounded-xl border border-slate-200 bg-white px-3 py-2 text-base text-slate-800 placeholder:text-slate-400 sm:text-sm"
            />
            {ocupado && corte.current ? (
              <Boton onClick={() => corte.current?.abort()} aria-label="Parar" title="Parar" icono="X" className="size-10 shrink-0 px-0 [&_svg]:size-4 [&_svg]:shrink-0" />
            ) : (
              <Boton type="submit" variante="primario" disabled={!texto.trim() || ocupado} aria-label="Enviar" title="Enviar" icono="Send" className="size-10 shrink-0 px-0 [&_svg]:size-4 [&_svg]:shrink-0" />
            )}
          </div>
          {conIa ? <p className="mt-2 text-[11px] text-slate-500">Machi puede equivocarse: revisa lo importante. Los teléfonos y correos no se envían a la IA.</p> : null}
        </form>
      </aside>
    </>
  );
}

/** Párrafos y listas con guiones; nada de HTML ni de enlaces que no sean de un lead. */
function Texto({ texto, boveda }: { texto: string; boveda: Boveda }) {
  const pintar = (linea: string) =>
    trozos(linea, boveda).map((x, i) => {
      if (x.t === "lead")
        return (
          <Link key={i} href={`/ventas/o/candidatos/${x.id}`} className="font-medium text-marca-700 hover:underline">
            {x.texto}
          </Link>
        );
      if (x.t === "negrita") return <strong key={i} className="font-semibold text-slate-800">{x.texto}</strong>;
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

function Tarjeta({ m, alConfirmar, alDescartar }: { m: Mensaje; alConfirmar: () => void; alDescartar: () => void }) {
  const p = m.propuesta!;
  return (
    <div className={clsx("mt-3 rounded-xl border p-3", m.estado === "hecha" ? "border-si-borde bg-si-suave" : "border-slate-200 bg-slate-50", m.estado === "descartada" && "opacity-60")}>
      <p className="flex items-center gap-2 font-semibold text-slate-800">
        <Icono nombre={p.icono} className="size-4 shrink-0 text-marca-600" /> {p.titulo}
      </p>
      <dl className="mt-2 space-y-1">
        {p.lineas.map((l, i) => (
          <div key={i} className="flex gap-2">
            <dt className="w-20 shrink-0 text-slate-500">{l.etiqueta}</dt>
            <dd className="min-w-0 break-words text-slate-800">{l.valor}</dd>
          </div>
        ))}
      </dl>
      {p.aviso && m.estado !== "hecha" ? (
        <p className="mt-2 flex gap-1.5 text-xs text-amber-800">
          <Icono nombre="Info" className="mt-0.5 size-3 shrink-0" /> {p.aviso}
        </p>
      ) : null}
      {m.estado === "pendiente" || m.estado === "guardando" ? (
        <div className="mt-3 flex gap-2">
          <Boton tamano="sm" variante="primario" icono="Check" cargando={m.estado === "guardando"} onClick={alConfirmar}>
            Confirmar
          </Boton>
          <Boton tamano="sm" disabled={m.estado === "guardando"} onClick={alDescartar}>
            Descartar
          </Boton>
        </div>
      ) : (
        <p className="mt-2 text-xs font-medium text-slate-600">{m.estado === "hecha" ? "Confirmado" : "Descartado"}</p>
      )}
    </div>
  );
}
