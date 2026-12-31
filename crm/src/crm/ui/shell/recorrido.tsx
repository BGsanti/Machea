"use client";

import clsx from "clsx";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { enMarco } from "../../machi/ui/marco";
import { createPortal } from "react-dom";
import { enlacePermitido } from "@/auth/permisos";
import { Icono } from "@/ui/icono";
import { LogoMachea } from "@/ui/logo-machea";
import { teclaMando } from "../../../ui/tecla-mando";

/** Quien quiera volver a verlo (el botón de Ayuda) manda este evento. */
export const EVENTO_RECORRIDO = "machea:recorrido";
const clave = (usuarioId: string) => `machea-recorrido-v1:${usuarioId}`;

export interface Paso {
  id: string;
  titulo: string;
  texto: string;
  icono: string;
  /** El valor de `data-recorrido` del elemento que se ilumina. Sin él, el paso va al centro de la pantalla. */
  objetivo?: string;
}

/**
 * Los pasos del recorrido de esta persona: solo las secciones a las que tiene acceso, y lo de la prueba gratis solo si está
 * en una. Pura, para poder probarla.
 */
export function pasosDe(rol: string, enPrueba: boolean, mando: "Ctrl" | "⌘" = "Ctrl"): Paso[] {
  const nav: Paso[] = [
    { id: "inicio", icono: "House", objetivo: "inicio", titulo: "Tu día de un vistazo", texto: "Aquí ves cuántos leads llegaron, qué citas tienes esta semana y qué llamadas quedaron pendientes para hoy." },
    { id: "machi", icono: "Sparkles", objetivo: "machi", titulo: "Machi trabaja contigo", texto: "Pídele lo que harías tú: agendar una cita, repartir leads, crear un formulario. Te muestra qué va a hacer y solo pasa si confirmas." },
    { id: "leads", icono: "UserPlus", objetivo: "leads", titulo: "Cada persona que llega", texto: "Todos los interesados en una lista: de dónde vinieron, qué respondieron y en qué punto van. Con «Calificar leads» los ves uno por uno y respondes si sirven; los que califican quedan en verde." },
    { id: "citas", icono: "CalendarDays", objetivo: "citas", titulo: "Tu agenda", texto: "Las citas con tus asesores, por día o por semana. Cuando un lead agenda, aparece solo y con su ficha lista." },
    { id: "formularios", icono: "ClipboardList", objetivo: "formularios", titulo: "De dónde salen los leads", texto: "Tu formulario de match y el de cada proyecto ya están publicados. Y si tu sitio ya tiene uno, aquí lo conectas en dos minutos." },
    { id: "canales", icono: "Share2", objetivo: "canales", titulo: "Por dónde llega cada lead", texto: "Pauta, portales, WhatsApp o tu sitio: aquí ves qué canal y qué campaña trae los leads que sí agendan, para poner la plata ahí." },
    { id: "conexiones", icono: "Plug", objetivo: "conexiones", titulo: "Conecta lo que ya usas", texto: "Facebook, tu CRM anterior y Claude, con un botón. Y aquí vuelves a mover los leads que se enfriaron." },
    { id: "configuracion", icono: "Settings", objetivo: "configuracion", titulo: "Tu empresa y tu equipo", texto: "Logo, colores, asesores y cómo se reparten los leads entre ellos." },
  ].filter((p) => enlacePermitido(rol, p.id));
  return [
    { id: "bienvenida", icono: "Sparkles", titulo: "", texto: "" },
    ...nav,
    { id: "buscar", icono: "Search", objetivo: "buscar", titulo: "Encuentra lo que sea", texto: `Busca un lead por su nombre o teléfono, o salta a cualquier pantalla. El atajo es ${mando} + K.` },
    ...(enPrueba ? [{ id: "prueba", icono: "Gauge", objetivo: "prueba", titulo: "Tu prueba gratis", texto: "Aquí ves cuántos leads y cuántos días te quedan de tu piloto. Cuando quieras seguir, hablamos." }] : []),
    { id: "cuenta", icono: "User", objetivo: "cuenta", titulo: "Tu cuenta", texto: "Cambia entre tema claro y oscuro, mira los atajos de teclado y cierra sesión." },
    { id: "final", icono: "Rocket", titulo: "", texto: "" },
  ];
}

interface Caja {
  x: number;
  y: number;
  w: number;
  h: number;
}

function medir(objetivo: string): Caja | null {
  // Puede haber dos (la barra lateral y la de abajo del celular): vale la que se ve.
  for (const el of document.querySelectorAll(`[data-recorrido="${objetivo}"]`)) {
    const r = el.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) return { x: r.left, y: r.top, w: r.width, h: r.height };
  }
  return null;
}

const ANCHO = 348;
const MARGEN = 16;
const entre = (v: number, min: number, max: number) => Math.max(min, Math.min(v, max));

/** Dónde pone la tarjeta: a la derecha de lo iluminado si cabe; si no, debajo o encima. Siempre dentro de la pantalla. */
export function ubicarTarjeta(caja: Caja, alto: number, pantalla: { w: number; h: number }): { left: number; top: number } {
  // En una pantalla angosta la tarjeta se encoge (max-width: 100vw - 32px): se ubica con el ancho que de verdad tendrá.
  const ancho = Math.min(ANCHO, pantalla.w - 2 * MARGEN);
  let left = caja.x + caja.w + 18;
  let top = caja.y + caja.h / 2 - alto / 2;
  if (left + ancho > pantalla.w - MARGEN) {
    left = entre(caja.x, MARGEN, pantalla.w - ancho - MARGEN);
    top = caja.y + caja.h + 14;
    if (top + alto > pantalla.h - MARGEN) top = caja.y - alto - 14;
  }
  return { left, top: entre(top, MARGEN, Math.max(MARGEN, pantalla.h - alto - MARGEN)) };
}

/**
 * El recorrido guiado de la primera vez: una voz que ilumina cada parte del panel y explica para qué sirve, para que nadie
 * se pierda. Sale solo una vez por persona (queda guardado en el navegador) y se puede volver a ver desde Ayuda.
 */
export function RecorridoGuiado({ rol, nombre, usuarioId, enPrueba }: { rol: string; nombre: string; usuarioId: string; enPrueba: boolean }) {
  const router = useRouter();
  const enInicio = usePathname().startsWith("/inicio");
  const [pasos, setPasos] = useState<Paso[] | null>(null);
  const [i, setI] = useState(0);
  const [caja, setCaja] = useState<Caja | null>(null);
  const [alto, setAlto] = useState(240);
  const [pantalla, setPantalla] = useState({ w: 1280, h: 800 });
  const tarjeta = useRef<HTMLDivElement>(null);
  const boton = useRef<HTMLButtonElement>(null);

  const paso = pasos?.[i];
  const abierto = pasos !== null;

  const cerrar = useCallback(() => {
    setPasos(null);
    setI(0);
    try {
      localStorage.setItem(clave(usuarioId), "1");
    } catch {
      // sin almacenamiento: volverá a salir la próxima vez, no pasa nada
    }
  }, [usuarioId]);

  const abrir = useCallback(() => {
    // Solo los pasos que tienen dónde apoyarse en esta pantalla (en una angosta, la búsqueda o la prueba pueden no estar).
    const lista = pasosDe(rol, enPrueba, teclaMando()).filter((p) => !p.objetivo || medir(p.objetivo));
    setI(0);
    setPasos(lista);
  }, [rol, enPrueba]);

  // La primera vez sale solo, un momento después de cargar; y se puede pedir de nuevo desde Ayuda.
  useEffect(() => {
    let visto = false;
    try {
      visto = localStorage.getItem(clave(usuarioId)) === "1";
    } catch {
      // idem
    }
    // Solo en Inicio: en medio de otra pantalla interrumpía lo que la persona estaba haciendo.
    const t = visto || !enInicio || enMarco() ? undefined : setTimeout(abrir, 1100);
    window.addEventListener(EVENTO_RECORRIDO, abrir);
    return () => {
      clearTimeout(t);
      window.removeEventListener(EVENTO_RECORRIDO, abrir);
    };
  }, [usuarioId, abrir, enInicio]);

  // Dónde está lo que se ilumina: al cambiar de paso, al cambiar el tamaño y un instante después (la barra puede estar plegándose).
  useLayoutEffect(() => {
    if (!paso) return;
    const poner = () => {
      setPantalla({ w: window.innerWidth, h: window.innerHeight });
      setCaja(paso.objetivo ? medir(paso.objetivo) : null);
    };
    poner();
    const t = setTimeout(poner, 260);
    window.addEventListener("resize", poner);
    return () => {
      clearTimeout(t);
      window.removeEventListener("resize", poner);
    };
  }, [paso]);

  useLayoutEffect(() => {
    if (tarjeta.current) setAlto(tarjeta.current.offsetHeight);
  }, [paso, caja]);

  useEffect(() => {
    if (abierto) boton.current?.focus();
  }, [abierto, i]);

  const total = pasos?.length ?? 0;
  const siguiente = useCallback(() => (i >= total - 1 ? cerrar() : setI(i + 1)), [i, total, cerrar]);
  const anterior = useCallback(() => setI((n) => Math.max(0, n - 1)), []);
  const ir = (href: string) => {
    cerrar();
    router.push(href);
  };

  useEffect(() => {
    if (!abierto) return;
    const tecla = (e: KeyboardEvent) => {
      if (e.key === "Escape") cerrar();
      else if (e.key === "ArrowRight") siguiente();
      else if (e.key === "ArrowLeft") anterior();
    };
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, [abierto, cerrar, siguiente, anterior]);

  if (!abierto || !paso || typeof document === "undefined") return null;
  const centro = !paso.objetivo || !caja;
  const pos = !centro && caja ? ubicarTarjeta(caja, alto, pantalla) : null;
  const primerNombre = nombre.trim().split(/\s+/)[0] ?? "";

  return createPortal(
    <div className="fixed inset-0 z-[100]" role="presentation">
      {/* Tapa todo: mientras dura el recorrido nada de abajo recibe clics. */}
      <div className="absolute inset-0" />
      {centro ? (
        <div key="velo" className="animate-aparecer absolute inset-0 bg-riel/72 backdrop-blur-[3px]" />
      ) : (
        <div
          key="foco"
          aria-hidden
          className="pointer-events-none absolute rounded-xl ring-2 ring-marca-500 transition-[left,top,width,height] duration-[420ms] ease-[cubic-bezier(0.16,1,0.3,1)]"
          style={{ left: caja!.x - 6, top: caja!.y - 6, width: caja!.w + 12, height: caja!.h + 12, boxShadow: "0 0 0 9999px rgb(0 0 0 / 0.72)" }}
        >
          <span className="animate-pulso-suave absolute inset-0 rounded-xl" />
        </div>
      )}

      <div
        ref={tarjeta}
        key={paso.id}
        role="dialog"
        aria-modal="true"
        aria-labelledby="recorrido-titulo"
        className={clsx(
          "animate-escalar absolute rounded-2xl border border-slate-200 bg-white p-5 shadow-[0_24px_60px_-12px_rgb(17_28_38/0.5)]",
          centro && "top-1/2 left-1/2 w-[min(420px,calc(100vw-32px))] -translate-x-1/2 -translate-y-1/2 p-7 text-center",
        )}
        style={centro ? undefined : { left: pos!.left, top: pos!.top, width: ANCHO, maxWidth: "calc(100vw - 32px)" }}
      >
        {paso.id === "bienvenida" ? (
          <>
            <span className="mx-auto flex size-16 items-center justify-center rounded-2xl bg-riel shadow-lg">
              <LogoMachea className="h-7 w-auto" />
            </span>
            <h2 id="recorrido-titulo" className="mt-5 text-xl font-semibold text-slate-900">
              {primerNombre ? `Te damos la bienvenida, ${primerNombre}` : "Te damos la bienvenida"}
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">
              En un minuto te muestro dónde está cada cosa. Son pocos pasos y puedes saltarlos cuando quieras.
            </p>
          </>
        ) : paso.id === "final" ? (
          <>
            <span className="mx-auto flex size-16 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
              <Icono nombre="Check" className="size-8" />
            </span>
            <h2 id="recorrido-titulo" className="mt-5 text-xl font-semibold text-slate-900">
              Listo. ¿Por dónde empezamos?
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">
              Lo más útil primero: conecta el formulario de tu sitio para que los leads empiecen a llegar. Este recorrido lo vuelves a ver cuando quieras desde el botón de Ayuda.
            </p>
            <div className="mt-5 flex flex-col gap-2">
              {enlacePermitido(rol, "formularios") ? (
                <button ref={boton} type="button" onClick={() => ir("/formularios")} className="rounded-full bg-marca-500 px-4 py-2.5 text-sm font-semibold text-white transition-colors duration-150 hover:bg-marca-600 active:scale-[0.98]">
                  Conectar mi formulario
                </button>
              ) : null}
              <button type="button" onClick={() => ir("/ventas/o/candidatos")} className="rounded-full border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 transition-colors duration-150 hover:bg-slate-50 active:scale-[0.98]">
                Ver mis leads
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="flex items-center gap-3">
              <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-xl bg-marca-50 text-marca-700">
                <Icono nombre={paso.icono} className="size-5" />
              </span>
              <div className="min-w-0">
                <p className="text-[11px] font-semibold tracking-wide text-slate-400 uppercase">
                  Paso {i} de {total - 2}
                </p>
                <h2 id="recorrido-titulo" className="text-base leading-tight font-semibold text-slate-900">
                  {paso.titulo}
                </h2>
              </div>
            </div>
            <p className="mt-3 text-sm leading-relaxed text-slate-600">{paso.texto}</p>
          </>
        )}

        {paso.id !== "final" ? (
          // Los puntos y los tres botones no caben en una fila: los botones bajan en vez de salirse de la tarjeta.
          <div className={clsx("mt-5 flex items-center gap-3", centro ? "flex-col" : "flex-wrap justify-between")}>
            {centro ? null : (
              <div className="flex gap-1" aria-hidden>
                {pasos!.slice(1, -1).map((p, n) => (
                  <span key={p.id} className={clsx("h-1.5 rounded-full transition-[width,background-color] duration-300", n + 1 === i ? "w-5 bg-marca-500" : n + 1 < i ? "w-1.5 bg-marca-200" : "w-1.5 bg-slate-200")} />
                ))}
              </div>
            )}
            <div className={clsx("flex items-center gap-2", centro ? "w-full flex-col" : "ml-auto")}>
              {i > 0 && !centro ? (
                <button type="button" onClick={anterior} aria-label="Paso anterior" className="inline-flex size-9 items-center justify-center rounded-full border border-slate-200 text-slate-600 transition-colors duration-150 hover:bg-slate-50">
                  <Icono nombre="ChevronLeft" className="size-4" />
                </button>
              ) : null}
              <button
                ref={boton}
                type="button"
                onClick={siguiente}
                className={clsx("inline-flex items-center justify-center gap-1.5 rounded-full bg-marca-500 px-4 py-2 text-sm font-semibold text-white transition-[background-color,transform] duration-150 hover:bg-marca-600 active:scale-[0.98]", centro && "w-full py-2.5")}
              >
                {paso.id === "bienvenida" ? "Empezar el recorrido" : "Siguiente"}
                <Icono nombre="ChevronRight" className="size-4" />
              </button>
              <button type="button" onClick={cerrar} className={clsx("rounded-full px-3 py-2 text-sm font-medium text-slate-500 transition-colors duration-150 hover:text-slate-800", centro && "py-1.5")}>
                {paso.id === "bienvenida" ? "Ahora no" : "Saltar"}
              </button>
            </div>
          </div>
        ) : null}
      </div>
    </div>,
    document.body,
  );
}
