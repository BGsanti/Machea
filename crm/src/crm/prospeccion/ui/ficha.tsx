"use client";

import clsx from "clsx";
import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import { avisar } from "@/ui/avisos";
import { claseInput } from "@/ui/basicos";
import { Boton, clasesBoton } from "@/ui/boton";
import { Icono } from "@/ui/icono";
import { formatoFechaHora } from "../../formato";
import { numeroWhatsapp } from "../../canales/enlaces";
import { cambiarFecha, deshacerContacto, registrarContacto, verHistorial } from "../acciones";
import type { ContactoVista, ProspectoVista } from "../datos";
import { mensajesDe, nombreDePila } from "../mensajes";
import { CANALES, esDiaDeContacto, PASOS, pasoDisponible, puedeWhatsapp, RESULTADOS, tieneClave, type Canal, type Resultado } from "../secuencia";
import { mediosDeVista, siguientePaso } from "../vista";
import { EstadoProspecto, fechaCorta, IconoCanal, Logo, Prioridad, telefonoBonito } from "./piezas";

// El historial ya visto sale al instante y se refresca por detrás.
const vistos = new Map<string, ContactoVista[]>();

type CanalMensaje = Exclude<Canal, "visita">;

async function copiar(texto: string) {
  try {
    await navigator.clipboard.writeText(texto);
    return true;
  } catch {
    avisar("El navegador no dejó copiar. Selecciona el mensaje y cópialo.", "error");
    return false;
  }
}

/** Todo de una empresa: a quién hablarle, el mensaje listo y qué pasó. Sirve igual en «Hoy te toca» y desde la lista. */
export function Ficha({ p, yo, hoy, canalInicial, puedeEscribir, alEditar, alListo }: { canalInicial?: string; p: ProspectoVista; yo: string; hoy: string; puedeEscribir: boolean; alEditar: () => void; alListo?: () => void }) {
  const paso = siguientePaso(p);
  const medios = mediosDeVista(p);
  const canales: CanalMensaje[] = ["linkedin", ...(medios.correo ? (["correo"] as const) : []), ...(medios.llamada && !p.conCamila ? (["llamada"] as const) : []), ...(puedeWhatsapp(p) && p.telefonos.some((t) => numeroWhatsapp(t)) ? (["whatsapp"] as const) : [])];
  const [canal, setCanal] = useState<CanalMensaje>(canales.find((c) => c === canalInicial) ?? canales.find((c) => c === paso?.canal) ?? canales[0]!);
  const [personaId, setPersonaId] = useState(p.personas[0]?.id ?? "");
  const persona = p.personas.find((x) => x.id === personaId) ?? null;
  const indice = pasoDisponible(p.paso, medios) ?? PASOS.length;
  const opciones = mensajesDe(canal, { nombre: nombreDePila(persona?.nombre), empresa: p.nombre, constructora: p.tipo === "constructora", yo }, indice);
  const [plantilla, setPlantilla] = useState("");
  const mensaje = opciones.find((m) => m.id === plantilla) ?? opciones[0]!;
  const [editado, setEditado] = useState<Record<string, string>>({});
  const llave = `${canal}-${mensaje.id}-${personaId}`;
  const texto = editado[llave] ?? mensaje.texto;
  const [demo, setDemo] = useState<string | null>(null);
  const [nota, setNota] = useState("");
  const [historial, setHistorial] = useState<ContactoVista[] | null>(() => vistos.get(p.id) ?? null);
  const [vuelta, setVuelta] = useState(0);
  const [pendiente, iniciar] = useTransition();

  useEffect(() => {
    let vivo = true;
    void verHistorial(p.id).then((h) => {
      vistos.set(p.id, h);
      if (vivo) setHistorial(h);
    }, () => vivo && setHistorial([]));
    return () => {
      vivo = false;
    };
  }, [p.id, vuelta]);

  const correos = [...new Set([persona?.correo, ...p.correos].filter((x): x is string => Boolean(x)))];
  const telefonos = [...new Set([persona?.telefono, ...p.telefonos].filter((x): x is string => Boolean(x)))];
  const [correo, setCorreo] = useState("");
  const para = correos.includes(correo) ? correo : (correos[0] ?? "");
  const buscar = (tipo: string, q: string) => `https://www.linkedin.com/search/results/${tipo}/?keywords=${encodeURIComponent(q)}`;
  const enlaceLinkedin = persona ? (persona.linkedin ?? buscar("people", `${persona.nombre} ${p.nombre}`)) : (p.linkedin ?? buscar("companies", p.nombre));
  const diaBueno = esDiaDeContacto(hoy);
  const bloqueada = p.noContactar;

  const deshacer = () =>
    iniciar(async () => {
      const r = await deshacerContacto(p.id);
      avisar(r.mensaje ?? "", r.ok ? "exito" : "error");
      setVuelta((v) => v + 1);
    });
  const anotar = (resultado: Resultado, extra?: { cuando?: string }) =>
    iniciar(async () => {
      const r = await registrarContacto(p.id, { canal, resultado, nota, ...extra });
      if (!r.ok) return avisar(r.mensaje ?? "No se pudo guardar.", "error");
      avisar(r.mensaje ?? "Anotado.", "exito", { accion: { texto: "Deshacer", alClic: deshacer }, duracion: 7000 });
      setNota("");
      setDemo(null);
      setVuelta((v) => v + 1);
      if (resultado !== "nota") alListo?.();
    });

  const principal = clasesBoton("primario");
  return (
    <div className="space-y-5">
      <header className="flex items-start gap-3">
        <Logo p={p} tamano="lg" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-semibold text-slate-800">{p.nombre}</h2>
            <Prioridad valor={p.prioridad} />
            <EstadoProspecto p={p} />
          </div>
          <p className="mt-0.5 text-sm text-slate-500">{[p.tipo === "constructora" ? "Constructora" : "Inmobiliaria", p.ciudad].filter(Boolean).join(" · ")}</p>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
            {p.sitioWeb ? (
              <a href={p.sitioWeb} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-marca-700 hover:underline">
                <Icono nombre="ExternalLink" className="size-3.5" />
                Página
              </a>
            ) : null}
            {p.linkedin ? (
              <a href={p.linkedin} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-marca-700 hover:underline">
                <IconoCanal canal="linkedin" className="size-3.5" />
                LinkedIn
              </a>
            ) : null}
            {p.lead ? (
              <Link href={`/ventas/o/candidatos/${p.lead.id}`} className="inline-flex items-center gap-1 text-marca-700 hover:underline">
                <Icono nombre="UserCheck" className="size-3.5" />
                Ver en Leads
              </Link>
            ) : null}
            {puedeEscribir ? (
              <button type="button" onClick={alEditar} className="inline-flex items-center gap-1 text-slate-600 hover:underline">
                <Icono nombre="Pencil" className="size-3.5" />
                Editar datos
              </button>
            ) : null}
          </div>
        </div>
      </header>

      {p.porque || p.proyecto || p.notas ? (
        <div className="space-y-1 rounded-lg bg-slate-50 px-3 py-2.5 text-sm text-slate-700">
          {p.porque ? <p>{p.porque}</p> : null}
          {p.proyecto ? <p>Proyecto: {p.proyecto}</p> : null}
          {p.notas ? <p className="whitespace-pre-line">{p.notas}</p> : null}
        </div>
      ) : null}

      {bloqueada ? (
        <p className="flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2.5 text-sm text-rose-800">
          <Icono nombre="Ban" className="size-4 shrink-0" />
          Pidieron que no los contacten. Nadie debe escribirles ni llamarlos.
        </p>
      ) : puedeEscribir ? (
        <>
          {!diaBueno ? <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-sm text-amber-800">Hoy no se contacta a nadie. Puedes dejar listo el mensaje.</p> : null}
          {p.conCamila ? <p className="rounded-lg bg-slate-50 px-3 py-2.5 text-sm text-slate-700">La llama Camila{p.proximoEn && p.proximoEn > hoy ? ` desde el ${fechaCorta(p.proximoEn)}` : ""}: no la llames tú. Si te responden por otro canal, anótalo y sale de su cola.</p> : null}

          {p.personas.length ? (
            <div>
              <p className="mb-1.5 text-xs font-medium text-slate-600">A quién</p>
              <div className="flex flex-wrap gap-2">
                {[...p.personas, null].map((x) => (
                  <button
                    key={x?.id ?? "empresa"}
                    type="button"
                    aria-pressed={(x?.id ?? "") === personaId}
                    onClick={() => setPersonaId(x?.id ?? "")}
                    className={clsx("rounded-lg border px-3 py-1.5 text-left text-sm", (x?.id ?? "") === personaId ? "border-marca-600 bg-marca-50 text-slate-800" : "border-slate-200 text-slate-600 hover:border-slate-300")}
                  >
                    <span className="block font-medium">{x?.nombre ?? "La empresa"}</span>
                    {x?.cargo ? <span className="block text-xs text-slate-500">{x.cargo}</span> : null}
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          <div>
            <div role="tablist" aria-label="Por dónde" className="flex gap-1 overflow-x-auto overflow-y-hidden [scrollbar-width:none] border-b border-slate-200">
              {canales.map((c) => (
                <button key={c} role="tab" type="button" aria-selected={c === canal} onClick={() => setCanal(c)} className={clsx("-mb-px flex items-center gap-1.5 border-b-2 px-3 py-2 text-sm font-medium whitespace-nowrap", c === canal ? "border-marca-600 text-slate-800" : "border-transparent text-slate-500 hover:text-slate-700")}>
                  <IconoCanal canal={c} />
                  {CANALES[c]}
                </button>
              ))}
            </div>
            <div className="space-y-3 pt-3">
              {opciones.length > 1 ? (
                <div className="flex flex-wrap gap-1.5">
                  {opciones.map((m) => (
                    <button key={m.id} type="button" aria-pressed={m === mensaje} onClick={() => setPlantilla(m.id)} className={clsx("rounded-full px-2.5 py-1 text-xs font-medium", m === mensaje ? "bg-slate-800 text-slate-50" : "bg-slate-100 text-slate-600 hover:bg-slate-200")}>
                      {m.titulo}
                    </button>
                  ))}
                </div>
              ) : null}
              {canal === "correo" ? (
                <div className="flex flex-wrap items-center gap-2 text-sm text-slate-600">
                  <label htmlFor={`para-${p.id}`}>Para</label>
                  <select id={`para-${p.id}`} value={para} onChange={(e) => setCorreo(e.target.value)} className={clsx(claseInput, "!w-auto max-w-full py-1.5")}>
                    {correos.map((c) => (
                      <option key={c}>{c}</option>
                    ))}
                  </select>
                  <span>
                    Asunto: <strong className="font-medium text-slate-800">{mensaje.asunto}</strong>
                  </span>
                </div>
              ) : null}
              <textarea aria-label="Mensaje" value={texto} onChange={(e) => setEditado({ ...editado, [llave]: e.target.value })} rows={canal === "correo" ? 11 : 5} className={clsx(claseInput, "leading-relaxed")} />
              <div className="flex flex-wrap items-center gap-2">
                {canal === "linkedin" ? (
                  <a href={enlaceLinkedin} target="_blank" rel="noopener noreferrer" onClick={() => void copiar(texto)} className={principal}>
                    <Icono nombre="Copy" />
                    Copiar y abrir LinkedIn
                  </a>
                ) : canal === "correo" ? (
                  <>
                    <a href={`https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(para)}&su=${encodeURIComponent(mensaje.asunto ?? "")}&body=${encodeURIComponent(texto)}`} target="_blank" rel="noopener noreferrer" className={principal}>
                      <Icono nombre="Mail" />
                      Abrir en Gmail
                    </a>
                    <a href={`mailto:${encodeURIComponent(para)}?subject=${encodeURIComponent(mensaje.asunto ?? "")}&body=${encodeURIComponent(texto)}`} className={clasesBoton()}>
                      Otro correo
                    </a>
                  </>
                ) : canal === "llamada" ? (
                  telefonos.map((t, i) => (
                    <a key={t} href={`tel:+57${t}`} className={i ? clasesBoton() : principal}>
                      <Icono nombre="Phone" />
                      {telefonoBonito(t)}
                    </a>
                  ))
                ) : (
                  <a href={`https://wa.me/${telefonos.map(numeroWhatsapp).find(Boolean) ?? ""}?text=${encodeURIComponent(texto)}`} target="_blank" rel="noopener noreferrer" className={principal}>
                    <Icono nombre="MessageCircle" />
                    Abrir WhatsApp
                  </a>
                )}
                {canal !== "linkedin" ? (
                  <Boton icono="Copy" variante="fantasma" onClick={() => void copiar(texto).then((ok) => ok && avisar("Copiado."))}>
                    Copiar
                  </Boton>
                ) : null}
              </div>
              {canal === "correo" ? <p className="text-xs text-slate-500">Envíalo desde tu buzón, no desde alianzas@ ni direccion@machea.co.</p> : null}
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 p-3">
            <p className="mb-2 text-sm font-medium text-slate-800">¿Qué pasó?</p>
            <div className="flex flex-wrap gap-2">
              <Boton icono="Check" cargando={pendiente} disabled={!diaBueno} onClick={() => anotar(canal === "llamada" ? "no_contesto" : "enviado")}>
                {canal === "llamada" ? "No contestó" : "Ya lo envié"}
              </Boton>
              <Boton icono="MessageSquare" disabled={pendiente} onClick={() => anotar("respondio")}>
                Respondió
              </Boton>
              <Boton icono="CalendarCheck" disabled={pendiente} aria-expanded={demo !== null} onClick={() => setDemo(demo === null ? "" : null)}>
                Agendó demo
              </Boton>
              <Boton icono="CircleX" disabled={pendiente} onClick={() => anotar("no_interesa")}>
                No le interesa
              </Boton>
              <Boton icono="Ban" disabled={pendiente} onClick={() => anotar("no_contactar")}>
                No contactar más
              </Boton>
            </div>
            {demo !== null ? (
              <div className="mt-3 flex flex-wrap items-end gap-2">
                <label className="text-xs text-slate-600">
                  Día y hora de la demo (25 minutos)
                  <input type="datetime-local" value={demo} min={`${hoy}T00:00`} onChange={(e) => setDemo(e.target.value)} className={clsx(claseInput, "mt-1")} />
                </label>
                <Boton cargando={pendiente} disabled={!demo} onClick={() => anotar("demo", { cuando: demo })}>
                  Guardar en la Agenda
                </Boton>
              </div>
            ) : null}
            <div className="mt-3 flex gap-2">
              <input aria-label="Nota" value={nota} onChange={(e) => setNota(e.target.value)} placeholder="Nota (opcional): qué dijo, a qué hora volver a llamar…" className={claseInput} />
              <Boton disabled={!nota.trim() || pendiente} onClick={() => anotar("nota")}>
                Solo la nota
              </Boton>
            </div>
            {paso ? (
              <label className="mt-3 flex flex-wrap items-center gap-2 text-xs text-slate-600">
                Sigue: {paso.titulo}. Fecha
                <input
                  key={p.proximoEn}
                  type="date"
                  defaultValue={p.proximoEn ?? ""}
                  min={hoy}
                  className={clsx(claseInput, "!w-auto py-1 text-xs")}
                  onChange={(e) => {
                    const fecha = e.target.value;
                    if (!fecha || fecha < hoy) return;
                    iniciar(async () => {
                      const r = await cambiarFecha(p.id, fecha);
                      avisar(r.mensaje ?? "", r.ok ? "exito" : "error");
                    });
                  }}
                />
              </label>
            ) : null}
          </div>
        </>
      ) : null}

      <section>
        <h3 className="mb-2 text-sm font-semibold text-slate-800">Historial</h3>
        {historial === null ? (
          <p className="text-sm text-slate-500">Cargando…</p>
        ) : historial.length === 0 ? (
          <p className="text-sm text-slate-500">Todavía nadie la ha contactado.</p>
        ) : (
          <ol className="space-y-2.5">
            {historial.map((h) => (
              <li key={h.id} className="flex gap-2.5 text-sm">
                <span className="mt-0.5 text-slate-500">
                  <IconoCanal canal={h.canal} />
                </span>
                <span className="min-w-0">
                  <span className="text-slate-800">
                    {tieneClave(CANALES, h.canal) ? CANALES[h.canal] : h.canal}
                    {h.canal === "visita" && h.resultado === "enviado" ? "" : ` · ${tieneClave(RESULTADOS, h.resultado) ? RESULTADOS[h.resultado] : h.resultado}`}
                  </span>
                  <span className="text-slate-500"> · {[h.quien ?? (h.canal === "llamada" ? "Camila" : null), formatoFechaHora(h.creadoEn)].filter(Boolean).join(", ")}</span>
                  {h.nota ? <span className="block whitespace-pre-line text-slate-600">{h.nota}</span> : null}
                </span>
              </li>
            ))}
          </ol>
        )}
        {p.fuente ? <p className="mt-3 text-xs text-slate-500">De dónde salieron los datos: {p.fuente}</p> : null}
      </section>
    </div>
  );
}

export const proximoTexto = (p: ProspectoVista, hoy: string) => (p.proximoEn === null ? null : p.proximoEn < hoy ? "Atrasada" : p.proximoEn === hoy ? "Hoy" : fechaCorta(p.proximoEn));
