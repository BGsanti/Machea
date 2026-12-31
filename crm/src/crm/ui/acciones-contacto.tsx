"use client";

import { Icono } from "@/ui/icono";
import { IconoMarca } from "@/ui/marca-app";
import { enlaceLlamada, enlaceWhatsApp } from "../formato";

/** Llamar y escribir por WhatsApp a un toque. Sin teléfono válido no muestra nada. */
export function AccionesContacto({ telefono, nombre, tamano = "sm", soloIconos = false, destacar = false }: { telefono: unknown; nombre?: string; tamano?: "sm" | "md"; soloIconos?: boolean; /** Llamar es lo que toca ahora. */ destacar?: boolean }) {
  const llamar = enlaceLlamada(telefono);
  const whatsapp = enlaceWhatsApp(telefono, nombre ? `Hola ${nombre.split(" ")[0]}, te escribo de parte del equipo de ventas.` : undefined);
  if (!llamar || !whatsapp) return null;
  const caja = soloIconos ? "size-8 justify-center" : tamano === "md" ? "h-9 px-3 text-sm" : "h-8 px-2.5 text-xs";
  const base = `inline-flex items-center gap-1.5 rounded-[10px] border font-medium transition-[color,background-color,border-color,transform] duration-150 active:translate-y-px ${caja}`;
  return (
    <span className="inline-flex items-center gap-1.5">
      <a href={llamar} className={`${base} ${destacar ? "border-transparent bg-marca-600 text-white hover:bg-marca-700" : "border-slate-200 bg-white text-slate-700 hover:border-marca-500 hover:text-marca-700"}`} title="Llamar" aria-label={nombre ? `Llamar a ${nombre}` : "Llamar"}>
        <Icono nombre="PhoneCall" className="size-3.5" /> {soloIconos ? null : "Llamar"}
      </a>
      <a
        href={whatsapp}
        target="_blank"
        rel="noopener noreferrer"
        className={`${base} border-slate-200 bg-white text-slate-700 hover:border-emerald-500 hover:text-emerald-700`}
        title="Escribir por WhatsApp"
        aria-label={nombre ? `Escribir por WhatsApp a ${nombre}` : "Escribir por WhatsApp"}
      >
        <IconoMarca marca="whatsapp" className="size-3.5" /> {soloIconos ? null : "WhatsApp"}
      </a>
    </span>
  );
}
