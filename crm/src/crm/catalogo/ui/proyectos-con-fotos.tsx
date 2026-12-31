"use client";

import { useState } from "react";
import { EnlaceAnuncio } from "../../canales/ui/enlace-anuncio";
import { Boton, clasesBoton } from "@/ui/boton";
import { Icono } from "@/ui/icono";
import type { ProyectoDelPanel } from "../datos";
import { CopiarEnlace } from "./copiar-enlace";
import { FotosDelProyecto } from "./fotos";

/**
 * La lista de proyectos del inicio de Formularios: cada uno con su página y, desde aquí mismo, la opción de subir sus
 * fotos (la misma ventana que usa el paso «Proyectos»), para no tener que ir a otra pestaña.
 */
export function ProyectosConFotos({ proyectos }: { proyectos: ProyectoDelPanel[] }) {
  const [fotosDe, setFotosDe] = useState<ProyectoDelPanel | null>(null);
  return (
    <>
      <ul className="mt-4 divide-y divide-slate-100 rounded-lg border border-slate-200">
        {proyectos.map((p) => (
          <li key={p.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
            <span className="min-w-0 flex-1 basis-48">
              <span className="block truncate text-sm font-semibold text-slate-800">{p.nombre}</span>
              <span className="block truncate text-xs text-slate-500">{[p.localidad, p.ciudad].filter(Boolean).join(", ") || "Sin ubicación"}</span>
            </span>
            <Boton tamano="sm" icono="ImagePlus" onClick={() => setFotosDe(p)}>
              {p.fotos ? `${p.fotos} ${p.fotos === 1 ? "foto" : "fotos"}` : "Subir fotos"}
            </Boton>
            {p.slug ? (
              <span className="flex items-center gap-1.5">
                <a href={`/p/${p.slug}`} target="_blank" rel="noopener" className={clasesBoton("secundario", "sm")}>
                  <Icono nombre="ExternalLink" className="size-3.5" /> Ver página
                </a>
                <CopiarEnlace ruta={`/p/${p.slug}`} />
                <EnlaceAnuncio ruta={`/p/${p.slug}`} nombre={p.nombre} />
              </span>
            ) : null}
          </li>
        ))}
      </ul>
      {fotosDe ? <FotosDelProyecto proyecto={fotosDe} alCerrar={() => setFotosDe(null)} /> : null}
    </>
  );
}
