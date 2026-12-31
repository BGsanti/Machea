"use client";

import clsx from "clsx";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { Boton } from "@/ui/boton";
import { Icono } from "@/ui/icono";
import { pantallaDe } from "../pantallas";
import type { Vista } from "../tipos";
import { useMachi } from "./contexto";
import { encontrar, escribir } from "./manejar";

interface Caja {
  x: number;
  y: number;
  w: number;
  h: number;
}
const base = () => process.env.NEXT_PUBLIC_BASE_PATH ?? "";

/** Una pantalla del CRM dentro de Machi: él llena lo que ya sabe y señala qué tocar. Guardar lo hace la persona. */
export function Ventana({ vista, alCerrar }: { vista: Extract<Vista, { tipo: "pantalla" }>; alCerrar: () => void }) {
  const { pasos, llena, emergente } = pantallaDe(vista.pantalla);
  const router = useRouter();
  const { enviar } = useMachi();
  const marco = useRef<HTMLIFrameElement>(null);
  const [lista, setLista] = useState(false);
  const [escribiendo, setEscribiendo] = useState(false);
  const [i, setI] = useState(0);
  const [caja, setCaja] = useState<Caja | null>(null);
  const llenos = useRef(false);
  const paso = pasos[Math.min(i, pasos.length - 1)]!;
  const datos = useMemo(() => Object.entries(vista.llenar ?? {}).flatMap(([k, v]) => (llena?.[k] ? [[llena[k], v] as const] : [])), [vista.llenar, llena]);

  const doc = () => {
    try {
      return marco.current?.contentDocument ?? null;
    } catch {
      return null; // salió del CRM: ya no se puede ni se debe tocar
    }
  };

  // Llena lo que la persona ya dijo, en cuanto aparezca cada campo. Una sola vez.
  useEffect(() => {
    if (!lista || llenos.current || !datos.length) return;
    let vivo = true;
    (async () => {
      setEscribiendo(true);
      const hechos: string[] = [];
      for (const [etiquetas, valor] of datos) {
        let c = null;
        for (let n = 0; vivo && !c && n < 25; n++) {
          const d = doc();
          c = d && encontrar(d, etiquetas, emergente);
          if (!c) await new Promise((r) => setTimeout(r, 200));
        }
        if (c && vivo && (await escribir(c.control, valor, () => vivo))) hechos.push(...etiquetas);
      }
      if (!vivo) return;
      llenos.current = true;
      setEscribiendo(false);
      const falta = pasos.findIndex((p) => !p.senala?.some((s) => hechos.includes(s)));
      if (falta > 0) setI(falta);
    })();
    return () => {
      vivo = false;
      setEscribiendo(false);
    };
  }, [lista, datos, pasos, emergente]);

  // Señala lo que toca en este paso y lo sigue si la pantalla se mueve. Si la persona lo toca, pasa al siguiente.
  useEffect(() => {
    setCaja(null);
    if (!lista || !paso.senala) return;
    let centrado = false;
    let escuchado: Document | null = null;
    const alTocar = (e: Event) => {
      const c = escuchado && encontrar(escuchado, paso.senala!, emergente);
      if (c && c.control.matches("button, a, [role=button]") && e.target instanceof escuchado!.defaultView!.Node && c.caja.contains(e.target)) setI((n) => Math.min(n + 1, pasos.length - 1));
    };
    const mirar = () => {
      const d = doc();
      if (!d) return setCaja(null);
      if (d !== escuchado) {
        escuchado?.removeEventListener("click", alTocar, true);
        d.addEventListener("click", alTocar, true);
        escuchado = d;
      }
      const c = encontrar(d, paso.senala!, emergente);
      if (!c) return setCaja(null);
      if (!centrado) {
        centrado = true;
        c.caja.scrollIntoView({ block: "center" });
      }
      const r = c.caja.getBoundingClientRect();
      const n = { x: r.x, y: r.y, w: r.width, h: r.height };
      setCaja((a) => (a && a.x === n.x && a.y === n.y && a.w === n.w && a.h === n.h ? a : n));
    };
    mirar();
    const t = window.setInterval(mirar, 250);
    return () => {
      window.clearInterval(t);
      escuchado?.removeEventListener("click", alTocar, true);
    };
  }, [lista, paso, pasos.length, emergente]);

  const tocar = () => {
    const d = doc();
    const c = d && paso.senala && encontrar(d, paso.senala, emergente);
    if (c && paso.toca) (c.control as HTMLElement).click();
  };
  const cerrar = () => {
    router.refresh(); // lo que se haya guardado en la ventana se ve afuera
    alCerrar();
  };
  const terminar = () => {
    cerrar();
    if (vista.deLosPasos) void enviar("Listo, ¿qué sigue?", { atajo: "empezar" });
  };
  const ultimo = i >= pasos.length - 1;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="relative min-h-0 flex-1 overflow-hidden bg-slate-50">
        <iframe ref={marco} src={`${base()}${vista.ruta}`} title={pantallaDe(vista.pantalla).titulo} onLoad={() => setLista(true)} className="size-full border-0" />
        {!lista ? (
          <div className="absolute inset-0 flex items-center justify-center gap-2 bg-slate-50 text-sm text-slate-500" role="status">
            <Icono nombre="LoaderCircle" className="size-4 animate-spin" /> Abriendo la pantalla…
          </div>
        ) : null}
        {caja ? (
          <div aria-hidden className="pointer-events-none absolute rounded-xl ring-3 ring-marca-500 transition-[left,top,width,height] duration-200" style={{ left: caja.x - 4, top: caja.y - 4, width: caja.w + 8, height: caja.h + 8 }}>
            <span className={clsx("absolute right-2 rounded-full bg-marca-600 px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap text-white", caja.y > 34 ? "-top-7" : "-bottom-7")}>Aquí</span>
          </div>
        ) : null}
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-t border-slate-200 bg-white px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <p className="min-w-48 flex-1 text-sm text-slate-700" aria-live="polite">
          {pasos.length > 1 ? <span className="mr-1.5 text-xs font-semibold text-marca-700 tabular-nums">{Math.min(i, pasos.length - 1) + 1} de {pasos.length}</span> : null}
          {escribiendo ? "Estoy escribiendo lo que me dijiste…" : paso.texto}
        </p>
        {i > 0 ? (
          <Boton tamano="sm" onClick={() => setI(i - 1)}>
            Atrás
          </Boton>
        ) : null}
        {paso.toca && caja ? (
          <Boton tamano="sm" variante="primario" onClick={tocar}>
            Hazlo tú, Machi
          </Boton>
        ) : null}
        <Boton tamano="sm" variante={paso.toca && caja ? "secundario" : "primario"} onClick={() => (ultimo ? terminar() : setI(i + 1))}>
          {ultimo ? "Listo" : "Siguiente"}
        </Boton>
      </div>
    </div>
  );
}
