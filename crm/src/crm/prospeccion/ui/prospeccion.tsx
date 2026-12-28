"use client";

import clsx from "clsx";
import { useState, useTransition } from "react";
import { avisar } from "@/ui/avisos";
import { claseInput, EstadoVacio, Etiqueta, Tarjeta } from "@/ui/basicos";
import { Boton } from "@/ui/boton";
import { Icono } from "@/ui/icono";
import { Modal } from "@/ui/modal";
import { asignar, borrarPersona, eliminarProspectos, guardarProspecto } from "../acciones";
import type { FilaResultado, ProspectoVista } from "../datos";
import { CANALES, diaHabil, esDiaDeContacto, tieneClave, type Responsables } from "../secuencia";
import { porContactar, siguientePaso, SIN_FILTROS, tocaHoy, type CanalLanzable, type Filtros } from "../vista";
import { Empresas } from "./empresas";
import { Ficha } from "./ficha";
import { ImportarProspectos } from "./importar";
import { fechaCorta, IconoCanal, Logo, Prioridad, telefonoBonito } from "./piezas";
import { AccionesRapidas } from "./acciones-rapidas";
import { Lanzar, MoverFechas } from "./lanzar";
import { Panel } from "./panel";
import { Repartir } from "./repartir";

interface Props {
  prospectos: ProspectoVista[];
  resultados: FilaResultado[];
  equipo: { id: string; nombre: string }[];
  yo: { id: string; nombre: string };
  hoy: string;
  /** Quién lleva cada canal. */
  responsables: Responsables;
  puede: { escribir: boolean; repartir: boolean; importar: boolean; eliminar: boolean };
}
type Pestana = "hoy" | "empresas" | "resultados";
type Ventana = "importar" | "nueva" | "repartir" | "asignar" | "lanzar" | "fechas" | "borrar" | null;

// Al volver de otra pantalla, los filtros siguen como estaban (se cambia solo desde el navegador).
let ultimosFiltros = SIN_FILTROS;

export function Prospeccion({ prospectos, resultados, equipo, yo, hoy, responsables, puede }: Props) {
  const [pestana, setPestana] = useState<Pestana>(() => (prospectos.some((p) => tocaHoy(p, hoy)) ? "hoy" : "empresas"));
  const [ventana, setVentana] = useState<Ventana>(null);
  const [abiertaId, setAbiertaId] = useState<string | null>(null);
  const [canalFicha, setCanalFicha] = useState<string>();
  const [lanzar, setLanzar] = useState<{ canal: CanalLanzable; lista: string[] | null }>({ canal: "llamada", lista: null });
  const [editarId, setEditarId] = useState<string | null>(null);
  const [marcadas, setMarcadas] = useState<Set<string>>(new Set());
  const [filtros, ponerFiltros] = useState(ultimosFiltros);
  const setFiltros = (f: Filtros) => {
    ultimosFiltros = f;
    ponerFiltros(f);
  };
  // Las empresas que se recorren en el panel: se fijan al abrirlo, para que anotar un contacto no cambie el orden.
  const [recorrido, setRecorrido] = useState<string[]>([]);
  const [soloMias, setSoloMias] = useState(() => prospectos.some((p) => p.propietarioId === yo.id && tocaHoy(p, hoy)));

  const pendientes = prospectos.filter((p) => tocaHoy(p, hoy));
  const deHoy = pendientes.filter((p) => !soloMias || p.propietarioId === yo.id).sort((a, b) => Number(b.estado === "respondio") - Number(a.estado === "respondio") || a.prioridad.localeCompare(b.prioridad) || (a.proximoEn ?? "").localeCompare(b.proximoEn ?? ""));
  const sinAsignar = prospectos.filter((p) => p.estado === "sin_empezar" && !p.noContactar && !p.propietarioId);
  const esperandoACamila = prospectos.filter((p) => p.conCamila && p.proximoEn !== null && p.proximoEn < hoy).length;
  const enCamino = {
    llamada: prospectos.filter((p) => p.conCamila).length,
    ...(Object.fromEntries((["linkedin", "correo"] as const).map((c) => [c, prospectos.filter((p) => p.proximoEn !== null && !p.conCamila && siguientePaso(p)?.canal === c).length])) as { linkedin: number; correo: number }),
  };
  const listo = () => {
    setVentana(null);
    setMarcadas(new Set());
  };
  const abrirLanzar = (canal: CanalLanzable, lista: string[] | null) => {
    setLanzar({ canal, lista });
    setVentana("lanzar");
  };
  // El embudo: cada cifra abre la lista ya filtrada.
  const cifras: { titulo: string; n: number; filtro: Partial<Filtros> }[] = [
    { titulo: "Por contactar", n: prospectos.filter(porContactar).length, filtro: { vista: "por_contactar" } },
    { titulo: "En secuencia", n: prospectos.filter((p) => p.estado === "en_secuencia" && !p.noContactar).length, filtro: { estado: "en_secuencia" } },
    { titulo: "Respondieron", n: prospectos.filter((p) => p.estado === "respondio" && !p.noContactar).length, filtro: { vista: "respondio" } },
    { titulo: "Demos agendadas", n: prospectos.filter((p) => p.estado === "demo" && !p.noContactar).length, filtro: { estado: "demo" } },
  ];
  const abierta = prospectos.find((p) => p.id === abiertaId);
  const enEdicion = prospectos.find((p) => p.id === editarId);
  const elegidas = prospectos.filter((p) => marcadas.has(p.id));
  const fila = recorrido.filter((id) => prospectos.some((p) => p.id === id));
  const puesto = abierta ? fila.indexOf(abierta.id) : -1;
  const abrir = (id: string, lista: string[], canal?: string) => {
    setCanalFicha(canal);
    setRecorrido(lista);
    setAbiertaId(id);
  };
  const mover = (paso: 1 | -1) => {
    const otra = fila[puesto + paso];
    if (otra) setAbiertaId(otra);
  };

  return (
    <main className="desplazable min-h-0 flex-1 overflow-y-auto p-4">
      <div className="animate-subir mx-auto max-w-6xl space-y-4">
        <header className="rounded-xl border border-slate-200 bg-white px-5 py-4 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="text-xl font-semibold text-slate-800">Prospección</h1>
              <p className="mt-0.5 text-sm text-slate-500">A qué empresa hablarle hoy, por dónde y qué ha pasado.</p>
            </div>
            <div className="flex flex-wrap gap-2">
              {puede.escribir ? (
                <Boton icono="Plus" onClick={() => setVentana("nueva")}>
                  Agregar
                </Boton>
              ) : null}
              {puede.importar && prospectos.length ? (
                <Boton icono="Upload" onClick={() => setVentana("importar")}>
                  Importar Excel
                </Boton>
              ) : null}
            </div>
          </div>
          {prospectos.length ? (
            <div className="-mx-5 mt-4 -mb-4 grid grid-cols-2 border-t border-slate-100 sm:grid-cols-4">
              {cifras.map((c, i) => (
                <button
                  key={c.titulo}
                  type="button"
                  onClick={() => {
                    setFiltros({ ...SIN_FILTROS, ...c.filtro });
                    setPestana("empresas");
                  }}
                  className={clsx("group px-5 py-3.5 text-left transition-colors hover:bg-slate-50", i % 2 && "border-l border-slate-100", i > 1 && "border-t border-slate-100 sm:border-t-0", i === 2 && "sm:border-l")}
                >
                  <span className="flex items-center justify-between text-xs text-slate-500">
                    {c.titulo}
                    <Icono nombre="ChevronRight" className="size-3.5 opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100" />
                  </span>
                  <span className="mt-0.5 flex items-baseline gap-2">
                    <span className="text-2xl font-semibold text-slate-800 tabular-nums">{c.n}</span>
                    <span className="text-xs text-slate-500 tabular-nums">{Math.round((c.n / prospectos.length) * 100)}%</span>
                  </span>
                </button>
              ))}
            </div>
          ) : null}
        </header>

        {prospectos.length === 0 ? (
          <Tarjeta>
            <EstadoVacio titulo={puede.importar ? "Sube tu lista de empresas" : "Todavía no tienes empresas asignadas"} texto={puede.importar ? "Con un Excel o un CSV quedan aquí las empresas, sus personas y sus canales, sin repetidas." : "Cuando te asignen empresas, aquí verás a quién contactar cada día."} icono="Target">
              {puede.importar ? (
                <Boton variante="primario" icono="Upload" onClick={() => setVentana("importar")}>
                  Importar Excel
                </Boton>
              ) : null}
            </EstadoVacio>
          </Tarjeta>
        ) : (
          <>
            {puede.repartir ? <AccionesRapidas prospectos={prospectos} enCamino={enCamino} alLanzar={(canal) => abrirLanzar(canal, null)} alRepartir={sinAsignar.length ? () => { setMarcadas(new Set(sinAsignar.map((p) => p.id))); setVentana("repartir"); } : undefined} /> : null}
            {puede.repartir && esperandoACamila ? (
              <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
                {esperandoACamila} {esperandoACamila === 1 ? "empresa sigue" : "empresas siguen"} esperando la llamada de Camila desde antes de hoy. Revisa que sus llamadas estén encendidas y que no haya llegado al tope del día.
              </p>
            ) : null}
            <div role="tablist" aria-label="Prospección" className="flex gap-1 overflow-x-auto overflow-y-hidden [scrollbar-width:none] border-b border-slate-200">
              {(
                [
                  ["hoy", "Hoy te toca", deHoy.length],
                  ["empresas", "Empresas", prospectos.length],
                  ["resultados", "Resultados", null],
                ] as const
              ).map(([id, t, n]) => (
                <button key={id} type="button" role="tab" aria-selected={pestana === id} onClick={() => setPestana(id)} className={clsx("-mb-px border-b-2 px-3 py-2 text-sm font-medium whitespace-nowrap", pestana === id ? "border-marca-600 text-slate-800" : "border-transparent text-slate-500 hover:text-slate-700")}>
                  {t}
                  {n === null ? null : <span className="ml-1.5 rounded-full bg-slate-100 px-1.5 py-0.5 text-xs text-slate-600 tabular-nums">{n}</span>}
                </button>
              ))}
            </div>
            {pestana === "hoy" ? (
              <Hoy lista={deHoy} hoy={hoy} yo={yo.nombre} proximas={prospectos} soloMias={soloMias} hayDeOtros={pendientes.some((p) => p.propietarioId !== yo.id)} alCambiarMias={setSoloMias} puedeEscribir={puede.escribir} alEditar={setEditarId} />
            ) : pestana === "empresas" ? (
              <Empresas prospectos={prospectos} hoy={hoy} equipo={equipo} filtros={filtros} setFiltros={setFiltros} marcadas={marcadas} setMarcadas={setMarcadas} puede={puede} abiertaId={abiertaId} alAbrir={abrir} alPedir={setVentana} alLanzar={abrirLanzar} />
            ) : (
              <Resultados filas={resultados} />
            )}
          </>
        )}
      </div>

      {abierta && pestana === "empresas" ? (
        <Panel titulo={abierta.nombre} puesto={puesto + 1} total={fila.length} alMover={mover} alCerrar={() => setAbiertaId(null)}>
          <Ficha key={`${abierta.id}-${canalFicha ?? ""}`} p={abierta} canalInicial={canalFicha} yo={yo.nombre} hoy={hoy} puedeEscribir={puede.escribir} alEditar={() => setEditarId(abierta.id)} alListo={() => mover(1)} />
        </Panel>
      ) : null}
      {ventana === "importar" ? <ImportarProspectos alCerrar={() => setVentana(null)} /> : null}
      {ventana === "nueva" || enEdicion ? (
        <Editar
          key={enEdicion?.id ?? "nueva"}
          p={enEdicion}
          alCerrar={() => {
            setVentana(null);
            setEditarId(null);
          }}
        />
      ) : null}
      {ventana === "asignar" ? (
        <Asignar
          elegidas={elegidas}
          equipo={equipo}
          hoy={hoy}
          alCerrar={() => setVentana(null)}
          alListo={listo}
        />
      ) : null}
      {ventana === "repartir" ? (
        <Repartir
          elegidas={elegidas}
          equipo={equipo}
          yo={yo.id}
          responsables={responsables}
          hoy={hoy}
          alCerrar={() => setVentana(null)}
          alListo={listo}
        />
      ) : null}
      {ventana === "lanzar" ? (
        <Lanzar
          prospectos={prospectos}
          elegidas={lanzar.lista ? prospectos.filter((p) => lanzar.lista!.includes(p.id)) : null}
          canalInicial={lanzar.canal}
          equipo={equipo}
          yo={yo.id}
          responsables={responsables}
          hoy={hoy}
          alCerrar={() => setVentana(null)}
          alListo={listo}
        />
      ) : null}
      {ventana === "fechas" ? <MoverFechas elegidas={elegidas} hoy={hoy} alCerrar={() => setVentana(null)} alListo={listo} /> : null}
      {ventana === "borrar" ? (
        <Borrar
          elegidas={elegidas}
          alCerrar={() => setVentana(null)}
          alListo={listo}
        />
      ) : null}
    </main>
  );
}

function Hoy({ lista, hoy, yo, proximas, soloMias, hayDeOtros, alCambiarMias, puedeEscribir, alEditar }: { lista: ProspectoVista[]; hoy: string; yo: string; proximas: ProspectoVista[]; soloMias: boolean; hayDeOtros: boolean; alCambiarMias: (v: boolean) => void; puedeEscribir: boolean; alEditar: (id: string) => void }) {
  const [elegida, setElegida] = useState<string | null>(null);
  const actual = lista.find((p) => p.id === elegida) ?? lista[0];
  const siguiente = proximas
    .map((p) => p.proximoEn)
    .filter((f): f is string => f !== null && f > hoy)
    .sort()[0];
  const filtro =
    hayDeOtros || soloMias ? (
      <label className="flex items-center gap-2 text-sm text-slate-600">
        <input type="checkbox" checked={soloMias} onChange={(e) => alCambiarMias(e.target.checked)} />
        Solo las mías
      </label>
    ) : null;
  if (!actual) {
    return (
      <Tarjeta>
        {filtro}
        <EstadoVacio titulo={esDiaDeContacto(hoy) ? "No tienes empresas para hoy" : "Hoy no se contacta a nadie"} texto={siguiente ? `Las próximas quedan para el ${fechaCorta(siguiente)}.` : "Reparte empresas para que cada día aparezca a quién hablarle."} icono="CalendarCheck" />
      </Tarjeta>
    );
  }
  return (
    <div className="grid gap-4 lg:grid-cols-[19rem_1fr] lg:items-start">
      <Tarjeta sinRelleno className="lg:sticky lg:top-0">
        {filtro ? <div className="border-b border-slate-100 px-4 py-2.5">{filtro}</div> : null}
        <ul className="desplazable max-h-52 divide-y divide-slate-100 overflow-y-auto lg:max-h-[70vh]">
          {lista.slice(0, 200).map((p) => {
            const paso = siguientePaso(p);
            return (
              <li key={p.id}>
                <button type="button" aria-current={p === actual} onClick={() => setElegida(p.id)} className={clsx("flex w-full items-center gap-3 px-3 py-2.5 text-left", p === actual ? "bg-marca-50" : "hover:bg-slate-50")}>
                  <Logo p={p} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-slate-800">{p.nombre}</span>
                    <span className="flex items-center gap-1 text-xs text-slate-500">
                      {paso ? <IconoCanal canal={paso.canal} className="size-3.5" /> : null}
                      {paso?.titulo}
                    </span>
                  </span>
                  <Prioridad valor={p.prioridad} />
                </button>
              </li>
            );
          })}
        </ul>
      </Tarjeta>
      <Tarjeta>
        <Ficha
          key={actual.id}
          p={actual}
          yo={yo}
          hoy={hoy}
          puedeEscribir={puedeEscribir}
          alEditar={() => alEditar(actual.id)}
          alListo={() => {
            // La que sigue en la lista: al guardar, esta sale de la cola.
            const i = lista.indexOf(actual);
            setElegida((lista[i + 1] ?? lista[i - 1])?.id ?? null);
            document.querySelector("main")?.scrollTo({ top: 0 });
          }}
        />
      </Tarjeta>
    </div>
  );
}

function Resultados({ filas }: { filas: FilaResultado[] }) {
  if (!filas.length) {
    return (
      <Tarjeta>
        <EstadoVacio titulo="Aún no hay resultados" texto="Cuando el equipo anote los primeros contactos, aquí se ve qué canal responde más." icono="BarChart3" />
      </Tarjeta>
    );
  }
  return (
    <Tarjeta titulo="Por canal y por persona" sinRelleno>
      <div className="overflow-x-auto">
        <table className="w-full min-w-lg text-sm">
          <thead className="text-left text-xs text-slate-500">
            <tr className="border-b border-slate-100">
              {["Canal", "Quién", "Contactadas", "Respondieron", "Demos"].map((t, i) => (
                <th key={t} className={clsx("px-4 py-2 font-medium", i > 1 && "text-right")}>
                  {t}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-slate-700">
            {filas.map((f) => (
              <tr key={`${f.canal}-${f.quien}`}>
                <td className="px-4 py-2.5">
                  <span className="flex items-center gap-2">
                    <IconoCanal canal={f.canal} />
                    {tieneClave(CANALES, f.canal) ? CANALES[f.canal] : f.canal}
                  </span>
                </td>
                <td className="px-4 py-2.5">{f.quien ?? (f.canal === "llamada" ? "Camila" : "Antes del CRM")}</td>
                <td className="px-4 py-2.5 text-right tabular-nums">{f.contactadas}</td>
                <td className="px-4 py-2.5 text-right tabular-nums">
                  {f.respondieron}
                  <span className="ml-1 text-xs text-slate-500">({Math.round((f.respondieron / f.contactadas) * 100)}%)</span>
                </td>
                <td className="px-4 py-2.5 text-right tabular-nums">{f.demos}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="border-t border-slate-100 px-4 py-2.5 text-xs text-slate-500">Cuenta empresas, no mensajes. «Respondieron» incluye a las que dijeron que no.</p>
    </Tarjeta>
  );
}

function Asignar({ elegidas, equipo, hoy, alCerrar, alListo }: { elegidas: ProspectoVista[]; equipo: Props["equipo"]; hoy: string; alCerrar: () => void; alListo: () => void }) {
  const [personas, setPersonas] = useState<string[]>([]);
  const [porDia, setPorDia] = useState("10");
  const [desde, setDesde] = useState(() => diaHabil(hoy));
  const [pendiente, iniciar] = useTransition();
  const nuevas = elegidas.filter((p) => p.estado === "sin_empezar" && !p.noContactar).length;
  const ritmo = Math.max(1, Number(porDia) || 10) * Math.max(1, personas.length);
  return (
    <Modal
      abierto
      alCerrar={alCerrar}
      titulo={`Asignar ${elegidas.length} ${elegidas.length === 1 ? "empresa" : "empresas"}`}
      ancho="sm"
      pie={
        <>
          <Boton onClick={alCerrar}>Cancelar</Boton>
          <Boton
            variante="primario"
            cargando={pendiente}
            disabled={!personas.length}
            onClick={() =>
              iniciar(async () => {
                const r = await asignar(
                  elegidas.map((p) => p.id),
                  { personas, porDia: Number(porDia), desde },
                );
                avisar(r.mensaje ?? "", r.ok ? "exito" : "error");
                if (r.ok) alListo();
              })
            }
          >
            Asignar
          </Boton>
        </>
      }
    >
      <fieldset>
        <legend className="mb-1.5 text-xs font-medium text-slate-600">A quién (si eliges varias personas, se reparten por igual)</legend>
        <div className="space-y-1">
          {equipo.map((e) => (
            <label key={e.id} className="flex items-center gap-2.5 rounded-lg px-2 py-1.5 text-sm text-slate-800 hover:bg-slate-50">
              <input type="checkbox" checked={personas.includes(e.id)} onChange={() => setPersonas(personas.includes(e.id) ? personas.filter((x) => x !== e.id) : [...personas, e.id])} />
              {e.nombre}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="mt-4 grid grid-cols-2 gap-3">
        <div>
          <Etiqueta htmlFor="por-dia">Nuevas al día por persona</Etiqueta>
          <input id="por-dia" type="number" min={1} max={100} value={porDia} onChange={(e) => setPorDia(e.target.value)} className={claseInput} />
        </div>
        <div>
          <Etiqueta htmlFor="desde">Empezar el</Etiqueta>
          <input id="desde" type="date" min={hoy} value={desde} onChange={(e) => setDesde(e.target.value)} className={claseInput} />
        </div>
      </div>
      {nuevas ? (
        <p className="mt-3 text-sm text-slate-600">
          Se programan en {Math.ceil(nuevas / ritmo)} {Math.ceil(nuevas / ritmo) === 1 ? "día hábil" : "días hábiles"}, primero las de prioridad A. Se saltan solos los fines de semana, los festivos y el 31 de diciembre.
        </p>
      ) : (
        <p className="mt-3 text-sm text-slate-600">Ya empezaron: cambian de responsable y conservan su fecha.</p>
      )}
    </Modal>
  );
}

function Borrar({ elegidas, alCerrar, alListo }: { elegidas: ProspectoVista[]; alCerrar: () => void; alListo: () => void }) {
  const [pendiente, iniciar] = useTransition();
  return (
    <Modal
      abierto
      alCerrar={alCerrar}
      titulo={`Borrar ${elegidas.length} ${elegidas.length === 1 ? "empresa" : "empresas"}`}
      ancho="sm"
      pie={
        <>
          <Boton onClick={alCerrar}>Cancelar</Boton>
          <Boton
            variante="peligro"
            cargando={pendiente}
            onClick={() =>
              iniciar(async () => {
                const r = await eliminarProspectos(elegidas.map((p) => p.id));
                avisar(r.mensaje ?? "", r.ok ? "exito" : "error");
                if (r.ok) alListo();
              })
            }
          >
            Borrar
          </Boton>
        </>
      }
    >
      <p className="text-sm text-slate-700">Se borran con sus personas y su historial, y no se puede deshacer. Las que pidieron no ser contactadas se conservan para que no vuelvan a entrar en una importación.</p>
    </Modal>
  );
}

function Editar({ p, alCerrar }: { p?: ProspectoVista; alCerrar: () => void }) {
  const [pendiente, iniciar] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const campo = (id: string, etiqueta: string, valor = "", extra: { requerido?: boolean; ayuda?: string } = {}) => (
    <div>
      <Etiqueta htmlFor={`e-${id}`} requerido={extra.requerido}>
        {etiqueta}
      </Etiqueta>
      <input id={`e-${id}`} name={id} defaultValue={valor} required={extra.requerido} placeholder={extra.ayuda} className={claseInput} />
    </div>
  );
  return (
    <Modal
      abierto
      alCerrar={alCerrar}
      titulo={p ? "Editar empresa" : "Agregar empresa"}
      ancho="md"
      pie={
        <>
          <Boton onClick={alCerrar}>Cancelar</Boton>
          <Boton variante="primario" type="submit" form="editar-prospecto" cargando={pendiente}>
            Guardar
          </Boton>
        </>
      }
    >
      <form
        id="editar-prospecto"
        onSubmit={(e) => {
          e.preventDefault();
          const datos = new FormData(e.currentTarget);
          iniciar(async () => {
            const r = await guardarProspecto(datos);
            if (!r.ok) return setError(r.mensaje ?? "No se pudo guardar.");
            avisar(r.mensaje ?? "Guardado.");
            alCerrar();
          });
        }}
      >
        {error ? (
          <p role="alert" className="mb-3 rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
            {error}
          </p>
        ) : null}
        <input type="hidden" name="id" value={p?.id ?? ""} />
        <div className="grid gap-3 sm:grid-cols-2">
          {campo("nombre", "Empresa", p?.nombre, { requerido: true })}
          {campo("ciudad", "Ciudad", p?.ciudad ?? "")}
          <div>
            <Etiqueta htmlFor="e-tipo">Tipo</Etiqueta>
            <select id="e-tipo" name="tipo" defaultValue={p?.tipo ?? "inmobiliaria"} className={claseInput}>
              <option value="inmobiliaria">Inmobiliaria</option>
              <option value="constructora">Constructora</option>
            </select>
          </div>
          <div>
            <Etiqueta htmlFor="e-prioridad">Prioridad</Etiqueta>
            <select id="e-prioridad" name="prioridad" defaultValue={p?.prioridad ?? "B"} className={claseInput}>
              <option>A</option>
              <option>B</option>
              <option>C</option>
            </select>
          </div>
          {campo("sitioWeb", "Página web", p?.sitioWeb ?? "")}
          {campo("linkedin", "LinkedIn de la empresa", p?.linkedin ?? "")}
          {campo("telefonos", "Teléfonos", p?.telefonos.join(", "), { ayuda: "Separados por comas" })}
          {campo("correos", "Correos", p?.correos.join(", "), { ayuda: "Separados por comas" })}
        </div>
        <div className="mt-3">
          <Etiqueta htmlFor="e-notas">Notas</Etiqueta>
          <textarea id="e-notas" name="notas" rows={3} defaultValue={p?.notas ?? ""} className={claseInput} />
        </div>
        {p?.personas.length ? (
          <div className="mt-4">
            <p className="mb-1 text-xs font-medium text-slate-600">Personas</p>
            <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
              {p.personas.map((x) => (
                <li key={x.id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                  <span className="min-w-0">
                    <span className="font-medium text-slate-800">{x.nombre}</span>
                    <span className="block truncate text-xs text-slate-500">{[x.cargo, x.correo, x.telefono ? telefonoBonito(x.telefono) : null].filter(Boolean).join(" · ")}</span>
                  </span>
                  <Boton
                    tamano="sm"
                    variante="fantasma"
                    icono="Trash2"
                    aria-label={`Quitar a ${x.nombre}`}
                    disabled={pendiente}
                    onClick={() => {
                      if (!confirm(`¿Quitar a ${x.nombre} de ${p.nombre}?`)) return;
                      iniciar(async () => {
                        const r = await borrarPersona(x.id);
                        avisar(r.mensaje ?? "", r.ok ? "exito" : "error");
                      });
                    }}
                  />
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        <p className="mt-4 mb-2 text-sm font-medium text-slate-800">{p?.personas.length ? "Agregar otra persona" : "Persona de contacto (opcional)"}</p>
        <div className="grid gap-3 sm:grid-cols-2">
          {campo("persona", "Nombre y apellido")}
          {campo("personaCargo", "Cargo")}
          {campo("personaCorreo", "Correo")}
          {campo("personaTelefono", "Teléfono de trabajo")}
          {campo("personaLinkedin", "Enlace de LinkedIn")}
        </div>
      </form>
    </Modal>
  );
}
