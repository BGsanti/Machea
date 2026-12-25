"use client";

import { useState, useTransition } from "react";
import { avisar } from "@/ui/avisos";
import { claseInput } from "@/ui/basicos";
import { Boton } from "@/ui/boton";
import { Icono } from "@/ui/icono";
import { Modal } from "@/ui/modal";
import { tamanoDescomprimido } from "../../catalogo/zip";
import { asociarColumnas, columnaDeLlegada, deHojaDeExcel, faltanPorAsociar, leerListaCsv, LIMITES_IMPORTACION, type Archivo } from "../../importacion";
import { obtenerObjeto } from "../../objetos";
import { importarRegistros, type ResultadoImportacion } from "../../servidor/acciones";
import { camposFormulario } from "../../validacion";

/** El Excel se lee en el navegador: el archivo no sale del computador, solo las filas que se importan. */
async function leerExcel(datos: Uint8Array<ArrayBuffer>): Promise<Archivo> {
  const malo = { error: "No pudimos leer este Excel. Guárdalo de nuevo como .xlsx o como CSV." };
  const pesa = tamanoDescomprimido(datos);
  if (datos.byteLength > LIMITES_IMPORTACION.bytes || pesa === null || pesa > 80 * 1024 * 1024) return malo;
  try {
    const { readSheet } = await import("read-excel-file/browser");
    return deHojaDeExcel(await readSheet(new Blob([datos])));
  } catch {
    return malo;
  }
}

/** `de`: el CRM de donde sale la lista, cuando se llega desde Conexiones. */
export function ImportarCsv({ objeto, de, alCerrar }: { objeto: string; de?: string; alCerrar: () => void }) {
  const def = obtenerObjeto(objeto)!;
  const campos = camposFormulario(def).filter((c) => c.tipo !== "polimorfico");
  const [cabeceras, setCabeceras] = useState<string[]>([]);
  const [filas, setFilas] = useState<Record<string, string>[]>([]);
  const [mapa, setMapa] = useState<Record<string, string>>({});
  const [resultado, setResultado] = useState<ResultadoImportacion | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [avance, setAvance] = useState(0);
  const [pendiente, iniciar] = useTransition();
  const [deAntes, setDeAntes] = useState(Boolean(de));
  const [llegada, setLlegada] = useState("");

  const leerArchivo = async (archivo: File) => {
    setResultado(null);
    const datos = new Uint8Array(await archivo.arrayBuffer());
    const r = datos[0] === 0x50 && datos[1] === 0x4b ? await leerExcel(datos) : leerListaCsv(datos);
    if ("error" in r) {
      setError(r.error);
      setCabeceras([]);
      setFilas([]);
      return;
    }
    setError(null);
    setCabeceras(r.columnas);
    setFilas(r.filas);
    setMapa(asociarColumnas(campos, r.columnas));
    setLlegada(columnaDeLlegada(r.columnas));
  };

  // Por lotes: una lista larga avanza a la vista y, si se corta la conexión, lo ya importado queda guardado.
  const importar = () =>
    iniciar(async () => {
      const convertidas = filas.map((f) => Object.fromEntries(Object.entries(mapa).filter(([, h]) => h).map(([campo, h]) => [campo, f[h] ?? ""]).concat(deAntes && llegada ? [["llego", f[llegada] ?? ""]] : [])));
      const total: ResultadoImportacion = { ok: true, creados: 0, repetidos: 0, fallidos: [] };
      let corte: string | null = null;
      for (let i = 0; i < convertidas.length && !corte; i += LIMITES_IMPORTACION.porLote) {
        setAvance(i);
        try {
          const r = await importarRegistros(objeto, convertidas.slice(i, i + LIMITES_IMPORTACION.porLote), i, deAntes && objeto === "candidatos" ? { de: de ?? "archivo" } : undefined);
          total.creados += r.creados;
          total.repetidos += r.repetidos;
          total.fallidos.push(...r.fallidos);
          if (r.mensaje) corte = r.mensaje;
        } catch {
          corte = `La importación se cortó después de la fila ${i + 1}. Vuelve a subir el mismo archivo: las personas que ya entraron se omiten.`;
        }
      }
      setError(corte);
      setResultado(total);
      const errores = total.fallidos.length - total.repetidos;
      avisar(
        `${total.creados} importados${total.repetidos ? `, ${total.repetidos} repetidos` : ""}${errores ? `, ${errores} con errores` : ""}.`,
        corte || (total.creados === 0 && errores) ? "error" : "exito",
      );
    });

  const faltan = faltanPorAsociar(campos, mapa);
  const conErrores = resultado ? resultado.fallidos.length - resultado.repetidos : 0;

  return (
    <Modal
      abierto
      alCerrar={alCerrar}
      titulo={`Importar ${def.etiquetaPlural.toLowerCase()}`}
      ancho="lg"
      pie={
        <>
          <Boton onClick={alCerrar}>{resultado ? "Cerrar" : "Cancelar"}</Boton>
          {!resultado ? (
            <Boton variante="primario" icono="Upload" cargando={pendiente} disabled={filas.length === 0 || faltan.length > 0} onClick={importar}>
              {pendiente ? `Importando ${avance} de ${filas.length}` : `Importar ${filas.length || ""} registro${filas.length === 1 ? "" : "s"}`}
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
      {resultado ? (
        <div className="space-y-3">
          <p className="text-sm">
            <strong>{resultado.creados}</strong> importados
            {resultado.repetidos ? `, ${resultado.repetidos} omitidos porque ya estaban` : ""}
            {conErrores ? <span className="text-rose-700">, {conErrores} con errores</span> : null}.
          </p>
          {resultado.fallidos.length ? (
            <ul className="max-h-60 overflow-auto rounded-md border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
              {resultado.fallidos.slice(0, 100).map((f) => (
                <li key={f.fila}>
                  Fila {f.fila}: {f.mensaje}
                </li>
              ))}
              {resultado.fallidos.length > 100 ? <li className="mt-1 font-medium">Y {resultado.fallidos.length - 100} filas más.</li> : null}
            </ul>
          ) : null}
        </div>
      ) : (
        <div className="space-y-4">
          <label className="flex cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed border-slate-300 px-6 py-8 text-center hover:border-marca-600 hover:bg-marca-50/40">
            <Icono nombre="Upload" className="size-8 text-slate-400" />
            <span className="mt-2 text-sm font-medium text-slate-700">Elige un archivo de Excel o CSV</span>
            <span className="text-xs text-slate-500">La primera fila debe tener los nombres de las columnas. Máximo 5.000 filas por archivo.</span>
            <input type="file" accept=".xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" className="sr-only" onChange={(e) => {
                const archivo = e.target.files?.[0];
                e.target.value = ""; // así se puede volver a elegir el mismo archivo después de corregirlo
                if (archivo) void leerArchivo(archivo);
              }} />
          </label>
          {cabeceras.length ? (
            <>
              {objeto === "candidatos" ? (
                <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5">
                  <label className="flex items-start gap-2 text-sm text-slate-700">
                    <input type="checkbox" className="mt-0.5" checked={deAntes} onChange={(e) => setDeAntes(e.target.checked)} />
                    <span>
                      Son contactos de antes, no leads que acaban de llegar
                      <span className="block text-xs text-slate-500">Entran como «Contactado» y no cuentan para el tiempo de respuesta de tu equipo.</span>
                    </span>
                  </label>
                  {deAntes ? (
                    <label className="mt-2 block text-xs text-slate-600">
                      Fecha en que llegó cada uno
                      <select value={llegada} onChange={(e) => setLlegada(e.target.value)} className={`${claseInput} mt-1`}>
                        <option value="">(la lista no la trae)</option>
                        {cabeceras.map((h) => (
                          <option key={h} value={h}>
                            {h}
                          </option>
                        ))}
                      </select>
                    </label>
                  ) : null}
                </div>
              ) : null}
              <p className="text-sm text-slate-700">
                {filas.length} filas leídas. Asocia cada campo con una columna del archivo:
              </p>
              <div className="grid gap-3 sm:grid-cols-2">
                {campos.map((c) => (
                  <label key={c.nombre} className="text-xs text-slate-600">
                    {c.requerido && c.porDefecto === undefined ? <span className="text-rose-600">* </span> : null}
                    {c.etiqueta}
                    <select
                      value={mapa[c.nombre] ?? ""}
                      onChange={(e) => setMapa({ ...mapa, [c.nombre]: e.target.value })}
                      className={`${claseInput} mt-1`}
                    >
                      <option value="">(no importar)</option>
                      {cabeceras.map((h) => (
                        <option key={h} value={h}>
                          {h}
                        </option>
                      ))}
                    </select>
                  </label>
                ))}
              </div>
              {faltan.length ? (
                <p className="text-xs text-rose-700">Faltan campos obligatorios: {faltan.map((c) => c.etiqueta).join(", ")}.</p>
              ) : null}
            </>
          ) : null}
        </div>
      )}
    </Modal>
  );
}
