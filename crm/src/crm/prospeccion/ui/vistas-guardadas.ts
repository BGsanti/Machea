"use client";

import { useEffect, useState } from "react";
import { DATOS, OPCIONES_ESTADO, SIN_FILTROS, VISTAS, type Filtros } from "../vista";

const LLAVE = "machea:prospeccion:vistas";
export interface VistaGuardada {
  nombre: string;
  filtros: Filtros;
}

/** El nombre sale solo de lo que se filtró: «Bogotá · Prioridad A». */
export function nombreDeVista(f: Filtros, nombreDe: (id: string) => string): string {
  return [
    f.vista ? VISTAS.find((v) => v.id === f.vista)?.titulo : null,
    f.ciudad,
    f.prioridad ? `Prioridad ${f.prioridad}` : null,
    f.tipo ? (f.tipo === "constructora" ? "Constructoras" : "Inmobiliarias") : null,
    f.datos ? Object.entries(DATOS).find(([k]) => k === f.datos)?.[1].titulo : null,
    f.estado ? OPCIONES_ESTADO.find(([k]) => k === f.estado)?.[1] : null,
    f.quien ? (f.quien === "nadie" ? "Sin asignar" : nombreDe(f.quien)) : null,
    f.fuente,
    f.q ? `«${f.q}»` : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

const leer = (): VistaGuardada[] => {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(LLAVE) ?? "[]");
    return Array.isArray(v) ? v.filter((x) => typeof x?.nombre === "string" && x.filtros).map((x) => ({ nombre: x.nombre, filtros: { ...SIN_FILTROS, ...x.filtros } })) : [];
  } catch {
    return [];
  }
};

/** Las vistas de cada persona, guardadas en su navegador. */
export function useVistasGuardadas() {
  const [vistas, setVistas] = useState<VistaGuardada[]>([]);
  useEffect(() => setVistas(leer()), []);
  const guardar = (nuevas: VistaGuardada[]) => {
    setVistas(nuevas);
    try {
      localStorage.setItem(LLAVE, JSON.stringify(nuevas));
    } catch {
      // Sin almacenamiento (navegación privada) duran hasta recargar.
    }
  };
  return { vistas, agregar: (v: VistaGuardada) => guardar([...vistas.filter((x) => x.nombre !== v.nombre), v].slice(-12)), quitar: (nombre: string) => guardar(vistas.filter((x) => x.nombre !== nombre)) };
}
