"use client";

import clsx from "clsx";
import { useState, useTransition } from "react";
import { Copiable } from "@/crm/catalogo/ui/conectar-formulario";
import { avisar } from "@/ui/avisos";
import { Insignia, Tarjeta } from "@/ui/basicos";
import { Boton, clasesBoton } from "@/ui/boton";
import { confirmar } from "@/ui/confirmar";
import { Icono } from "@/ui/icono";
import { FichaMarca, IconoMarca } from "@/ui/marca-app";
import { quitarAcceso } from "../../mcp/acciones";
import type { AccesoVisible } from "../../mcp/datos";
import { enlaceClaude } from "../../mcp/enlace";
import { cuando } from "./cuando";

const PREGUNTAS = ["¿A quién tengo que llamar primero hoy?", "Prepárame la visita de mañana con lo que sabemos del cliente", "¿Qué canal nos trajo más citas este mes?", "Crea una tarea para llamar a Laura el viernes a las 10"];
const OTROS = [
  { id: "code", nombre: "Claude Code", texto: "Pega esto en la terminal y luego escribe /mcp para iniciar sesión.", codigo: (u: string) => `claude mcp add --transport http machea ${u}` },
  { id: "otro", nombre: "Copiar la dirección", texto: "Si prefieres hacerlo a mano: en Claude entra a Conectores → Agregar conector personalizado y pega esta dirección.", codigo: (u: string) => u },
];

/** Claude con un botón: abre su ventana ya llena, la persona inicia sesión en Machea y listo. Sin claves que copiar. */
export function ConClaude({ url, listo, accesos }: { url: string; listo: boolean; accesos: AccesoVisible[] }) {
  const [otro, setOtro] = useState<string | null>(null);
  const [pendiente, iniciar] = useTransition();
  const abierto = OTROS.find((o) => o.id === otro);
  const quitar = (a: AccesoVisible) => async () => {
    if (!(await confirmar({ titulo: `¿Quitar ${a.cliente}?`, texto: "Deja de ver el CRM de una vez. Lo que ya hizo se queda.", boton: "Quitar", peligro: true }))) return;
    iniciar(async () => {
      const r = await quitarAcceso(a.id);
      avisar(r.mensaje ?? "", r.ok ? "exito" : "error");
    });
  };
  return (
    <Tarjeta titulo="Claude" icono={<IconoMarca marca="claude" className="size-5" />} acciones={accesos.some((a) => !a.de) ? <Insignia color="bg-emerald-100 text-emerald-800">Conectado</Insignia> : null}>
      <div className="grid gap-5 md:grid-cols-[1fr_1fr]">
        <div>
          <p className="text-sm text-slate-700">Pregúntale a Claude por tus leads, tu agenda y tus resultados, y pídele que cree tareas y citas por ti.</p>
          {listo ? (
            <>
              <a href={enlaceClaude(url)} target="_blank" rel="noreferrer" className={clasesBoton(accesos.some((a) => !a.de) ? "secundario" : "primario", "md", "mt-4")}>
                <FichaMarca marca="claude" tamano="xs" />
                {accesos.some((a) => !a.de) ? "Conectar otro Claude" : "Conectar con Claude"}
              </a>
              <p className="mt-2 text-xs text-slate-500">Se abre Claude con todo lleno. Pulsa «Agregar», luego «Conectar», y dale permiso con tu cuenta de Machea.</p>
              <div className="mt-4 flex flex-wrap gap-1.5">
                {OTROS.map((o) => (
                  <button
                    key={o.id}
                    type="button"
                    aria-expanded={otro === o.id}
                    onClick={() => setOtro(otro === o.id ? null : o.id)}
                    className={clsx("rounded-full border px-3 py-1 text-xs font-medium transition-colors", otro === o.id ? "border-marca-600 bg-marca-50 text-marca-800" : "border-slate-200 text-slate-600 hover:border-slate-300 hover:bg-slate-50")}
                  >
                    {o.nombre}
                  </button>
                ))}
              </div>
              {abierto ? (
                <div className="animate-subir mt-3 space-y-2">
                  <p className="text-xs text-slate-600">{abierto.texto}</p>
                  <Copiable texto={abierto.codigo(url)} etiqueta={abierto.id === "code" ? "Comando" : "Dirección"} />
                </div>
              ) : null}
            </>
          ) : (
            <p className="mt-3 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">Machea todavía no ha encendido esta conexión en el servidor.</p>
          )}
        </div>
        <div className="rounded-lg bg-slate-50 p-4">
          <p className="text-xs font-medium text-slate-500">Pídele, por ejemplo</p>
          <ul className="mt-2 space-y-2">
            {PREGUNTAS.map((p) => (
              <li key={p} className="flex items-start gap-2 text-sm text-slate-700">
                <Icono nombre="MessageCircle" className="mt-0.5 size-3.5 shrink-0 text-slate-400" />
                {p}
              </li>
            ))}
          </ul>
        </div>
      </div>
      {accesos.length ? (
        <ul className="mt-5 divide-y divide-slate-100 border-t border-slate-100">
          {accesos.map((a) => (
            <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
              <div className="min-w-0 text-sm">
                <span className="font-medium text-slate-800">{a.cliente}</span>
                {a.de ? <span className="text-slate-500"> · {a.de}</span> : null}
                <span className="block text-xs text-slate-500">
                  {a.escribir ? "Lee y escribe" : "Solo lee"} · Último uso {cuando(a.ultimoUsoEn)} · {a.usos} {a.usos === 1 ? "consulta" : "consultas"} en 30 días
                </span>
              </div>
              <Boton tamano="sm" variante="fantasma" disabled={pendiente} onClick={quitar(a)}>
                Quitar
              </Boton>
            </li>
          ))}
        </ul>
      ) : null}
    </Tarjeta>
  );
}
