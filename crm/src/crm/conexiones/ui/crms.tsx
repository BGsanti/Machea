"use client";

import clsx from "clsx";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { avisar } from "@/ui/avisos";
import { claseInput, Etiqueta, Insignia, Tarjeta } from "@/ui/basicos";
import { Boton, EnlaceBoton } from "@/ui/boton";
import { confirmar } from "@/ui/confirmar";
import { Icono } from "@/ui/icono";
import { esMarca, FichaMarca } from "@/ui/marca-app";
import { Modal } from "@/ui/modal";
import { cambiarConexion, conectarCrm, traerContactos } from "../acciones";
import type { ConexionVisible, Muestra } from "../datos";
import { PROVEEDORES, proveedorDe, TEXTO_AUTORIZACION, type Proveedor } from "../proveedores";
import type { Avance } from "../sincronizar";
import { cuando } from "./cuando";

const N = new Intl.NumberFormat("es-CO");

function Ficha({ id, tamano }: { id: string; tamano?: "sm" | "md" }) {
  return esMarca(id) ? <FichaMarca marca={id} tamano={tamano} /> : null;
}

/** Una tarjeta por CRM: el icono, para qué sirve y qué hacer. Toda la tarjeta es el botón. */
function TarjetaCrm({ p, alAbrir }: { p: Proveedor; alAbrir: () => void }) {
  return (
    <button
      type="button"
      onClick={alAbrir}
      className="group flex h-full w-full items-center gap-3 rounded-xl border border-slate-200 bg-white p-3 text-left transition-[border-color,box-shadow,transform] duration-150 hover:border-slate-300 hover:shadow-md active:translate-y-px focus-visible:outline-2 focus-visible:outline-marca-600"
    >
      <Ficha id={p.id} />
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold text-slate-800">{p.nombre}</span>
        <span className="block text-xs text-slate-500">{p.para}</span>
      </span>
      <Icono nombre={p.via === "clave" ? "ChevronRight" : "Upload"} className="size-4 shrink-0 text-slate-400 transition-[color,transform] duration-150 group-hover:translate-x-0.5 group-hover:text-marca-700" />
    </button>
  );
}

const resumen = (c: { nuevos: number; yaEstaban: number; actualizados: number; sinDatos: number }) =>
  [`${N.format(c.nuevos)} nuevos`, c.yaEstaban ? `${N.format(c.yaEstaban)} ya los tenías` : "", c.actualizados ? `${N.format(c.actualizados)} actualizados` : "", c.sinDatos ? `${N.format(c.sinDatos)} sin teléfono ni correo` : ""].filter(Boolean).join(" · ");

/** Repite tramos cortos hasta terminar. Si se cierra la ventana, el resto lo termina el servidor solo. */
async function traerTodo(id: string, alDia: boolean | null, ver: (a: Avance) => void, seguir: () => boolean): Promise<{ avance: Avance | null; error: string | null }> {
  let avance: Avance | null = null;
  let esperas = 0;
  let empezando = alDia === null ? undefined : { alDia };
  while (seguir()) {
    const r = await traerContactos(id, empezando).catch(() => ({ ok: false as const, mensaje: "Se cortó la conexión. Lo que falta sigue entrando solo." }));
    if (!r.ok) return { avance, error: r.mensaje };
    empezando = undefined;
    if (r.avance.ocupada) {
      if (++esperas > 20) return { avance, error: "Ya hay otra carga corriendo. Termina sola en unos minutos." };
      await new Promise((ok) => setTimeout(ok, 3_000));
      continue;
    }
    avance = r.avance;
    ver(avance);
    if (avance.error) return { avance, error: avance.error };
    if (avance.termino || avance.tope) break;
  }
  return { avance, error: null };
}

function Progreso({ avance }: { avance: Avance | null }) {
  const leidos = avance?.conteo.leidos ?? 0;
  const total = avance?.total ?? null;
  const pct = total ? Math.min(100, Math.round((leidos / total) * 100)) : null;
  return (
    <div role="status">
      <div className="h-2 overflow-hidden rounded-full bg-slate-100">
        <div className={clsx("h-full rounded-full bg-marca-600 transition-[width] duration-500", pct === null && "w-1/3 animate-pulse")} style={pct === null ? undefined : { width: `${Math.max(pct, 3)}%` }} />
      </div>
      <p className="mt-2 text-sm text-slate-700">
        {N.format(leidos)}
        {total ? ` de ${N.format(total)}` : ""} revisados
      </p>
      {avance ? <p className="text-xs text-slate-500">{resumen(avance.conteo)}</p> : null}
    </div>
  );
}

function VentanaConectar({ p, alCerrar }: { p: Proveedor; alCerrar: () => void }) {
  const router = useRouter();
  const [claves, setClaves] = useState<Record<string, string>>(() => Object.fromEntries(p.campos.map((c) => [c.id, c.opciones?.[0]?.valor ?? ""])));
  const [autoriza, setAutoriza] = useState(false);
  const [alDia, setAlDia] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [vista, setVista] = useState<{ id: string; muestra: Muestra[]; total: number | null } | null>(null);
  const [avance, setAvance] = useState<Avance | null>(null);
  const [fase, setFase] = useState<"clave" | "muestra" | "trayendo" | "fin">("clave");
  const [pendiente, iniciar] = useTransition();
  const abierta = useRef(true);
  const cerrar = () => {
    abierta.current = false;
    alCerrar();
    if (fase !== "clave") router.refresh();
  };
  const probar = () =>
    iniciar(async () => {
      setError(null);
      const r = await conectarCrm(p.id, claves, autoriza).catch(() => ({ ok: false as const, error: "Se cortó la conexión. Intenta de nuevo." }));
      if (!r.ok) return setError(r.error);
      setClaves({});
      setVista({ id: r.conexionId, muestra: r.muestra, total: r.total });
      setFase("muestra");
    });
  const traer = async () => {
    setFase("trayendo");
    setError(null);
    const r = await traerTodo(vista!.id, alDia, setAvance, () => abierta.current);
    if (!abierta.current) return;
    setError(r.error);
    setFase("fin");
    router.refresh();
  };
  const completo = p.campos.every((c) => claves[c.id]?.trim()) && autoriza;
  return (
    <Modal
      abierto
      alCerrar={cerrar}
      titulo={`Conectar ${p.nombre}`}
      icono={<Ficha id={p.id} tamano="sm" />}
      pie={
        fase === "clave" ? (
          <>
            <Boton onClick={cerrar}>Cancelar</Boton>
            <Boton variante="primario" cargando={pendiente} disabled={!completo} onClick={probar}>
              Probar y ver mis contactos
            </Boton>
          </>
        ) : fase === "muestra" ? (
          <>
            <Boton onClick={cerrar}>Ahora no</Boton>
            <Boton variante="primario" onClick={() => void traer()}>
              {vista?.total ? `Traer ${N.format(vista.total)} contactos` : "Traer mis contactos"}
            </Boton>
          </>
        ) : fase === "trayendo" ? (
          <Boton onClick={cerrar}>Seguir en segundo plano</Boton>
        ) : (
          <>
            <Boton onClick={cerrar}>Cerrar</Boton>
            {avance?.conteo.nuevos ? (
              <EnlaceBoton href="/conexiones/reactivar?de=migrados" variante="primario">
                Reactivar los fríos
              </EnlaceBoton>
            ) : null}
          </>
        )
      }
    >
      {error ? (
        <p role="alert" className="mb-3 rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
          {error}
        </p>
      ) : null}
      {fase === "clave" ? (
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (completo && !pendiente) probar();
          }}
        >
          <ol className="space-y-2">
            {p.pasos.map((t, i) => (
              <li key={t} className="flex items-start gap-2.5 text-sm text-slate-700">
                <span className="mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-marca-50 text-[11px] font-semibold text-marca-800">{i + 1}</span>
                {t}
              </li>
            ))}
          </ol>
          {p.ojo ? <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">{p.ojo}</p> : null}
          {p.campos.map((c) => (
            <div key={c.id}>
              <Etiqueta htmlFor={`con-${c.id}`}>{c.etiqueta}</Etiqueta>
              {c.opciones ? (
                <select id={`con-${c.id}`} className={claseInput} value={claves[c.id] ?? ""} onChange={(e) => setClaves({ ...claves, [c.id]: e.target.value })}>
                  {c.opciones.map((o) => (
                    <option key={o.valor} value={o.valor}>
                      {o.etiqueta}
                    </option>
                  ))}
                </select>
              ) : (
                <input id={`con-${c.id}`} type={c.secreto ? "password" : "text"} autoComplete="off" spellCheck={false} placeholder={c.ejemplo} className={claseInput} value={claves[c.id] ?? ""} onChange={(e) => setClaves({ ...claves, [c.id]: e.target.value })} />
              )}
            </div>
          ))}
          <label className="flex cursor-pointer items-start gap-2 text-sm text-slate-700">
            <input type="checkbox" className="mt-0.5 size-4 shrink-0" checked={autoriza} onChange={(e) => setAutoriza(e.target.checked)} />
            {TEXTO_AUTORIZACION}
          </label>
          <p className="flex items-start gap-2 text-xs text-slate-500">
            <Icono nombre="ShieldCheck" className="mt-0.5 size-3.5 shrink-0" />
            <span>
              Guardamos la clave cifrada y solo leemos: nunca cambiamos ni borramos nada en {p.nombre}.{" "}
              {p.ayuda ? (
                <a href={p.ayuda} target="_blank" rel="noreferrer" className="text-marca-700 underline">
                  Ayuda de {p.nombre}
                </a>
              ) : null}
            </span>
          </p>
          <button type="submit" className="sr-only" tabIndex={-1} aria-hidden>
            Probar
          </button>
        </form>
      ) : fase === "muestra" && vista ? (
        <div className="space-y-4">
          <p className="text-sm text-slate-700">
            Funciona. {vista.total ? `Hay ${N.format(vista.total)} contactos` : "Encontramos tus contactos"}; así se ven los primeros:
          </p>
          {vista.muestra.length ? (
            <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
              {vista.muestra.map((m, i) => (
                <li key={i} className="flex flex-wrap items-baseline justify-between gap-x-3 px-3 py-2 text-sm">
                  <span className="font-medium text-slate-800">{m.nombre}</span>
                  <span className="text-xs text-slate-500">{[m.telefono, m.email, m.origen].filter(Boolean).join(" · ") || "Sin datos"}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">Los primeros no tienen teléfono ni correo. Puedes seguir: revisamos todos.</p>
          )}
          <label className="flex cursor-pointer items-start gap-2 text-sm text-slate-700">
            <input type="checkbox" className="mt-0.5 size-4 shrink-0" checked={alDia} onChange={(e) => setAlDia(e.target.checked)} />
            <span>
              Mantener al día
              <span className="block text-xs text-slate-500">Los contactos nuevos de {p.nombre} siguen entrando solos cada pocas horas.</span>
            </span>
          </label>
          <p className="text-xs text-slate-500">Entran como «Contactado», con su fecha original. A quien ya tengas no lo duplicamos, y nadie recibe llamadas ni mensajes por esto.</p>
        </div>
      ) : (
        <div className="space-y-3">
          <Progreso avance={avance} />
          {fase === "trayendo" ? <p className="text-xs text-slate-500">Puedes cerrar esta ventana: lo que falte sigue entrando solo.</p> : null}
          {fase === "fin" && avance?.tope ? <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">{avance.tope}</p> : null}
          {fase === "fin" && avance?.termino && !error ? <p className="text-sm font-medium text-emerald-700">Listo, ya están en tu lista de leads.</p> : null}
        </div>
      )}
    </Modal>
  );
}

const GRIS = "bg-slate-100 text-slate-700";
const ESTADOS = { activa: ["bg-emerald-100 text-emerald-800", "Al día"], pausada: [GRIS, "En pausa"], error: ["bg-rose-100 text-rose-800", "Reconectar"], quitada: [GRIS, "Quitada"] } as const;

function Conectada({ c, reconectar }: { c: ConexionVisible; reconectar: () => void }) {
  const p = proveedorDe(c.proveedor)!;
  const router = useRouter();
  const [avance, setAvance] = useState<Avance | null>(null);
  const [trayendo, setTrayendo] = useState(false);
  const [pendiente, iniciar] = useTransition();
  const traer = async () => {
    setTrayendo(true);
    const r = await traerTodo(c.id, c.estado === "pausada" ? c.alDia : null, setAvance, () => true);
    setTrayendo(false);
    const texto = r.error ?? r.avance?.tope ?? `${p.nombre} al día: ${r.avance ? resumen(r.avance.conteo) : "sin cambios"}.`;
    avisar(texto, r.error ? "error" : "exito");
    router.refresh();
  };
  const cambiar = (que: "pausar" | "reanudar" | "quitar") => async () => {
    if (que === "quitar" && !(await confirmar({ titulo: `¿Quitar ${p.nombre}?`, texto: "Borramos la clave y no entra nada nuevo. Los leads que ya trajiste se quedan.", boton: "Quitar", peligro: true }))) return;
    iniciar(async () => {
      const r = await cambiarConexion(c.id, que);
      avisar(r.mensaje ?? "", r.ok ? "exito" : "error");
    });
  };
  const [color, estado] = c.estado === "activa" && c.aMedias ? ["bg-sky-100 text-sky-800", "Trayendo"] : c.estado === "activa" && !c.alDia ? [GRIS, "Traída una vez"] : ESTADOS[c.estado];
  return (
    <li className="py-3">
      <div className="flex flex-wrap items-center gap-3">
        <Ficha id={p.id} />
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-2 text-sm font-medium text-slate-800">
            {p.nombre} <Insignia color={color}>{estado}</Insignia>
          </p>
          <p className={clsx("text-xs", c.ultimoError ? "text-rose-700" : "text-slate-500")}>
            {c.ultimoError ?? `${N.format(c.leads)} leads${c.ultimaEn ? ` · Última revisión ${cuando(c.ultimaEn)}` : " · Aún no se ha traído nada"}`}
          </p>
        </div>
        <div className="flex flex-wrap gap-1">
          {c.estado === "error" ? (
            <Boton tamano="sm" variante="primario" onClick={reconectar}>
              Pegar clave nueva
            </Boton>
          ) : (
            <Boton tamano="sm" icono="RefreshCw" cargando={trayendo} disabled={pendiente} onClick={() => void traer()}>
              Traer ahora
            </Boton>
          )}
          {c.estado === "activa" && (c.alDia || c.aMedias) ? (
            <Boton tamano="sm" variante="fantasma" disabled={pendiente} onClick={cambiar("pausar")}>
              Pausar
            </Boton>
          ) : c.estado === "pausada" && c.ultimaEn ? (
            <Boton tamano="sm" variante="fantasma" disabled={pendiente} onClick={cambiar("reanudar")}>
              Reanudar
            </Boton>
          ) : null}
          <Boton tamano="sm" variante="fantasma" disabled={pendiente} onClick={cambiar("quitar")}>
            Quitar
          </Boton>
        </div>
      </div>
      {trayendo ? (
        <div className="mt-3">
          <Progreso avance={avance} />
        </div>
      ) : null}
    </li>
  );
}

const GRUPOS = [
  ["clave", "Se conectan y quedan al día", "Pegas una clave una sola vez y los contactos nuevos siguen entrando solos."],
  ["archivo", "Se traen con un archivo", "Exportas tu lista a Excel o CSV y la subes aquí."],
] as const;

const importarDe = (id: string) => `/ventas/o/candidatos?importar=1&de=${id}`;

export function OtrosCrms({ conexiones }: { conexiones: ConexionVisible[] }) {
  const [abierto, setAbierto] = useState<Proveedor | null>(null);
  const [archivo, setArchivo] = useState<Proveedor | null>(null);
  const puestas = new Set(conexiones.map((c) => c.proveedor));
  const tarjetas = PROVEEDORES.filter((p) => !puestas.has(p.id));
  return (
    <Tarjeta
      titulo="Tu CRM anterior"
      icono={<Icono nombre="RefreshCw" className="size-4 text-marca-600" />}
      acciones={
        <EnlaceBoton href={importarDe("archivo")} tamano="sm" icono="FileSpreadsheet">
          Excel o CSV
        </EnlaceBoton>
      }
    >
      {conexiones.length ? (
        <ul className="-mt-3 mb-4 divide-y divide-slate-100 border-b border-slate-100">
          {conexiones.map((c) => (
            <Conectada key={c.id} c={c} reconectar={() => setAbierto(proveedorDe(c.proveedor)!)} />
          ))}
        </ul>
      ) : null}
      <div className="space-y-5">
        {GRUPOS.map(([via, titulo, texto]) => {
          const suyas = tarjetas.filter((p) => p.via === via);
          return suyas.length ? (
            <section key={via} aria-label={titulo}>
              <h3 className="text-sm font-semibold text-slate-700">{titulo}</h3>
              <p className="text-xs text-slate-500">{texto}</p>
              <ul className="mt-2.5 grid gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
                {suyas.map((p) => (
                  <li key={p.id}>
                    <TarjetaCrm p={p} alAbrir={() => (via === "clave" ? setAbierto(p) : setArchivo(p))} />
                  </li>
                ))}
              </ul>
            </section>
          ) : null;
        })}
      </div>
      {abierto ? <VentanaConectar key={abierto.id} p={abierto} alCerrar={() => setAbierto(null)} /> : null}
      {archivo ? (
        <Modal
          abierto
          alCerrar={() => setArchivo(null)}
          titulo={`Traer desde ${archivo.nombre}`}
          icono={<Ficha id={archivo.id} tamano="sm" />}
          pie={
            <>
              <Boton onClick={() => setArchivo(null)}>Cancelar</Boton>
              <EnlaceBoton href={importarDe(archivo.id)} variante="primario" icono="Upload">
                Subir el archivo
              </EnlaceBoton>
            </>
          }
        >
          <ol className="space-y-2">
            {archivo.pasos.map((t, i) => (
              <li key={t} className="flex items-start gap-2.5 text-sm text-slate-700">
                <span className="mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-marca-50 text-[11px] font-semibold text-marca-800">{i + 1}</span>
                {t}
              </li>
            ))}
          </ol>
          {archivo.ojo ? <p className="mt-4 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">{archivo.ojo}</p> : null}
        </Modal>
      ) : null}
    </Tarjeta>
  );
}
