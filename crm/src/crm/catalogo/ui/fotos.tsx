"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { confirmar } from "@/ui/confirmar";
import { avisar } from "@/ui/avisos";
import { Boton } from "@/ui/boton";
import { Icono } from "@/ui/icono";
import { Modal } from "@/ui/modal";
import type { ProyectoDelPanel } from "../datos";
import type { FotoDelPanel } from "../fotos";
import { ponerDePortada, quitarFoto, subirFoto, verFotos } from "../servidor";

const urlFoto = (id: string) => `${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/api/fotos/${id}`;

/** Las fotos de un proyecto: la primera es la portada (la que sale en el catálogo y en el match). */
export function FotosDelProyecto({ proyecto, alCerrar }: { proyecto: ProyectoDelPanel; alCerrar: () => void }) {
  const router = useRouter();
  const entrada = useRef<HTMLInputElement>(null);
  const [fotos, setFotos] = useState<FotoDelPanel[] | null>(null);
  const [subiendo, setSubiendo] = useState<string | null>(null);
  const [pendiente, iniciar] = useTransition();

  const cargar = useCallback(async () => {
    const r = await verFotos(proyecto.id);
    if (r.ok) setFotos(r.fotos ?? []);
    else avisar(r.mensaje ?? "No pudimos cargar las fotos.", "error");
  }, [proyecto.id]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  const subir = async (lista: FileList | null) => {
    if (!lista?.length) return;
    const archivos = Array.from(lista);
    let bien = 0;
    for (const [i, archivo] of archivos.entries()) {
      setSubiendo(`Subiendo ${i + 1} de ${archivos.length}…`);
      const fd = new FormData();
      fd.set("foto", archivo);
      const r = await subirFoto(proyecto.id, fd);
      if (r.ok) bien++;
      else avisar(`${archivo.name}: ${r.mensaje ?? "no se pudo subir."}`, "error");
    }
    setSubiendo(null);
    if (entrada.current) entrada.current.value = "";
    if (bien) avisar(bien === 1 ? "Foto subida." : `${bien} fotos subidas.`, "exito");
    await cargar();
    router.refresh();
  };

  const accion = (fn: () => Promise<{ ok: boolean; mensaje?: string }>) =>
    iniciar(async () => {
      const r = await fn();
      if (!r.ok) avisar(r.mensaje ?? "No se pudo.", "error");
      await cargar();
      router.refresh();
    });

  return (
    <Modal abierto alCerrar={alCerrar} titulo={`Fotos de ${proyecto.nombre}`} ancho="lg" pie={<Boton onClick={alCerrar}>Listo</Boton>}>
      <label className="flex cursor-pointer flex-col items-center gap-1.5 rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 px-6 py-6 text-center hover:border-marca-400">
        <Icono nombre="ImagePlus" className="size-7 text-marca-600" />
        <span className="text-sm font-semibold text-slate-800">{subiendo ?? "Subir fotos"}</span>
        <span className="text-xs text-slate-500">JPG, PNG o WEBP, hasta 8 MB cada una. Puedes elegir varias. Máximo 12 por proyecto.</span>
        <input ref={entrada} type="file" multiple accept="image/jpeg,image/png,image/webp" className="sr-only" disabled={Boolean(subiendo)} onChange={(e) => void subir(e.target.files)} />
      </label>

      {fotos === null ? (
        <p className="mt-4 text-sm text-slate-500">Cargando…</p>
      ) : fotos.length === 0 ? (
        <p className="mt-4 text-sm text-slate-500">Este proyecto todavía no tiene fotos. La primera que subas será la portada.</p>
      ) : (
        <ul className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
          {fotos.map((f, i) => (
            <li key={f.id} className="overflow-hidden rounded-lg border border-slate-200 bg-white">
              <div className="relative aspect-[4/3] bg-slate-100">
                {/* eslint-disable-next-line @next/next/no-img-element -- la sirve nuestra ruta /api/fotos, ya procesada */}
                <img src={urlFoto(f.id)} alt={`Foto ${i + 1} de ${proyecto.nombre}`} className="size-full object-cover" loading="lazy" />
                {i === 0 ? <span className="absolute top-2 left-2 rounded-full bg-marca-600 px-2 py-0.5 text-[11px] font-semibold text-white">Portada</span> : null}
              </div>
              <div className="flex items-center justify-between gap-1 px-2 py-1.5">
                {i === 0 ? (
                  <span className="text-xs text-slate-500">Sale primero</span>
                ) : (
                  <button type="button" disabled={pendiente} className="text-xs font-medium text-marca-700 hover:underline" onClick={() => accion(() => ponerDePortada(f.id))}>
                    Hacer portada
                  </button>
                )}
                <button
                  type="button"
                  disabled={pendiente}
                  aria-label={`Eliminar foto ${i + 1}`}
                  className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                  onClick={async () => {
                    if (await confirmar({ titulo: "¿Eliminar esta foto?", boton: "Eliminar", peligro: true })) accion(() => quitarFoto(f.id));
                  }}
                >
                  <Icono nombre="Trash2" className="size-4" />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Modal>
  );
}
