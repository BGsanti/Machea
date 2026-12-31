"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { formatoMoneda } from "@/crm/formato";
import type { EstadoAccion } from "@/crm/servidor/acciones";
import { avisar } from "@/ui/avisos";
import { claseInput, Etiqueta } from "@/ui/basicos";
import { Boton } from "@/ui/boton";
import { confirmar } from "@/ui/confirmar";
import { borrarPautaImportada, guardarComision, importarPauta } from "../acciones";
import type { PautaImportada } from "../panel";

/** Traer la inversión de Ads Manager en un archivo y decir cuánto gana la empresa por venta. */
export function ImportarPauta({ importada, comision, moneda }: { importada: PautaImportada | null; comision: number | null; moneda: string }) {
  const router = useRouter();
  const [pendiente, iniciar] = useTransition();
  const [vuelta, setVuelta] = useState(0);
  const correr = (accion: () => Promise<EstadoAccion>) =>
    iniciar(async () => {
      const r = await accion();
      avisar(r.mensaje ?? (r.ok ? "Listo." : "No se pudo."), r.ok ? "exito" : "error");
      if (!r.ok) return;
      setVuelta((v) => v + 1);
      router.refresh();
    });
  const borrar = async () => {
    if (await confirmar({ titulo: "¿Borrar lo importado de Ads Manager?", texto: "Lo que anotaste a mano se queda. Puedes volver a subir el archivo cuando quieras.", boton: "Borrar", peligro: true })) correr(borrarPautaImportada);
  };

  return (
    <div className="space-y-3 rounded-lg bg-slate-50 p-3">
      <div>
        <p className="text-sm font-medium text-slate-800">Sube el archivo de Ads Manager</p>
        <ol className="mt-1 list-decimal pl-5 text-sm text-slate-600">
          <li>En Ads Manager, entra a la pestaña «Anuncios» y elige el periodo.</li>
          <li>En «Columnas», agrega el nombre y el identificador de la campaña, del conjunto y del anuncio.</li>
          <li>En «Desglose», elige «Por tiempo: Día». Así puedes volver a subirlo sin que se sume dos veces. El alcance solo se ve sin este desglose.</li>
          <li>Descarga como CSV (no como Excel) y súbelo aquí.</li>
        </ol>
      </div>
      <form key={`archivo-${vuelta}`} action={(d) => correr(() => importarPauta(d))} className="flex flex-wrap items-center gap-2">
        <input name="archivo" type="file" accept=".csv,text/csv" required aria-label="Archivo CSV de Ads Manager" className="min-w-0 flex-1 text-sm text-slate-600 file:mr-3 file:rounded-md file:border file:border-slate-300 file:bg-transparent file:px-3 file:py-1.5 file:text-sm file:font-medium file:text-slate-700" />
        <Boton type="submit" variante="primario" cargando={pendiente}>
          Subir archivo
        </Boton>
      </form>
      {importada ? (
        <p className="flex flex-wrap items-center justify-between gap-2 text-sm text-slate-700">
          <span>
            Importado: {formatoMoneda(importada.valor, moneda)} del {importada.desde} al {importada.hasta}
          </span>
          <Boton tamano="sm" icono="Trash2" disabled={pendiente} onClick={borrar}>
            Borrar lo importado
          </Boton>
        </p>
      ) : null}
      <form key={`comision-${comision}`} action={(d) => correr(() => guardarComision(d))} className="flex flex-wrap items-end gap-2 border-t border-slate-200 pt-3">
        <div>
          <Etiqueta htmlFor="comision">Qué parte de cada venta ganas (%)</Etiqueta>
          <input id="comision" name="comision" inputMode="decimal" defaultValue={comision ?? ""} placeholder="Ej. 3" className={`${claseInput} w-28`} />
        </div>
        <Boton type="submit" cargando={pendiente}>
          Guardar
        </Boton>
        <p className="w-full text-xs text-slate-500">Sirve para calcular el retorno. Una constructora pone 100; una inmobiliaria, su comisión.</p>
      </form>
    </div>
  );
}
