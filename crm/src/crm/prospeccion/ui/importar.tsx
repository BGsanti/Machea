"use client";

import { useState, useTransition } from "react";
import { avisar } from "@/ui/avisos";
import { claseInput } from "@/ui/basicos";
import { Boton } from "@/ui/boton";
import { Icono } from "@/ui/icono";
import { Modal } from "@/ui/modal";
import { tamanoDescomprimido } from "../../catalogo/zip";
import { leerListaCsv, LIMITES_IMPORTACION, type Archivo } from "../../importacion";
import { importarProspectos, type ResultadoProspectos } from "../acciones";
import { asociar, CAMPOS, deHoja, type CampoProspecto, type Mapa } from "../importar";

type Hoja = { nombre: string; columnas: string[]; filas: Record<string, string>[]; mapa: Mapa };
const LISTA = Object.keys(CAMPOS) as CampoProspecto[];

const comoHoja = (nombre: string, a: Archivo): Hoja | null => ("error" in a ? null : { nombre, ...a, mapa: asociar(a.columnas) });

/** Excel (cualquier hoja, con los títulos donde estén) o CSV. Se lee en el navegador: el archivo no sale del computador. */
async function leer(archivo: File): Promise<Hoja[] | string> {
  if (archivo.size > LIMITES_IMPORTACION.bytes) return "El archivo pesa más de 8 MB. Divídelo en partes.";
  const datos = new Uint8Array(await archivo.arrayBuffer());
  if (datos[0] !== 0x50 || datos[1] !== 0x4b) {
    const a = leerListaCsv(datos);
    if ("error" in a) return a.error;
    const h = comoHoja("CSV", a);
    return h?.mapa.empresa ? [h] : "No encontramos una columna con el nombre de la empresa. Ponle «Empresa» como título.";
  }
  const pesa = tamanoDescomprimido(datos);
  if (pesa === null || pesa > 80 * 1024 * 1024) return "No pudimos leer este Excel. Guárdalo de nuevo como .xlsx o como CSV.";
  try {
    const { default: leerLibro } = await import("read-excel-file/browser");
    const libro = await leerLibro(new Blob([datos]));
    const leidas = libro.map((h) => ({ nombre: h.sheet, archivo: deHoja(h.data) }));
    const hojas = leidas.map((h) => comoHoja(h.nombre, h.archivo)).filter((h) => h !== null);
    if (hojas.length) return hojas;
    const primero = leidas[0]?.archivo;
    return primero && "error" in primero ? primero.error : "Este Excel está vacío.";
  } catch {
    return "No pudimos leer este Excel. Guárdalo de nuevo como .xlsx o como CSV.";
  }
}

export function ImportarProspectos({ alCerrar }: { alCerrar: () => void }) {
  const [hojas, setHojas] = useState<Hoja[]>([]);
  const [cual, setCual] = useState(0);
  const [archivo, setArchivo] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [total, setTotal] = useState<ResultadoProspectos | null>(null);
  const [avance, setAvance] = useState(0);
  const [pendiente, iniciar] = useTransition();
  const hoja = hojas[cual];

  const elegir = async (f: File) => {
    const r = await leer(f);
    setTotal(null);
    setArchivo(f.name);
    if (typeof r === "string") {
      setError(r);
      setHojas([]);
      return;
    }
    setError(null);
    setHojas(r);
    setCual(0);
  };

  const importar = () =>
    iniciar(async () => {
      if (!hoja) return;
      const suma: ResultadoProspectos = { nuevas: 0, completadas: 0, iguales: 0, malas: 0 };
      let corte: string | null = null;
      for (let i = 0; i < hoja.filas.length && !corte; i += LIMITES_IMPORTACION.porLote) {
        setAvance(i);
        try {
          const r = await importarProspectos(hoja.filas.slice(i, i + LIMITES_IMPORTACION.porLote), hoja.mapa, archivo);
          for (const k of ["nuevas", "completadas", "iguales", "malas"] as const) suma[k] += r[k];
          corte = r.error ?? null;
        } catch {
          corte = "La importación se cortó. Vuelve a subir el mismo archivo: lo que ya entró no se repite.";
        }
      }
      setError(corte);
      setTotal(suma);
      if (!corte) avisar(`${suma.nuevas} empresas nuevas.`);
    });

  return (
    <Modal
      abierto
      alCerrar={alCerrar}
      titulo="Importar empresas"
      ancho="lg"
      pie={
        <>
          <Boton onClick={alCerrar}>{total ? "Cerrar" : "Cancelar"}</Boton>
          {!total ? (
            <Boton variante="primario" icono="Upload" cargando={pendiente} disabled={!hoja?.mapa.empresa} onClick={importar}>
              {pendiente ? `Importando ${avance} de ${hoja?.filas.length}` : hoja ? `Importar ${hoja.filas.length} filas` : "Importar"}
            </Boton>
          ) : null}
        </>
      }
    >
      {error ? (
        <p role="alert" className="mb-3 rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
          {error}
        </p>
      ) : null}
      {total ? (
        <ul className="space-y-1 text-sm text-slate-700">
          <li>
            <strong className="text-slate-800">{total.nuevas}</strong> empresas nuevas
          </li>
          <li>
            <strong className="text-slate-800">{total.completadas}</strong> ya estaban y se completaron con datos nuevos
          </li>
          <li>
            <strong className="text-slate-800">{total.iguales}</strong> ya estaban iguales
          </li>
          {total.malas ? <li>{total.malas} filas sin nombre de empresa, omitidas</li> : null}
        </ul>
      ) : (
        <div className="space-y-4">
          <label className="flex cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed border-slate-300 px-6 py-8 text-center focus-within:border-marca-600 hover:border-marca-600 hover:bg-marca-50/40">
            <Icono nombre="FileSpreadsheet" className="size-8 text-slate-400" />
            <span className="mt-2 text-sm font-medium text-slate-700">{archivo || "Elige un archivo de Excel o CSV"}</span>
            <span className="text-xs text-slate-500">Las empresas que ya están no se repiten: solo se completa lo que les falte.</span>
            <input
              type="file"
              accept=".xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              className="sr-only"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (f) void elegir(f);
              }}
            />
          </label>
          {hojas.length > 1 ? (
            <label className="block text-xs text-slate-600">
              Hoja del Excel
              <select value={cual} onChange={(e) => setCual(Number(e.target.value))} className={`${claseInput} mt-1`}>
                {hojas.map((h, i) => (
                  <option key={h.nombre} value={i}>
                    {h.nombre} ({h.filas.length} filas)
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          {hoja ? (
            <div>
              <p className="mb-2 text-sm text-slate-700">Revisa qué columna va en cada espacio. Los teléfonos y correos que no sirven se quitan solos.</p>
              <div className="grid gap-3 sm:grid-cols-2">
                {LISTA.map((c) => (
                  <label key={c} className="text-xs text-slate-600">
                    {c === "empresa" ? <span className="text-rose-600">* </span> : null}
                    {CAMPOS[c].etiqueta}
                    <select value={hoja.mapa[c] ?? ""} onChange={(e) => setHojas(hojas.map((h, i) => (i === cual ? { ...h, mapa: { ...h.mapa, [c]: e.target.value || undefined } } : h)))} className={`${claseInput} mt-1`}>
                      <option value="">(no viene)</option>
                      {hoja.columnas.map((x) => (
                        <option key={x}>{x}</option>
                      ))}
                    </select>
                  </label>
                ))}
              </div>
            </div>
          ) : null}
        </div>
      )}
    </Modal>
  );
}
