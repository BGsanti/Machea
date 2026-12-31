"use client";

import Link from "next/link";
import { useState } from "react";
import { avisar } from "@/ui/avisos";
import { Boton } from "@/ui/boton";
import { claseInput } from "@/ui/basicos";
import { Modal } from "@/ui/modal";
import { direccionPublica, PARAMETROS_META } from "../enlaces";

/**
 * Todo lo que un anuncio de Meta necesita para ese formulario, en un solo sitio: a dónde lleva y los parámetros que dicen de qué
 * campaña y anuncio llegó cada persona. Sin los segundos el lead entra igual, pero no se sabe qué anuncio lo trajo.
 */
export function EnlaceAnuncio({ ruta, nombre }: { ruta: string; nombre: string }) {
  const [abierto, setAbierto] = useState(false);
  const [destino, setDestino] = useState("");
  return (
    <>
      <Boton
        tamano="sm"
        icono="Megaphone"
        onClick={() => {
          setDestino(direccionPublica(ruta, window.location.origin));
          setAbierto(true);
        }}
      >
        Enlace para tu anuncio
      </Boton>
      <Modal abierto={abierto} alCerrar={() => setAbierto(false)} titulo={`Anunciar en Meta: ${nombre}`}>
        <div className="space-y-4 text-left">
          <p className="text-sm text-slate-600">Al crear el anuncio en el Administrador de anuncios, copia estos dos textos, cada uno en su casilla.</p>
          <Dato paso="1" titulo="Destino: URL del sitio web" ayuda="En el anuncio, en la parte «Destino»." valor={destino} />
          <Dato paso="2" titulo="Parámetros de URL" ayuda="En el mismo anuncio, en «Seguimiento». Pégalo tal cual: Meta pone solo la campaña, el conjunto y el anuncio." valor={PARAMETROS_META} />
          <p className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-600">
            Con esto ves en <Link href="/canales" className="font-medium text-marca-700 underline underline-offset-2">Canales</Link> de qué anuncio llegó cada persona. Para que además Meta se entere de quién avanza, conecta tu píxel en{" "}
            <Link href="/configuracion#meta" className="font-medium text-marca-700 underline underline-offset-2">Configuración → Meta</Link> (lo hace quien administra la cuenta).
          </p>
        </div>
      </Modal>
    </>
  );
}

function Dato({ paso, titulo, ayuda, valor }: { paso: string; titulo: string; ayuda: string; valor: string }) {
  return (
    <div>
      <p className="text-sm font-semibold text-slate-800">
        {paso}. {titulo}
      </p>
      <p className="mb-1.5 text-xs text-slate-500">{ayuda}</p>
      <div className="flex items-center gap-2">
        <input readOnly value={valor} aria-label={titulo} onFocus={(e) => e.target.select()} className={`${claseInput} min-w-0 flex-1 font-mono text-xs`} />
        <Boton
          tamano="sm"
          icono="Copy"
          onClick={async () => {
            await navigator.clipboard.writeText(valor).catch(() => undefined);
            avisar(`${titulo}: copiado.`);
          }}
        >
          Copiar
        </Boton>
      </div>
    </div>
  );
}
