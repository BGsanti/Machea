"use client";

import clsx from "clsx";
import { useState } from "react";
import { iniciales } from "../../formato";
import { Icono } from "@/ui/icono";
import { IconoMarca } from "@/ui/marca-app";
import type { ProspectoVista } from "../datos";
import { ESTADOS, PASOS, pasoDisponible, tieneClave, type Medios } from "../secuencia";

const BASE = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
const LADO = { sm: "size-9 rounded-lg text-xs", lg: "size-14 rounded-xl text-lg" } as const;

/** El logo de la página de la empresa; si no tiene, sus iniciales. */
export function Logo({ p, tamano = "sm" }: { p: Pick<ProspectoVista, "id" | "nombre" | "conLogo">; tamano?: keyof typeof LADO }) {
  const [malo, setMalo] = useState(false);
  if (!p.conLogo || malo) return <span className={clsx("inline-flex shrink-0 items-center justify-center bg-marca-50 font-semibold text-marca-700", LADO[tamano])}>{iniciales(p.nombre)}</span>;
  return (
    <span className={clsx("inline-flex shrink-0 items-center justify-center overflow-hidden p-1", LADO[tamano])} style={{ backgroundColor: "#fff", boxShadow: "inset 0 0 0 1px rgb(15 23 42 / 0.1)" }}>
      {/* eslint-disable-next-line @next/next/no-img-element -- es un WebP de 96 px que ya sale reducido del servidor */}
      <img src={`${BASE}/api/prospectos/${p.id}/logo`} alt="" loading="lazy" className="size-full object-contain" onError={() => setMalo(true)} />
    </span>
  );
}

export function IconoCanal({ canal, className = "size-4" }: { canal: string; className?: string }) {
  if (canal === "linkedin" || canal === "whatsapp") return <IconoMarca marca={canal} className={className} />;
  return <Icono nombre={canal === "correo" ? "Mail" : canal === "llamada" ? "Phone" : "MapPin"} className={clsx("shrink-0", className)} />;
}

const COLOR_ESTADO: Record<string, string> = {
  sin_empezar: "bg-slate-100 text-slate-700",
  en_secuencia: "bg-sky-100 text-sky-800",
  respondio: "bg-amber-100 text-amber-800",
  demo: "bg-marca-100 text-marca-800",
  sin_respuesta: "bg-slate-100 text-slate-600",
  no_interesa: "bg-slate-100 text-slate-600",
};
export function EstadoProspecto({ p }: { p: Pick<ProspectoVista, "estado" | "noContactar"> }) {
  const texto = p.noContactar ? "No contactar" : tieneClave(ESTADOS, p.estado) ? ESTADOS[p.estado] : p.estado;
  return <span className={clsx("inline-flex rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap", p.noContactar ? "bg-rose-100 text-rose-800" : COLOR_ESTADO[p.estado])}>{texto}</span>;
}

export function Prioridad({ valor }: { valor: string }) {
  return (
    <span title={`Prioridad ${valor}`} className={clsx("inline-flex size-5 shrink-0 items-center justify-center rounded text-xs font-bold", valor === "A" ? "bg-marca-100 text-marca-800" : valor === "B" ? "bg-slate-200 text-slate-800" : "bg-slate-100 text-slate-600")}>
      {valor}
    </span>
  );
}

export const mediosDeVista = (p: ProspectoVista): Medios => ({
  correo: p.correos.length > 0 || p.personas.some((x) => x.correo),
  llamada: !p.conCamila && (p.telefonos.length > 0 || p.personas.some((x) => x.telefono)),
});
export const abierta = (p: ProspectoVista) => !p.noContactar && ["sin_empezar", "en_secuencia", "respondio"].includes(p.estado);
export const tocaHoy = (p: ProspectoVista, hoy: string) => abierta(p) && p.proximoEn !== null && p.proximoEn <= hoy;

/** Lo que sigue con esta empresa, en palabras. */
export function siguientePaso(p: ProspectoVista): { canal: string; titulo: string } | null {
  if (!abierta(p)) return null;
  if (p.estado === "respondio") return { canal: p.canales.find((c) => c !== "visita") ?? "llamada", titulo: "Contestarle" };
  const i = pasoDisponible(p.paso, mediosDeVista(p));
  return i === null ? null : PASOS[i]!;
}

const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
export const fechaCorta = (f: string) => `${Number(f.slice(8, 10))} ${MESES[Number(f.slice(5, 7)) - 1]}`;
export const telefonoBonito = (t: string) => (t.length === 10 ? `${t.slice(0, 3)} ${t.slice(3, 6)} ${t.slice(6)}` : t);
