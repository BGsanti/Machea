"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { confirmar } from "@/ui/confirmar";
import { avisar } from "@/ui/avisos";
import { Insignia, Tarjeta, claseInput } from "@/ui/basicos";
import { Boton, clasesBoton } from "@/ui/boton";
import { Icono } from "@/ui/icono";
import { COLUMNAS, type Mapeo } from "../columnas";
import type { ProyectoDelPanel } from "../datos";
import { analizarArchivo, eliminarProyecto, eliminarTodosLosProyectos, importarCatalogo, type ResultadoAnalisis } from "../servidor";
import { CopiarEnlace } from "./copiar-enlace";
import { EnlaceAnuncio } from "../../canales/ui/enlace-anuncio";
import { FotosDelProyecto } from "./fotos";

const SEGMENTO: Record<string, string> = { vis: "VIS", vip: "VIP", no_vis: "No VIS" };
const pesos = (n: number | null) => (n ? `$ ${Math.round(n).toLocaleString("es-CO")}` : "—");

function datosDelFormulario(archivo: File, mapeo?: Mapeo) {
  const fd = new FormData();
  fd.set("archivo", archivo);
  if (mapeo) fd.set("mapeo", JSON.stringify(mapeo));
  return fd;
}

export function CatalogoCliente({ proyectos, catalogoSlug, urlMatch }: { proyectos: ProyectoDelPanel[]; catalogoSlug: string | null; urlMatch: string | null }) {
  const router = useRouter();
  const entrada = useRef<HTMLInputElement>(null);
  const [archivo, setArchivo] = useState<File | null>(null);
  const [analisis, setAnalisis] = useState<ResultadoAnalisis | null>(null);
  const [pendiente, iniciar] = useTransition();
  const [verInactivos, setVerInactivos] = useState(false);
  const [fotosDe, setFotosDe] = useState<ProyectoDelPanel | null>(null);

  const analizar = (a: File, mapeo?: Mapeo) =>
    iniciar(async () => {
      const r = await analizarArchivo(datosDelFormulario(a, mapeo));
      if (!r.ok) avisar(r.mensaje ?? "No pudimos leer el archivo.", "error");
      setAnalisis(r.ok ? r : null);
    });

  const elegir = (a: File | undefined) => {
    if (!a) return;
    setArchivo(a);
    setAnalisis(null);
    analizar(a);
  };

  const cambiarColumna = (clave: keyof Mapeo, valor: string) => {
    if (!archivo || !analisis?.mapeo) return;
    analizar(archivo, { ...analisis.mapeo, [clave]: valor === "" ? null : Number(valor) });
  };

  const terminarBorrado = (r: { ok: boolean; mensaje?: string }) => {
    avisar(r.mensaje ?? "", r.ok ? "exito" : "error");
    if (r.ok) router.refresh();
  };

  const borrar = async (p: ProyectoDelPanel) => {
    const texto = `Se borran también sus fotos y su página (${p.slug ? `/p/${p.slug}` : "sin página"}) deja de existir. Los leads que ya llegaron se quedan.`;
    if (!(await confirmar({ titulo: `¿Borrar «${p.nombre}»?`, texto, boton: "Borrar", peligro: true }))) return;
    iniciar(async () => terminarBorrado(await eliminarProyecto(p.id)));
  };

  const borrarTodos = async () => {
    const texto = "Se borran con sus fotos y páginas. Después puedes volver a subir tu archivo. Los leads que ya llegaron se quedan.";
    if (!(await confirmar({ titulo: `¿Borrar los ${proyectos.length} proyectos?`, texto, boton: "Borrar todos", peligro: true }))) return;
    iniciar(async () => terminarBorrado(await eliminarTodosLosProyectos()));
  };

  const cargar = () =>
    archivo &&
    iniciar(async () => {
      const r = await importarCatalogo(datosDelFormulario(archivo, analisis?.mapeo));
      avisar(r.mensaje ?? "", r.ok ? "exito" : "error");
      if (r.ok) {
        setArchivo(null);
        setAnalisis(null);
        if (entrada.current) entrada.current.value = "";
        router.refresh();
      }
    });

  const activos = proyectos.filter((p) => p.activo);
  const inactivos = proyectos.filter((p) => !p.activo);
  const listos = analisis?.proyectos ?? [];
  const errores = analisis?.erroresFila ?? [];

  return (
    <>
      <Tarjeta
        titulo={proyectos.length ? "Actualizar tus proyectos" : "Sube tus proyectos"}
        icono={<Icono nombre="Upload" className="size-4 text-marca-700" />}
        acciones={
          <a href={`${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/api/catalogo/plantilla`} className="inline-flex items-center gap-1.5 text-xs font-medium text-marca-700 hover:underline">
            <Icono nombre="Download" className="size-3.5" /> Descargar plantilla
          </a>
        }
      >
        <label
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            elegir(e.dataTransfer.files[0]);
          }}
          className="flex cursor-pointer flex-col items-center gap-2 rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 px-6 py-8 text-center transition-colors hover:border-marca-400 hover:bg-marca-50/40"
        >
          <Icono nombre="FileSpreadsheet" className="size-8 text-marca-600" />
          <span className="text-sm font-semibold text-slate-800">{archivo ? archivo.name : "Elige o arrastra tu archivo"}</span>
          <span className="text-xs text-slate-500">CSV, Excel (.xlsx) o JSON · hasta 5 MB y 1000 proyectos. Un proyecto por fila.</span>
          <input
            ref={entrada}
            type="file"
            accept=".csv,.txt,.xlsx,.xlsm,.json,text/csv,application/json,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            className="sr-only"
            onChange={(e) => elegir(e.target.files?.[0])}
          />
        </label>
        {proyectos.length ? (
          <p className="mt-2 text-xs text-slate-500">
            Al volver a subir el archivo, los proyectos con el mismo nombre se actualizan (sus fotos se conservan) y los que ya no vengan quedan inactivos.
          </p>
        ) : null}

        {pendiente && !analisis ? <p className="mt-4 text-sm text-slate-500">Leyendo el archivo…</p> : null}

        {analisis?.columnas && analisis.mapeo ? (
          <div className="animate-subir mt-5 space-y-5">
            <section>
              <h3 className="text-sm font-semibold text-slate-800">1. ¿Qué columna es cada dato?</h3>
              <p className="mt-0.5 text-xs text-slate-500">Las reconocimos por su nombre. Si alguna quedó mal, cámbiala.</p>
              <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {COLUMNAS.map((c) => (
                  <label key={c.clave} className="block">
                    <span className="mb-1 block text-xs font-medium text-slate-600">
                      {c.obligatoria ? <span className="mr-0.5 text-rose-600">*</span> : null}
                      {c.etiqueta}
                    </span>
                    <select className={claseInput} value={analisis.mapeo![c.clave] ?? ""} disabled={pendiente} onChange={(e) => cambiarColumna(c.clave, e.target.value)}>
                      <option value="">— No está en el archivo —</option>
                      {analisis.columnas!.map((titulo, i) => (
                        <option key={i} value={i}>
                          {titulo || `Columna ${i + 1}`}
                        </option>
                      ))}
                    </select>
                  </label>
                ))}
              </div>
            </section>

            <section>
              <h3 className="text-sm font-semibold text-slate-800">2. Revisa antes de cargar</h3>
              <div className="mt-2 flex flex-wrap gap-2 text-sm">
                <Insignia color="bg-emerald-100 text-emerald-800">{listos.length} proyectos listos</Insignia>
                {errores.length ? <Insignia color="bg-rose-100 text-rose-800">{errores.length} filas con problemas</Insignia> : null}
              </div>
              {errores.length ? (
                <ul className="mt-3 max-h-40 space-y-1 overflow-y-auto rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-900">
                  {errores.slice(0, 50).map((e, i) => (
                    <li key={i}>
                      <strong>Fila {e.fila}:</strong> {e.mensaje}
                    </li>
                  ))}
                </ul>
              ) : null}
              {listos.length ? (
                <div className="mt-3 max-h-80 overflow-auto rounded-lg border border-slate-200">
                  <table className="w-full min-w-[640px] text-sm">
                    <thead className="sticky top-0 bg-slate-50 text-left text-xs text-slate-500">
                      <tr>
                        <th className="px-3 py-2 font-medium">Fila</th>
                        <th className="px-3 py-2 font-medium">Proyecto</th>
                        <th className="px-3 py-2 font-medium">Ubicación</th>
                        <th className="px-3 py-2 font-medium">Precio desde</th>
                        <th className="px-3 py-2 font-medium">Segmento</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {listos.slice(0, 200).map((p) => (
                        <tr key={p.fila}>
                          <td className="px-3 py-2 text-xs text-slate-400">{p.fila}</td>
                          <td className="px-3 py-2 font-medium text-slate-800">
                            {p.nombre}
                            {p.avisos.length ? <span className="block text-xs font-normal text-amber-700">{p.avisos.join(" ")}</span> : null}
                          </td>
                          <td className="px-3 py-2 text-slate-600">{[p.localidad, p.ciudad].filter(Boolean).join(", ") || "—"}</td>
                          <td className="px-3 py-2 text-slate-600">{pesos(p.precioDesde)}</td>
                          <td className="px-3 py-2 text-slate-600">{p.tipoVivienda ? SEGMENTO[p.tipoVivienda] : "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : null}
            </section>

            <div className="flex flex-wrap items-center justify-end gap-2">
              <Boton
                onClick={() => {
                  setArchivo(null);
                  setAnalisis(null);
                  if (entrada.current) entrada.current.value = "";
                }}
              >
                Cancelar
              </Boton>
              <Boton variante="primario" icono="Check" cargando={pendiente} disabled={!listos.length} onClick={cargar}>
                Cargar {listos.length} {listos.length === 1 ? "proyecto" : "proyectos"}
              </Boton>
            </div>
          </div>
        ) : null}
      </Tarjeta>

      <Tarjeta
        titulo={`Tus proyectos (${activos.length})`}
        icono={<Icono nombre="Building2" className="size-4 text-marca-700" />}
        sinRelleno
        acciones={
          proyectos.length ? (
            <Boton tamano="sm" variante="peligro" icono="Trash2" cargando={pendiente} onClick={borrarTodos}>
              Borrar todos
            </Boton>
          ) : null
        }
      >
        {activos.length === 0 ? (
          <p className="px-4 py-10 text-center text-sm text-slate-500">Todavía no hay proyectos. Sube tu archivo arriba; puedes empezar con la plantilla.</p>
        ) : (
          <>
            {catalogoSlug && urlMatch ? (
              <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 bg-marca-50/40 px-4 py-3">
                <div className="min-w-0 flex-1 basis-56">
                  <p className="text-sm font-semibold text-slate-800">Formulario general (match)</p>
                  <p className="text-xs text-slate-500">Con el % de match, entre todos tus proyectos. Tu catálogo lo abres desde «Encuentra tu hogar ideal».</p>
                </div>
                <span className="flex flex-wrap items-center gap-1.5">
                  <a href={urlMatch} target="_blank" rel="noopener" className={clasesBoton("secundario", "sm")}>
                    <Icono nombre="ExternalLink" className="size-3.5" /> Abrir
                  </a>
                  <CopiarEnlace ruta={urlMatch} />
                  <EnlaceAnuncio ruta={urlMatch} nombre="Formulario general" />
                  <a href={`/c/${catalogoSlug}`} target="_blank" rel="noopener" className={clasesBoton("secundario", "sm")}>
                    <Icono nombre="Building2" className="size-3.5" /> Catálogo
                  </a>
                  <CopiarEnlace ruta={`/c/${catalogoSlug}`} etiqueta="Copiar catálogo" />
                </span>
              </div>
            ) : null}
            <ul className="divide-y divide-slate-100">
              {activos.map((p) => (
                <FilaProyecto key={p.id} p={p} alFotos={() => setFotosDe(p)} conEnlaces={Boolean(catalogoSlug)} alBorrar={() => borrar(p)} />
              ))}
            </ul>
          </>
        )}
        {inactivos.length ? (
          <div className="border-t border-slate-100 px-4 py-3">
            <button type="button" className="text-xs font-medium text-slate-500 hover:text-slate-700" onClick={() => setVerInactivos(!verInactivos)}>
              {verInactivos ? "Ocultar" : "Ver"} {inactivos.length} {inactivos.length === 1 ? "proyecto inactivo" : "proyectos inactivos"} (ya no venían en el archivo)
            </button>
            {verInactivos ? (
              <ul className="mt-2 divide-y divide-slate-100 opacity-70">
                {inactivos.map((p) => (
                  <FilaProyecto key={p.id} p={p} alFotos={() => setFotosDe(p)} conEnlaces={false} alBorrar={() => borrar(p)} />
                ))}
              </ul>
            ) : null}
          </div>
        ) : null}
      </Tarjeta>

      {fotosDe ? <FotosDelProyecto proyecto={fotosDe} alCerrar={() => setFotosDe(null)} /> : null}
    </>
  );
}

function FilaProyecto({ p, alFotos, conEnlaces, alBorrar }: { p: ProyectoDelPanel; alFotos: () => void; conEnlaces: boolean; alBorrar: () => void }) {
  return (
    <li className="flex flex-wrap items-center gap-3 px-4 py-3">
      <div className="min-w-0 flex-1 basis-56">
        <p className="truncate text-sm font-semibold text-slate-800">{p.nombre}</p>
        <p className="truncate text-xs text-slate-500">
          {[p.localidad, p.ciudad].filter(Boolean).join(", ") || "Sin ubicación"} · {pesos(p.precioDesde)}
          {p.tipoVivienda ? ` · ${SEGMENTO[p.tipoVivienda]}` : ""}
          {p.habitaciones.length ? ` · ${p.habitaciones.join(" y ")} hab.` : ""}
        </p>
      </div>
      <Boton tamano="sm" icono="ImagePlus" onClick={alFotos}>
        {p.fotos ? `${p.fotos} ${p.fotos === 1 ? "foto" : "fotos"}` : "Subir fotos"}
      </Boton>
      {conEnlaces && p.slug ? (
        <span className="flex items-center gap-1.5">
          <a href={`/p/${p.slug}`} target="_blank" rel="noopener" className={clasesBoton("secundario", "sm")}>
            <Icono nombre="ExternalLink" className="size-3.5" /> Ver página
          </a>
          <CopiarEnlace ruta={`/p/${p.slug}`} />
          <EnlaceAnuncio ruta={`/p/${p.slug}`} nombre={p.nombre} />
        </span>
      ) : null}
      <button
        type="button"
        className="rounded-md p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
        aria-label={`Borrar ${p.nombre}`}
        title="Borrar proyecto"
        onClick={alBorrar}
      >
        <Icono nombre="Trash2" className="size-4" />
      </button>
    </li>
  );
}
