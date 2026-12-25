"use client";

import clsx from "clsx";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { enlacePermitido, puede } from "@/auth/permisos";
import { Icono } from "@/ui/icono";
import { enlaceActivo } from "../../apps";
import { perfilDe } from "../../perfiles";

const ABAJO = ["inicio", "leads", "citas"];

/**
 * En el celular la navegación va abajo, al alcance del pulgar y con nombre: la barra lateral de solo íconos se comía parte de
 * la pantalla y obligaba a adivinar. En el centro, lo que más se hace: calificar. Lo demás queda en «Más».
 */
export function BarraMovil({ perfil, rol, cuenta }: { perfil: string; rol: string; cuenta: ReactNode }) {
  const ruta = usePathname();
  const [abierto, setAbierto] = useState(false);
  const nav = perfilDe(perfil).nav.filter((e) => enlacePermitido(rol, e.id));
  const calificando = ruta.startsWith("/calificar");
  const activo = calificando ? null : enlaceActivo(ruta, nav);
  const abajo = nav.filter((e) => ABAJO.includes(e.id));
  const resto = nav.filter((e) => !ABAJO.includes(e.id));

  useEffect(() => setAbierto(false), [ruta]);
  useEffect(() => {
    if (!abierto) return;
    const tecla = (e: KeyboardEvent) => e.key === "Escape" && setAbierto(false);
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, [abierto]);

  const boton = (esActivo: boolean) =>
    clsx("flex h-14 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors", esActivo ? "text-white" : "text-riel-texto");
  const enlace = (id: string) => {
    const e = abajo.find((x) => x.id === id);
    return e ? (
      <Link key={e.id} href={e.href} data-recorrido={e.id} aria-current={activo?.id === e.id ? "page" : undefined} className={boton(activo?.id === e.id)}>
        <Icono nombre={e.icono} className={clsx("size-5", activo?.id === e.id && "text-marca-500")} />
        {e.etiqueta}
      </Link>
    ) : null;
  };

  return (
    <div className="relative z-30 shrink-0 bg-riel text-white md:hidden">
      {abierto ? (
        <>
          <button type="button" tabIndex={-1} aria-label="Cerrar" onClick={() => setAbierto(false)} className="fixed inset-0 -z-10 bg-black/50" />
          <div id="mas-secciones" className="animate-subir absolute inset-x-0 bottom-full rounded-t-2xl border-b border-white/10 bg-riel p-3 shadow-2xl">
            <ul className="grid grid-cols-2 gap-1">
              {[...resto, { id: "tareas", etiqueta: "Mis tareas", icono: "ListChecks", href: "/ventas/o/tareas?vista=mias_abiertas" }].map((e) => (
                <li key={e.id}>
                  <Link href={e.href} onClick={() => setAbierto(false)} className={clsx("flex items-center gap-2.5 rounded-xl px-3 py-3 text-sm font-medium", activo?.id === e.id ? "bg-marca-500/15 text-white" : "text-riel-texto active:bg-white/8")}>
                    <Icono nombre={e.icono} className="size-5" /> {e.etiqueta}
                  </Link>
                </li>
              ))}
            </ul>
            <div className="mt-2">{cuenta}</div>
          </div>
        </>
      ) : null}
      <nav aria-label="Secciones" className="flex items-stretch bg-riel px-1 pb-[env(safe-area-inset-bottom)]">
        {enlace("inicio")}
        {enlace("leads")}
        {puede(rol, "escribir") ? (
          <Link href="/calificar" aria-current={calificando ? "page" : undefined} className={boton(calificando)}>
            <span className={clsx("inline-flex h-7 w-11 items-center justify-center rounded-full bg-marca-500 text-white", calificando && "ring-2 ring-white/40")}>
              <Icono nombre="BadgeCheck" className="size-5" />
            </span>
            Calificar
          </Link>
        ) : null}
        {enlace("citas")}
        <button type="button" aria-expanded={abierto} aria-controls="mas-secciones" onClick={() => setAbierto(!abierto)} className={boton(abierto || resto.some((e) => e.id === activo?.id))}>
          <Icono nombre={abierto ? "X" : "Ellipsis"} className="size-5" />
          Más
        </button>
      </nav>
    </div>
  );
}
