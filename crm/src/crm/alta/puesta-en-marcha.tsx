"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Boton } from "@/ui/boton";
import { Icono } from "@/ui/icono";
import { avisar } from "@/ui/avisos";
import { avisarParteHecha, enviarNumero, reintentarAgentes } from "../servidor/alta";
import { mensajesDeWhatsApp } from "./mensajes";
import { DEFINICION, formatoNumeroCo, PASOS, resumenAlta, type Alta, type EstadoPaso, type PasoAlta } from "./pasos";

const ETIQUETA: Record<EstadoPaso, { texto: string; clases: string; icono: string }> = {
  pendiente: { texto: "En preparación", clases: "bg-slate-100 text-slate-600", icono: "Clock" },
  cliente: { texto: "Te toca a ti", clases: "bg-marca-100 text-marca-700", icono: "ArrowRight" },
  revision: { texto: "Lo estamos revisando", clases: "bg-amber-100 text-amber-800", icono: "LoaderCircle" },
  listo: { texto: "Listo", clases: "bg-emerald-100 text-emerald-700", icono: "Check" },
  error: { texto: "Lo estamos resolviendo", clases: "bg-red-100 text-red-700", icono: "TriangleAlert" },
};

/**
 * La puesta en marcha de la cuenta: lo que falta para que su agente de voz y su WhatsApp funcionen. A la persona dueña
 * le muestra qué hace Machea, qué le toca a ella y en qué va cada cosa. Quien no es dueño solo ve el avance.
 */
export function PuestaEnMarcha({ alta, admin, empresa, sinBusinessManager = false }: { alta: Alta; admin: boolean; empresa: string; sinBusinessManager?: boolean }) {
  const resumen = resumenAlta(alta);
  return (
    <section className="animate-subir rounded-xl border border-slate-200 bg-white p-5 shadow-sm" aria-labelledby="puesta-titulo">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="puesta-titulo" className="text-base font-semibold text-slate-800">
            Puesta en marcha de tu cuenta
          </h2>
          <p className="mt-0.5 text-sm text-slate-500">
            {resumen.completa ? "Todo está listo: tu agente ya puede llamar y escribir por ti." : `${resumen.listos} de ${resumen.total} pasos listos. Con estos pasos tu agente llama y escribe con la identidad de tu empresa.`}
          </p>
        </div>
      </div>
      <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-valuenow={resumen.porcentaje} aria-valuemin={0} aria-valuemax={100} aria-label="Avance de la puesta en marcha">
        <div className="h-full rounded-full bg-marca-500 transition-[width] duration-700 ease-out" style={{ width: `${resumen.porcentaje}%` }} />
      </div>
      <ol className="mt-4 space-y-3">
        {PASOS.map((paso) => (alta[paso] ? <Fila key={paso} paso={paso} alta={alta} admin={admin} empresa={empresa} sinBusinessManager={sinBusinessManager} destacado={resumen.siguiente === paso} /> : null))}
      </ol>
    </section>
  );
}

function Fila({ paso, alta, admin, empresa, sinBusinessManager, destacado }: { paso: PasoAlta; alta: Alta; admin: boolean; empresa: string; sinBusinessManager: boolean; destacado: boolean }) {
  const def = DEFINICION[paso];
  const registro = alta[paso]!;
  const et = ETIQUETA[registro.estado];
  const leToca = registro.estado === "cliente" || (registro.estado === "error" && def.quien === "cliente");
  return (
    <li className={`rounded-xl border p-4 transition-colors ${registro.estado === "listo" ? "border-emerald-200 bg-emerald-50/50" : destacado ? "border-marca-500/40 bg-marca-50/50" : "border-slate-200 bg-slate-50"}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <span className={`mt-0.5 inline-flex size-8 shrink-0 items-center justify-center rounded-full ${registro.estado === "listo" ? "bg-emerald-100 text-emerald-700" : "bg-white text-slate-600 ring-1 ring-slate-200"}`}>
            <Icono nombre={registro.estado === "listo" ? "Check" : def.icono} className="size-4" />
          </span>
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-slate-800">{def.titulo}</h3>
            <p className="mt-0.5 text-sm text-slate-600">{def.texto}</p>
          </div>
        </div>
        <span className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium ${et.clases}`}>
          <Icono nombre={et.icono} className={`size-3.5 ${registro.estado === "revision" ? "animate-spin" : ""}`} />
          {et.texto}
        </span>
      </div>
      {registro.estado === "error" && registro.nota ? <p className="mt-2 ml-11 w-fit max-w-full rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{registro.nota}</p> : null}
      {paso === "numero" && registro.valor && registro.estado !== "cliente" ? (
        <p className="mt-2 pl-11 text-sm text-slate-600">
          Número: <span className="font-medium text-slate-800">{formatoNumeroCo(registro.valor)}</span>
          {registro.estado === "revision" ? ". Te llamaremos para verificarlo: contesta y teclea el código que te digan." : null}
        </p>
      ) : null}
      {leToca && admin ? (
        <div className="mt-3 pl-11">
          {def.queHacer ? <p className="mb-3 text-sm text-slate-700">{def.queHacer}</p> : null}
          {paso === "whatsapp" && sinBusinessManager ? <GuiaBusinessManager /> : null}
          {paso === "numero" ? <FormularioNumero /> : <BotonHecho paso={paso} />}
        </div>
      ) : null}
      {paso === "agentes" && registro.estado === "error" && admin ? <BotonReintentar /> : null}
      {paso === "plantillas" ? <Mensajes empresa={empresa} /> : null}
      {leToca && !admin ? <p className="mt-2 pl-11 text-sm text-slate-500">Esto lo hace quien creó la cuenta.</p> : null}
    </li>
  );
}

/** Quien dijo que no tiene Business Manager (o no sabe) ve cómo crearlo antes de la llamada. */
function GuiaBusinessManager() {
  return (
    <div className="mb-3 max-w-xl rounded-lg border border-slate-200 bg-white p-3 text-sm text-slate-700">
      <p className="font-medium text-slate-800">Antes, crea tu Business Manager de Meta (es gratis)</p>
      <ol className="mt-1.5 list-decimal space-y-1 pl-5">
        <li>
          Entra a{" "}
          <a href="https://business.facebook.com" target="_blank" rel="noopener noreferrer" className="font-medium text-marca-700 underline underline-offset-2">
            business.facebook.com
          </a>{" "}
          con tu cuenta de Facebook.
        </li>
        <li>Crea el portafolio con el nombre legal de tu empresa y tu correo de trabajo.</li>
        <li>Agrega tu página de Facebook y, si pautas, tu cuenta publicitaria.</li>
      </ol>
      <p className="mt-1.5 text-slate-500">Si te enredas, lo hacemos contigo en la llamada. Nunca te pediremos tu contraseña.</p>
    </div>
  );
}

function FormularioNumero() {
  const router = useRouter();
  const [texto, setTexto] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [ocupado, iniciar] = useTransition();
  return (
    <form
      className="flex flex-wrap items-start gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        setError(null);
        iniciar(async () => {
          const r = await enviarNumero(texto);
          if (!r.ok) setError(r.error ?? "No se pudo guardar el número.");
          else router.refresh();
        });
      }}
    >
      <div>
        <label htmlFor="alta-numero" className="sr-only">
          Número de tu empresa
        </label>
        <input
          id="alta-numero"
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          placeholder="300 123 4567"
          className="h-10 w-56 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-800 outline-none focus:border-marca-500 focus:ring-2 focus:ring-marca-500/20"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? "alta-numero-error" : undefined}
        />
      </div>
      <Boton type="submit" variante="primario" icono="PhoneCall" cargando={ocupado} disabled={!texto.trim()}>
        Enviar número
      </Boton>
      {error ? (
        <p id="alta-numero-error" role="alert" className="animate-bajar w-full rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">
          {error}
        </p>
      ) : null}
    </form>
  );
}

/** Los agentes no se pudieron crear: la persona dueña los vuelve a pedir sin escribirle a nadie. */
function BotonReintentar() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [ocupado, iniciar] = useTransition();
  return (
    <div className="mt-3 pl-11">
      <Boton
        icono="RefreshCw"
        cargando={ocupado}
        onClick={() =>
          iniciar(async () => {
            setError(null);
            const r = await reintentarAgentes();
            if (!r.ok) setError(r.error ?? "No se pudieron pedir.");
            else router.refresh();
          })
        }
      >
        Volver a intentar
      </Boton>
      {error ? (
        <p role="alert" className="animate-bajar mt-2 w-fit rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">
          {error}
        </p>
      ) : null}
    </div>
  );
}

/** Los mensajes ya redactados con el nombre de la empresa: los ve antes de que Machea los mande a aprobar a Meta. */
function Mensajes({ empresa }: { empresa: string }) {
  return (
    <details className="group mt-3 pl-11">
      <summary className="flex w-fit cursor-pointer list-none items-center gap-1.5 text-sm font-medium text-marca-700 hover:underline">
        <Icono nombre="ChevronRight" className="size-4 transition-transform group-open:rotate-90" />
        Ver tus mensajes
      </summary>
      <ul className="mt-3 grid gap-3 sm:grid-cols-2">
        {mensajesDeWhatsApp(empresa).map((m) => (
          <li key={m.nombre} className="flex flex-col rounded-lg border border-slate-200 bg-white p-3">
            <p className="text-xs font-medium text-slate-500">{m.cuando}</p>
            <p className="mt-1.5 flex-1 text-sm whitespace-pre-line text-slate-700">{m.cuerpo}</p>
            <p className="mt-1.5 text-xs text-slate-500">{m.pie}</p>
            <div className="mt-2">
              <Boton
                tamano="sm"
                icono="Copy"
                onClick={async () => {
                  const ok = await navigator.clipboard.writeText(`${m.cuerpo}\n\n${m.pie}`).then(() => true, () => false);
                  avisar(ok ? "Mensaje copiado." : "No se pudo copiar.");
                }}
              >
                Copiar
              </Boton>
            </div>
          </li>
        ))}
      </ul>
    </details>
  );
}

function BotonHecho({ paso }: { paso: PasoAlta }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [ocupado, iniciar] = useTransition();
  return (
    <div>
      <Boton
        variante="primario"
        icono="Check"
        cargando={ocupado}
        onClick={() =>
          iniciar(async () => {
            setError(null);
            const r = await avisarParteHecha(paso);
            if (!r.ok) setError(r.error ?? "No se pudo guardar.");
            else router.refresh();
          })
        }
      >
        Ya lo hice
      </Boton>
      {error ? (
        <p role="alert" className="animate-bajar mt-2 w-fit rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">
          {error}
        </p>
      ) : null}
    </div>
  );
}
