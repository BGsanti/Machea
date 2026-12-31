"use client";

import { useState } from "react";
import { confirmar } from "@/ui/confirmar";
import { claseInput, Etiqueta, Insignia } from "@/ui/basicos";
import { Boton, clasesBoton } from "@/ui/boton";
import type { CuentaPublicitaria } from "@/crm/facebook/graph";
import { cancelarEleccion, elegirPixel, encenderMeta, guardarMeta, incluirRegistrados, probarMeta, quitarMeta } from "../acciones";
import { useAccion } from "./usar-accion";

export interface ConexionDelPanel {
  pixelId: string;
  activo: boolean;
  codigoPrueba: string | null;
  tokenFinal: string;
  ultimoEnvio: string | null;
  ultimoError: string | null;
  incluirRegistrados: boolean;
  aviso: string | null;
}

function CasillaAviso({ texto }: { texto: string }) {
  return (
    <label className="flex items-start gap-2 text-sm text-slate-700">
      <input type="checkbox" name="confirma" required className="mt-0.5 size-4 shrink-0" />
      <span>{texto}</span>
    </label>
  );
}

/** Lo que Facebook devolvió: la persona elige uno de sus píxeles o crea uno nuevo, sin copiar nada. */
function ElegirPixel({ cuentas, error, textoAviso, empresa }: { cuentas: CuentaPublicitaria[]; error: string | null; textoAviso: string; empresa: string }) {
  const { pendiente, correr } = useAccion();
  if (error || !cuentas.length)
    return (
      <div className="space-y-3">
        <p className="text-sm text-slate-700">{error ?? "Facebook no compartió ninguna cuenta publicitaria. Vuelve a entrar y marca la de tu empresa."}</p>
        <Boton cargando={pendiente} onClick={() => correr(cancelarEleccion)}>
          Volver
        </Boton>
      </div>
    );
  return (
    <form action={(d) => correr(() => elegirPixel(d))} className="space-y-4">
      <input type="hidden" name="nombre" value={`Píxel de ${empresa}`} />
      {cuentas.map((c, i) => (
        <fieldset key={c.id} className="space-y-1.5">
          <legend className="mb-1 text-sm font-medium text-slate-800">{c.nombre}</legend>
          {[...c.pixeles.map((p) => ({ valor: `${c.id}|${p.id}`, texto: p.nombre, nota: p.id })), { valor: `${c.id}|`, texto: "Crear un píxel nuevo", nota: "en esta cuenta" }].map((o, j) => (
            <label key={o.valor} className="flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-700 hover:bg-slate-50">
              <input type="radio" name="pixel" value={o.valor} required defaultChecked={i === 0 && j === 0} />
              {o.texto} <span className="text-xs text-slate-500">{o.nota}</span>
            </label>
          ))}
        </fieldset>
      ))}
      <CasillaAviso texto={textoAviso} />
      <div className="flex gap-2">
        <Boton type="submit" variante="primario" cargando={pendiente}>
          Conectar
        </Boton>
        <Boton disabled={pendiente} onClick={() => correr(cancelarEleccion)}>
          Cancelar
        </Boton>
      </div>
    </form>
  );
}

export function ConexionMeta({
  conexion,
  textoAviso,
  empresa,
  urlFacebook,
  eleccion,
}: {
  conexion: ConexionDelPanel | null;
  textoAviso: string;
  empresa: string;
  /** Null mientras Machea no tenga la app de Meta aprobada. */
  urlFacebook: string | null;
  eleccion: { cuentas: CuentaPublicitaria[]; error: string | null } | null;
}) {
  const { pendiente, correr } = useAccion();
  const [editando, setEditando] = useState(!conexion);
  if (eleccion) return <ElegirPixel {...eleccion} textoAviso={textoAviso} empresa={empresa} />;

  if (conexion && !editando)
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2 text-sm text-slate-700">
          <Insignia color={conexion.activo ? "bg-emerald-100 text-emerald-800" : undefined}>{conexion.activo ? "Encendida" : "Apagada"}</Insignia>
          <span>
            Píxel <strong className="font-semibold">{conexion.pixelId}</strong>
          </span>
          <span className="text-xs text-slate-500">token {conexion.tokenFinal}</span>
          {conexion.codigoPrueba ? <span className="text-xs text-slate-500">código de prueba {conexion.codigoPrueba}</span> : null}
        </div>
        {conexion.ultimoError ? <p className="text-sm text-rose-700">Último problema: {conexion.ultimoError}</p> : conexion.ultimoEnvio ? <p className="text-xs text-slate-500">Último envío recibido por Meta: {conexion.ultimoEnvio}</p> : null}
        <div className="flex flex-wrap gap-2">
          <Boton variante="primario" tamano="sm" icono="Play" cargando={pendiente} onClick={() => correr(() => probarMeta())}>
            Probar
          </Boton>
          <Boton tamano="sm" disabled={pendiente} onClick={() => setEditando(true)}>
            Cambiar datos
          </Boton>
          <Boton tamano="sm" disabled={pendiente} onClick={() => correr(() => encenderMeta(!conexion.activo))}>
            {conexion.activo ? "Apagar" : "Encender"}
          </Boton>
          <Boton
            tamano="sm"
            variante="fantasma"
            disabled={pendiente}
            onClick={async () => {
              if (await confirmar({ titulo: "¿Quitar la conexión con Meta?", texto: "Se borra el token guardado y se deja de enviar todo. Tus eventos quedan como están.", boton: "Quitar", peligro: true })) correr(quitarMeta, () => setEditando(true));
            }}
          >
            Quitar
          </Boton>
        </div>
        <label className="flex items-start gap-2 border-t border-slate-100 pt-3 text-sm text-slate-700">
          <input type="checkbox" className="mt-0.5 size-4 shrink-0" checked={conexion.incluirRegistrados} disabled={pendiente} onChange={(e) => correr(() => incluirRegistrados(e.target.checked))} />
          <span>
            Incluir los leads que registra mi equipo (sala de ventas, WhatsApp, llamadas)
            <span className="block text-xs text-slate-500">Actívalo solo si esas personas también autorizaron. Los de portales y los traídos de otro CRM nunca se envían.</span>
          </span>
        </label>
        {conexion.aviso ? <p className="text-xs text-slate-500">{conexion.aviso}</p> : null}
      </div>
    );

  return (
    <div className="space-y-4">
      {urlFacebook ? (
        <div className="space-y-2 border-b border-slate-100 pb-4">
          <a href={urlFacebook} className={clasesBoton("primario")}>
            Entrar con Facebook
          </a>
          <p className="text-xs text-slate-500">Eliges tu píxel o creas uno nuevo desde aquí. O pega los datos tú:</p>
        </div>
      ) : null}
      <form action={(d) => correr(() => guardarMeta(d), () => setEditando(false))} className="space-y-4">
        <ol className="list-decimal space-y-1 pl-5 text-sm text-slate-600">
          <li>
            Abre el{" "}
            <a href="https://business.facebook.com/events_manager2" target="_blank" rel="noreferrer" className="font-medium text-slate-800 underline underline-offset-2">
              Administrador de eventos
            </a>{" "}
            de Meta y copia el ID de tu píxel. Si no tienes, créalo en «Conectar orígenes de datos», «Web», dentro del portafolio de tu empresa.
          </li>
          <li>Desmarca los eventos automáticos y no instales el código de Meta: de eso se encarga Machea.</li>
          <li>En ese píxel: Configuración, API de conversiones, «Generar token de acceso». Se muestra una sola vez.</li>
          <li>En «Probar eventos» copia el código que empieza por TEST. Sirve para probar sin ensuciar tus datos.</li>
        </ol>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <Etiqueta htmlFor="pixelId" requerido>
              ID del píxel
            </Etiqueta>
            <input id="pixelId" name="pixelId" required inputMode="numeric" autoComplete="off" defaultValue={conexion?.pixelId ?? ""} placeholder="1234567890123456" className={claseInput} />
          </div>
          <div>
            <Etiqueta htmlFor="codigoPrueba">Código de prueba</Etiqueta>
            <input id="codigoPrueba" name="codigoPrueba" autoComplete="off" defaultValue={conexion?.codigoPrueba ?? ""} placeholder="TEST12345" className={claseInput} />
          </div>
          <div className="sm:col-span-2">
            <Etiqueta htmlFor="token" requerido={!conexion}>
              Token de acceso
            </Etiqueta>
            <input id="token" name="token" type="password" required={!conexion} autoComplete="off" placeholder={conexion ? `Déjalo vacío para conservar el actual (${conexion.tokenFinal})` : "EAAB…"} className={claseInput} />
            <p className="mt-1 text-xs text-slate-500">Se guarda cifrado y no se vuelve a mostrar completo.</p>
          </div>
        </div>
        {conexion?.aviso ? null : <CasillaAviso texto={textoAviso} />}
        <div className="flex gap-2">
          <Boton type="submit" variante="primario" cargando={pendiente}>
            Guardar
          </Boton>
          {conexion ? (
            <Boton onClick={() => setEditando(false)} disabled={pendiente}>
              Cancelar
            </Boton>
          ) : null}
        </div>
      </form>
    </div>
  );
}
