"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { Copiable } from "@/crm/catalogo/ui/conectar-formulario";
import { confirmar } from "@/ui/confirmar";
import { avisar } from "@/ui/avisos";
import { claseInput, Etiqueta, Insignia } from "@/ui/basicos";
import { Boton } from "@/ui/boton";
import { encenderMeta, guardarMeta, probarMeta, quitarMeta } from "../acciones";

export interface ConexionDelPanel {
  pixelId: string;
  activo: boolean;
  codigoPrueba: string | null;
  tokenFinal: string;
  ultimoEnvioEn: string | null;
  ultimoError: string | null;
}
export interface EnvioDelPanel {
  id: string;
  evento: string;
  estado: "ok" | "error" | "prueba";
  detalle: string | null;
  creadoEn: string;
}

const EVENTOS = [
  ["Lead", "Llegó un lead por un formulario"],
  ["LeadCalificado", "El lead pasó a «Calificado»"],
  ["LeadCaliente", "La llamada de Manuela lo marcó «Caliente»"],
  ["Schedule", "Se agendó una visita o cita"],
  ["Purchase", "Se cerró la venta (con su valor)"],
] as const;

const RAIZ = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
const COLOR = { ok: "#16a34a", prueba: "#2563eb", error: "#dc2626" } as const;
const fecha = (iso: string) => new Date(iso).toLocaleString("es-CO", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

/**
 * La tarjeta «Meta» de Configuración: la empresa pega el ID de su píxel y el token de la API de Conversiones, prueba que
 * funcione y pega UN script en su sitio. De ahí en adelante el CRM le cuenta a Meta qué pasa con cada lead.
 */
export function ConexionMeta({ conexion, envios, slug }: { conexion: ConexionDelPanel | null; envios: EnvioDelPanel[]; slug: string | null }) {
  const router = useRouter();
  const [origen, setOrigen] = useState("");
  useEffect(() => setOrigen(window.location.origin), []);
  const script = slug && conexion && origen ? `<script src="${origen}${RAIZ}/api/captar/${slug}/script.js" defer></script>` : null;
  const [pendiente, iniciar] = useTransition();
  const [editando, setEditando] = useState(!conexion);
  const correr = (accion: () => Promise<{ ok: boolean; mensaje?: string }>, despues?: () => void) =>
    iniciar(async () => {
      const r = await accion();
      avisar(r.mensaje ?? "", r.ok ? "exito" : "error");
      if (r.ok) despues?.();
      router.refresh();
    });

  return (
    <div className="space-y-4">
      <p className="text-sm text-slate-600">
        Conecta el píxel de tu empresa y el CRM le contará a Meta qué pasó con cada lead (llegó, se calificó, agendó, compró). Así tus anuncios aprenden a buscar más personas como tus mejores clientes.
      </p>

      {conexion && !editando ? (
        <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3">
          <div className="flex flex-wrap items-center gap-2">
            <Insignia color={conexion.activo ? "bg-emerald-100 text-emerald-800" : undefined}>{conexion.activo ? "Encendida" : "Apagada"}</Insignia>
            <span className="text-sm text-slate-700">
              Píxel <strong>{conexion.pixelId}</strong> · token {conexion.tokenFinal}
            </span>
            {conexion.codigoPrueba ? <span className="text-xs text-slate-500">· código de prueba {conexion.codigoPrueba}</span> : null}
          </div>
          {conexion.ultimoError ? <p className="text-sm text-red-700">Último problema: {conexion.ultimoError}</p> : conexion.ultimoEnvioEn ? <p className="text-xs text-slate-500">Último envío bien recibido: {fecha(conexion.ultimoEnvioEn)}</p> : null}
          <div className="flex flex-wrap gap-2">
            <Boton variante="primario" tamano="sm" icono="Play" cargando={pendiente} onClick={() => correr(probarMeta)}>
              Probar conexión
            </Boton>
            <Boton tamano="sm" onClick={() => setEditando(true)}>
              Cambiar datos
            </Boton>
            <Boton tamano="sm" onClick={() => correr(() => encenderMeta(!conexion.activo))}>
              {conexion.activo ? "Apagar" : "Encender"}
            </Boton>
            <Boton
              tamano="sm"
              variante="peligro"
              onClick={async () => {
                if (await confirmar({ titulo: "¿Quitar la conexión con Meta?", texto: "Se borra el token guardado y se deja de enviar todo.", boton: "Quitar", peligro: true })) correr(quitarMeta, () => setEditando(true));
              }}
            >
              Quitar
            </Boton>
          </div>
        </div>
      ) : (
        <form
          className="space-y-3 rounded-lg border border-slate-200 p-4"
          onSubmit={(e) => {
            e.preventDefault();
            const datos = new FormData(e.currentTarget);
            correr(() => guardarMeta(datos), () => setEditando(false));
          }}
        >
          <p className="text-sm font-medium text-slate-800">Cómo conectarlo, paso a paso (unos 5 minutos)</p>
          <ol className="list-decimal space-y-1.5 pl-5 text-sm text-slate-600">
            <li>
              Entra al{" "}
              <a href="https://business.facebook.com/events_manager2" target="_blank" rel="noopener noreferrer" className="font-medium text-marca-700 underline underline-offset-2">
                Administrador de eventos de Meta
              </a>{" "}
              y arriba a la derecha elige el portafolio de <strong>tu empresa</strong>, no tu cuenta personal.
            </li>
            <li>
              <strong>Conectar datos</strong> (Connect data) → <strong>Web</strong>, ponle un nombre y créalo. Si pregunta por categorías de datos sensibles, marca solo las que describan tu negocio.
            </li>
            <li>
              Elige <strong>Píxel de Meta</strong> y desmarca <strong>Eventos automáticos</strong> (y la coincidencia avanzada automática, si aparece). No tienes que instalar el código de Meta: cuando te pregunte cómo, cierra la ventana.
            </li>
            <li>
              En tu píxel, pestaña <strong>Configuración</strong> (Settings): copia el <strong>ID</strong> y pégalo abajo.
            </li>
            <li>
              Ahí mismo, <strong>API de Conversiones → Generar token de acceso</strong>. Solo se muestra una vez: pégalo abajo de una vez.
            </li>
            <li>
              Opcional: en <strong>Probar eventos</strong> (Test events) copia el código que empieza por <strong>TEST</strong>, para comprobar que llega sin ensuciar tus datos.
            </li>
            <li>
              Guarda, pulsa <strong>Probar conexión</strong> y, al crear tus anuncios, usa el botón <strong>Enlace para tu anuncio</strong> de Formularios.
            </li>
          </ol>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Etiqueta htmlFor="pixelId" requerido>
                ID del píxel
              </Etiqueta>
              <input id="pixelId" name="pixelId" inputMode="numeric" autoComplete="off" defaultValue={conexion?.pixelId ?? ""} placeholder="1234567890123456" className={claseInput} />
            </div>
            <div>
              <Etiqueta htmlFor="codigoPrueba">Código de prueba</Etiqueta>
              <input id="codigoPrueba" name="codigoPrueba" autoComplete="off" defaultValue={conexion?.codigoPrueba ?? ""} placeholder="TEST12345" className={claseInput} />
            </div>
            <div className="sm:col-span-2">
              <Etiqueta htmlFor="token" requerido={!conexion}>
                Token de acceso de la API de Conversiones
              </Etiqueta>
              <input id="token" name="token" type="password" autoComplete="off" placeholder={conexion ? `Déjalo vacío para conservar el actual (${conexion.tokenFinal})` : "EAAB…"} className={claseInput} />
              <p className="mt-1 text-xs text-slate-500">Se guarda cifrado y no se vuelve a mostrar completo.</p>
            </div>
          </div>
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
      )}

      <div>
        <p className="mb-1.5 text-sm font-medium text-slate-700">Lo que el CRM le cuenta a Meta</p>
        <ul className="grid gap-1 text-sm text-slate-600 sm:grid-cols-2">
          {EVENTOS.map(([nombre, texto]) => (
            <li key={nombre}>
              <code className="rounded bg-slate-100 px-1 py-0.5 text-xs">{nombre}</code> {texto}
            </li>
          ))}
        </ul>
      </div>

      <div>
        <p className="mb-1.5 text-sm font-medium text-slate-700">En tu sitio web: un solo script</p>
        {script ? (
          <>
            <Copiable texto={script} etiqueta="El script" />
            <p className="mt-1.5 text-xs text-slate-500">
              Pégalo una vez antes de &lt;/body&gt;. Pregunta a quien visita si acepta las cookies; si acepta, carga el píxel (si aún no lo tienes). Guarda de qué anuncio viene cada visita y manda el lead con su anuncio. Si tu sitio ya tiene el píxel de Meta instalado, no se duplica. Los cambios de esta tarjeta tardan hasta 5 minutos en llegar al sitio.
            </p>
          </>
        ) : (
          <p className="text-sm text-slate-500">{slug ? "Guarda el píxel para ver el script." : "Primero activa «Conecta el formulario que ya tienes en tu sitio» en Formularios: ahí se crea la dirección de tu empresa."}</p>
        )}
      </div>

      {envios.length ? (
        <div>
          <p className="mb-1.5 text-sm font-medium text-slate-700">Últimos envíos</p>
          <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 text-sm">
            {envios.map((e) => (
              <li key={e.id} className="flex flex-wrap items-center gap-x-3 gap-y-0.5 px-3 py-1.5">
                <span className="size-2 rounded-full" style={{ background: COLOR[e.estado] }} aria-hidden />
                <code className="text-xs">{e.evento}</code>
                <span className="text-xs text-slate-500">{e.estado === "ok" ? "recibido" : e.estado === "prueba" ? "prueba recibida" : "falló"}</span>
                {e.estado === "error" && e.detalle ? <span className="text-xs text-red-700">{e.detalle}</span> : null}
                <span className="ml-auto text-xs text-slate-400">{fecha(e.creadoEn)}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
