"use client";

import { useEffect, useRef, useState } from "react";
import { Boton } from "@/ui/boton";

const ANCHO = 640;
const ALTO = 200;

/** Donde se dibuja la firma, con el dedo o el mouse. Quien no pueda dibujar la escribe con su nombre. Entrega un PNG, o null si está vacía. */
export function Lienzo({ nombre, alCambiar }: { nombre: string; alCambiar: (png: string | null) => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const ultimo = useRef<{ x: number; y: number } | null>(null);
  const recorrido = useRef(0);
  const [vacia, setVacia] = useState(true);

  const pincel = () => {
    const c = ref.current!.getContext("2d")!;
    c.lineWidth = 3.2;
    c.lineCap = "round";
    c.lineJoin = "round";
    c.strokeStyle = c.fillStyle = "#0f172a";
    return c;
  };
  const punto = (e: React.PointerEvent) => {
    const r = ref.current!.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * ANCHO, y: ((e.clientY - r.top) / r.height) * ALTO };
  };
  const entregar = () => {
    setVacia(false);
    alCambiar(ref.current!.toDataURL("image/png"));
  };
  const borrar = () => {
    ref.current?.getContext("2d")?.clearRect(0, 0, ANCHO, ALTO);
    recorrido.current = 0;
    setVacia(true);
    alCambiar(null);
  };
  const terminar = () => {
    if (!ultimo.current) return;
    ultimo.current = null;
    if (recorrido.current > 80) entregar(); // un toque suelto no es una firma
  };
  const escribir = () => {
    borrar();
    const c = pincel();
    let t = 76;
    do c.font = `italic ${(t -= 4)}px "Snell Roundhand", "Segoe Script", "Brush Script MT", cursive`;
    while (c.measureText(nombre).width > ANCHO - 60 && t > 20);
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.fillText(nombre, ANCHO / 2, ALTO / 2);
    entregar();
  };
  // Al dibujar en un teléfono, la página no se mueve.
  useEffect(() => {
    const el = ref.current;
    const quieto = (e: TouchEvent) => e.preventDefault();
    el?.addEventListener("touchmove", quieto, { passive: false });
    return () => el?.removeEventListener("touchmove", quieto);
  }, []);

  return (
    <div>
      <div className="papel relative rounded-xl border border-slate-300">
        <canvas
          ref={ref}
          width={ANCHO}
          height={ALTO}
          role="img"
          aria-label={vacia ? "Recuadro para dibujar tu firma, vacío" : "Tu firma"}
          className="block aspect-[16/5] w-full cursor-crosshair touch-none"
          onPointerDown={(e) => {
            if (e.button !== 0) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            ultimo.current = punto(e);
          }}
          onPointerMove={(e) => {
            if (!ultimo.current) return;
            const p = punto(e);
            const c = pincel();
            c.beginPath();
            c.moveTo(ultimo.current.x, ultimo.current.y);
            c.lineTo(p.x, p.y);
            c.stroke();
            recorrido.current += Math.hypot(p.x - ultimo.current.x, p.y - ultimo.current.y);
            ultimo.current = p;
          }}
          onPointerUp={terminar}
          onPointerCancel={terminar}
        />
        <span aria-hidden className="pointer-events-none absolute inset-x-8 bottom-[22%] border-b border-dashed border-slate-300" />
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <Boton tamano="sm" icono="Eraser" onClick={borrar} disabled={vacia}>
          Borrar
        </Boton>
        <Boton tamano="sm" variante="fantasma" onClick={escribir} disabled={nombre.trim().length < 3}>
          Escribirla con mi nombre
        </Boton>
      </div>
    </div>
  );
}
