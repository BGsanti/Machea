"use client";

import { useEffect, useLayoutEffect } from "react";

/** ¿Esta pantalla está dentro de la ventana de Machi? */
export const enMarco = () => typeof window !== "undefined" && window.self !== window.top;

const usarAntesDePintar = typeof window === "undefined" ? useEffect : useLayoutEffect;

/** Dentro de la ventana de Machi, el CRM se muestra sin sus barras: las reglas están en globals.css (`data-marco`, `data-cromo`). */
export function Marco() {
  usarAntesDePintar(() => {
    if (enMarco()) document.documentElement.dataset.marco = "1";
  }, []);
  return null;
}
