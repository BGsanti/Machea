"use client";

import clsx from "clsx";
import { useMemo, useState, useTransition } from "react";
import { avisar } from "@/ui/avisos";
import { claseInput, EstadoVacio, Etiqueta, Tarjeta } from "@/ui/basicos";
import { Boton } from "@/ui/boton";
import { Icono } from "@/ui/icono";
import { Modal } from "@/ui/modal";
import { asignar, borrarPersona, eliminarProspectos, guardarProspecto, marcarCamila } from "../acciones";
import type { FilaResultado, ProspectoVista } from "../datos";
import { sinTildes } from "../limpieza";
import { listaParaCamila } from "../camila";
import { CANALES, diaHabil, esDiaDeContacto, ESTADOS, tieneClave } from "../secuencia";
import { Ficha, proximoTexto } from "./ficha";
import { ImportarProspectos } from "./importar";
import { EstadoProspecto, fechaCorta, IconoCanal, Logo, Prioridad, siguientePaso, telefonoBonito, tocaHoy } from "./piezas";

interface Props {
  prospectos: ProspectoVista[];
  resultados: FilaResultado[];
  equipo: { id: string; nombre: string }[];
  yo: { id: string; nombre: string };
  hoy: string;
  puede: { escribir: boolean; repartir: boolean; importar: boolean; eliminar: boolean };
}
type Pestana = "hoy" | "empresas" | "resultados";
type Ventana = "importar" | "nueva" | "asignar" | "camila" | "borrar" | null;
const POR_PAGINA = 50;

export function Prospeccion({ prospectos, resultados, equipo, yo, hoy, puede }: Props) {
  const [pestana, setPestana] = useState<Pestana>("hoy");
  const [ventana, setVentana] = useState<Ventana>(null);
  const [abiertaId, setAbiertaId] = useState<string | null>(null);
  const [editarId, setEditarId] = useState<string | null>(null);
  const [marcadas, setMarcadas] = useState<Set<string>>(new Set());
  const nombreDe = useMemo(() => new Map(equipo.map((e) => [e.id, e.nombre])), [equipo]);
  const [soloMias, setSoloMias] = useState(() => prospectos.some((p) => p.propietarioId === yo.id && tocaHoy(p, hoy)));

  const pendientes = prospectos.filter((p) => tocaHoy(p, hoy));
  const deHoy = pendientes.filter((p) => !soloMias || p.propietarioId === yo.id).sort((a, b) => Number(b.estado === "respondio") - Number(a.estado === "respondio") || a.prioridad.localeCompare(b.prioridad) || (a.proximoEn ?? "").localeCompare(b.proximoEn ?? ""));
  const sinAsignar = prospectos.filter((p) => p.estado === "sin_empezar" && !p.noContactar && !p.propietarioId);
  const cifras = [
    ["Para hoy", pendientes.length],
    ["En secuencia", prospectos.filter((p) => p.estado === "en_secuencia").length],
    ["Respondieron", prospectos.filter((p) => p.estado === "respondio").length],
    ["Demos agendadas", prospectos.filter((p) => p.estado === "demo").length],
  ] as const;
  const abierta = prospectos.find((p) => p.id === abiertaId);
  const enEdicion = prospectos.find((p) => p.id === editarId);
  const elegidas = prospectos.filter((p) => marcadas.has(p.id));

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
            <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-4">
              {cifras.map(([t, n]) => (
                <div key={t}>
                  <dt className="text-xs text-slate-500">{t}</dt>
                  <dd className="text-2xl font-semibold text-slate-800 tabular-nums">{n}</dd>
                </div>
              ))}
            </dl>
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
            {puede.repartir && sinAsignar.length ? (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-marca-200 bg-marca-50 px-4 py-3 text-sm text-slate-800">
                <span>
                  <strong>{sinAsignar.length}</strong> {sinAsignar.length === 1 ? "empresa sin asignar" : "empresas sin asignar"}. Al repartirlas, el CRM les pone fecha a cada una.
                </span>
                <Boton
                  variante="primario"
                  tamano="sm"
                  icono="UserPlus"
                  onClick={() => {
                    setMarcadas(new Set(sinAsignar.map((p) => p.id)));
                    setVentana("asignar");
                  }}
                >
                  Repartir
                </Boton>
              </div>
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
              <Empresas prospectos={prospectos} hoy={hoy} equipo={equipo} nombreDe={nombreDe} marcadas={marcadas} setMarcadas={setMarcadas} puede={puede} alAbrir={setAbiertaId} alPedir={setVentana} />
            ) : (
              <Resultados filas={resultados} />
            )}
          </>
        )}
      </div>

      {abierta && !enEdicion ? (
        <Modal abierto alCerrar={() => setAbiertaId(null)} titulo="Empresa" ancho="md">
          <Ficha key={abierta.id} p={abierta} yo={yo.nombre} hoy={hoy} puedeEscribir={puede.escribir} alEditar={() => setEditarId(abierta.id)} />
        </Modal>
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
          alListo={() => {
            setVentana(null);
            setMarcadas(new Set());
          }}
        />
      ) : null}
      {ventana === "camila" ? (
        <Camila
          elegidas={elegidas}
          alCerrar={() => setVentana(null)}
          alListo={() => {
            setVentana(null);
            setMarcadas(new Set());
          }}
        />
      ) : null}
      {ventana === "borrar" ? (
        <Borrar
          elegidas={elegidas}
          alCerrar={() => setVentana(null)}
          alListo={() => {
            setVentana(null);
            setMarcadas(new Set());
          }}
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

const FILTRO_ESTADO = [["", "Todos los estados"], ["hoy", "Para hoy"], ...Object.entries(ESTADOS), ["no_contactar", "No contactar"], ["camila", "Con Camila"]] as const;

function Empresas({ prospectos, hoy, equipo, nombreDe, marcadas, setMarcadas, puede, alAbrir, alPedir }: { prospectos: ProspectoVista[]; hoy: string; equipo: Props["equipo"]; nombreDe: Map<string, string>; marcadas: Set<string>; setMarcadas: (s: Set<string>) => void; puede: Props["puede"]; alAbrir: (id: string) => void; alPedir: (v: Ventana) => void }) {
  const [q, setQ] = useState("");
  const [estado, setEstado] = useState("");
  const [prioridad, setPrioridad] = useState("");
  const [tipo, setTipo] = useState("");
  const [quien, setQuien] = useState("");
  const [cuantas, setCuantas] = useState(POR_PAGINA);
  const busca = sinTildes(q.trim());
  const lista = prospectos.filter(
    (p) =>
      (!busca || sinTildes([p.nombre, p.ciudad, ...p.personas.map((x) => x.nombre), ...p.correos, ...p.telefonos].join(" ")).includes(busca)) &&
      (!estado || (estado === "hoy" ? tocaHoy(p, hoy) : estado === "no_contactar" ? p.noContactar : estado === "camila" ? p.conCamila : p.estado === estado && !p.noContactar)) &&
      (!prioridad || p.prioridad === prioridad) &&
      (!tipo || p.tipo === tipo) &&
      (!quien || (quien === "nadie" ? !p.propietarioId : p.propietarioId === quien)),
  );
  const seleccionar = puede.repartir || puede.eliminar;
  const todas = lista.length > 0 && lista.every((p) => marcadas.has(p.id));
  const marcar = (id: string) => {
    const s = new Set(marcadas);
    if (!s.delete(id)) s.add(id);
    setMarcadas(s);
  };
  const cambiar = (f: (v: string) => void) => (e: { target: { value: string } }) => {
    f(e.target.value);
    setCuantas(POR_PAGINA);
  };
  const filtro = clsx(claseInput, "!w-auto max-w-full py-1.5");
  return (
    <Tarjeta sinRelleno>
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 p-3">
        <input type="search" aria-label="Buscar" placeholder="Buscar empresa, persona o ciudad" value={q} onChange={cambiar(setQ)} className={clsx(claseInput, "!w-auto min-w-48 flex-1 py-1.5")} />
        <select aria-label="Estado" value={estado} onChange={cambiar(setEstado)} className={filtro}>
          {FILTRO_ESTADO.map(([v, t]) => (
            <option key={v} value={v}>
              {t}
            </option>
          ))}
        </select>
        <select aria-label="Prioridad" value={prioridad} onChange={cambiar(setPrioridad)} className={filtro}>
          <option value="">Prioridad</option>
          <option>A</option>
          <option>B</option>
          <option>C</option>
        </select>
        <select aria-label="Tipo" value={tipo} onChange={cambiar(setTipo)} className={filtro}>
          <option value="">Tipo</option>
          <option value="inmobiliaria">Inmobiliarias</option>
          <option value="constructora">Constructoras</option>
        </select>
        {puede.repartir ? (
          <select aria-label="Responsable" value={quien} onChange={cambiar(setQuien)} className={filtro}>
            <option value="">Responsable</option>
            <option value="nadie">Sin asignar</option>
            {equipo.map((e) => (
              <option key={e.id} value={e.id}>
                {e.nombre}
              </option>
            ))}
          </select>
        ) : null}
      </div>
      {marcadas.size ? (
        <div className="sticky top-0 z-10 flex flex-wrap items-center gap-2 border-b border-slate-100 bg-marca-50 px-3 py-2 text-sm text-slate-800">
          <span className="mr-1 font-medium">
            {marcadas.size} {marcadas.size === 1 ? "elegida" : "elegidas"}
          </span>
          {puede.repartir ? (
            <>
              <Boton tamano="sm" icono="UserPlus" onClick={() => alPedir("asignar")}>
                Asignar
              </Boton>
              <Boton tamano="sm" icono="Bot" onClick={() => alPedir("camila")}>
                Lista para Camila
              </Boton>
            </>
          ) : null}
          {puede.eliminar ? (
            <Boton tamano="sm" icono="Trash2" onClick={() => alPedir("borrar")}>
              Borrar
            </Boton>
          ) : null}
          <Boton tamano="sm" variante="fantasma" onClick={() => setMarcadas(new Set())}>
            Quitar selección
          </Boton>
        </div>
      ) : null}
      {seleccionar && lista.length ? (
        <label className="flex items-center gap-3 border-b border-slate-100 px-4 py-2 text-xs text-slate-500">
          <input
            type="checkbox"
            checked={todas}
            onChange={() => {
              const s = new Set(marcadas);
              for (const p of lista) {
                if (todas) s.delete(p.id);
                else s.add(p.id);
              }
              setMarcadas(s);
            }}
          />
          Elegir las {lista.length} de esta búsqueda
        </label>
      ) : null}
      <ul className="divide-y divide-slate-100">
        {lista.slice(0, cuantas).map((p) => {
          const paso = siguientePaso(p);
          const cuando = proximoTexto(p, hoy);
          return (
            <li key={p.id} className="flex items-center gap-3 px-4 py-2.5 hover:bg-slate-50">
              {seleccionar ? <input type="checkbox" aria-label={`Elegir ${p.nombre}`} checked={marcadas.has(p.id)} onChange={() => marcar(p.id)} /> : null}
              <button type="button" onClick={() => alAbrir(p.id)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
                <Logo p={p} />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2">
                    <span className="truncate text-sm font-medium text-slate-800">{p.nombre}</span>
                    <Prioridad valor={p.prioridad} />
                  </span>
                  <span className="block truncate text-xs text-slate-500">{[p.ciudad, p.personas[0]?.nombre, p.telefonos[0] ? telefonoBonito(p.telefonos[0]) : null].filter(Boolean).join(" · ")}</span>
                </span>
                <span className="hidden w-24 shrink-0 items-center gap-2 text-slate-600 md:flex">
                  {(["linkedin", "correo", "llamada"] as const).map((c) => {
                    const hay = c === "linkedin" ? p.linkedin || p.personas.some((x) => x.linkedin) : c === "correo" ? p.correos.length || p.personas.some((x) => x.correo) : p.telefonos.length || p.personas.some((x) => x.telefono);
                    return hay ? (
                      <span key={c} title={`${CANALES[c]}${p.canales.includes(c) ? ": ya se usó" : ""}`} className="relative">
                        <IconoCanal canal={c} />
                        {p.canales.includes(c) ? <Icono nombre="Check" className="absolute -right-1.5 -bottom-1.5 size-3 rounded-full bg-slate-800 p-px text-slate-50" /> : null}
                      </span>
                    ) : null;
                  })}
                </span>
                <span className="hidden w-40 shrink-0 text-xs text-slate-600 md:block">
                  {paso && cuando ? (
                    <>
                      <span className={clsx("font-medium", cuando === "Atrasada" ? "text-rose-700" : "text-slate-800")}>{cuando}</span> · {paso.titulo}
                    </>
                  ) : p.conCamila ? (
                    "Con Camila"
                  ) : null}
                  {p.propietarioId ? <span className="block truncate text-slate-500">{nombreDe.get(p.propietarioId) ?? "Fuera del equipo"}</span> : <span className="block text-slate-500">Sin asignar</span>}
                </span>
                <span className="shrink-0 text-right md:w-32">
                  <EstadoProspecto p={p} />
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {lista.length === 0 ? <p className="px-4 py-10 text-center text-sm text-slate-500">Ninguna empresa coincide con la búsqueda.</p> : null}
      {lista.length > cuantas ? (
        <div className="border-t border-slate-100 p-3 text-center">
          <Boton onClick={() => setCuantas(cuantas + POR_PAGINA)}>Ver más ({lista.length - cuantas})</Boton>
        </div>
      ) : null}
    </Tarjeta>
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
                <td className="px-4 py-2.5">{f.quien ?? "Antes del CRM"}</td>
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

function Camila({ elegidas, alCerrar, alListo }: { elegidas: ProspectoVista[]; alCerrar: () => void; alListo: () => void }) {
  const [pendiente, iniciar] = useTransition();
  const lista = listaParaCamila(elegidas);
  const yaEstan = elegidas.filter((p) => p.conCamila);
  const hacer = (ids: string[], conCamila: boolean) =>
    iniciar(async () => {
      const r = await marcarCamila(ids, conCamila);
      avisar(r.mensaje ?? "", r.ok ? "exito" : "error");
      if (!r.ok) return;
      if (conCamila) {
        const url = URL.createObjectURL(new Blob([lista.csv], { type: "text/csv;charset=utf-8" }));
        const a = document.createElement("a");
        a.href = url;
        a.download = "camila-lista.csv";
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 10_000);
      }
      alListo();
    });
  return (
    <Modal
      abierto
      alCerrar={alCerrar}
      titulo="Lista para Camila"
      ancho="sm"
      pie={
        <>
          <Boton onClick={alCerrar}>Cancelar</Boton>
          {yaEstan.length ? (
            <Boton
              disabled={pendiente}
              onClick={() =>
                hacer(
                  yaEstan.map((p) => p.id),
                  false,
                )
              }
            >
              Sacar {yaEstan.length} de la lista
            </Boton>
          ) : null}
          <Boton variante="primario" icono="Download" cargando={pendiente} disabled={!lista.ids.length} onClick={() => hacer(lista.ids, true)}>
            Descargar {lista.ids.length}
          </Boton>
        </>
      }
    >
      <div className="space-y-2 text-sm text-slate-700">
        <p>Esto no llama a nadie: descarga el archivo que se carga en el sistema de llamadas.</p>
        <p>Las empresas de la lista quedan marcadas y al equipo ya no le aparece la opción de llamarlas, para que no reciban dos llamadas.</p>
        {lista.ids.length < elegidas.length ? <p className="text-slate-500">{elegidas.length - lista.ids.length} no van: no tienen teléfono, ya respondieron o pidieron que no las contacten.</p> : null}
      </div>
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
