import clsx from "clsx";
import type { CSSProperties } from "react";
import hoja from "./machi.webp";
import estilos from "./machi.module.css";

export type Gesto = "quieto" | "saluda" | "habla" | "piensa" | "feliz";
const GESTOS: Record<Exclude<Gesto, "quieto">, { fila: number; cuadros: number; dura: string }> = {
  saluda: { fila: 1, cuadros: 20, dura: "1.6s" },
  habla: { fila: 2, cuadros: 16, dura: "1.2s" },
  piensa: { fila: 3, cuadros: 24, dura: "2.2s" },
  feliz: { fila: 4, cuadros: 18, dura: "1.3s" },
};

/** Machi con su gesto. Es adorno: el texto de al lado dice lo mismo. */
export function CaraMachi({ gesto, tam }: { gesto: Gesto; tam: number }) {
  const g = gesto === "quieto" ? null : GESTOS[gesto];
  return (
    <span
      key={gesto}
      aria-hidden
      className={clsx("block", estilos.cara, g ? estilos.gesto : estilos.quieto, (gesto === "saluda" || gesto === "feliz") && estilos.unaVez)}
      style={{ "--tam": `${tam}px`, "--fila": g?.fila ?? 0, "--cuadros": g?.cuadros ?? 1, "--dura": g?.dura ?? "1s", backgroundImage: `url(${hoja.src})` } as CSSProperties}
    />
  );
}
