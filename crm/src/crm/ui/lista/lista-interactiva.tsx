"use client";

import clsx from "clsx";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { confirmar } from "@/ui/confirmar";
import { avisar } from "@/ui/avisos";
import { EstadoVacio } from "@/ui/basicos";
import { Boton, clasesBoton } from "@/ui/boton";
import { Icono, IconoObjeto } from "@/ui/icono";
import { formatoNumero, nombreVisible, type FilaConNombres } from "../../formato";
import { campoDe, obtenerObjeto } from "../../objetos";
import { urlLista, type EstadoLista } from "../../parametros";
import { eliminarRegistros } from "../../servidor/acciones";
import type { PasoLead } from "../../seguimiento";
import { calificarVarios, deshacerVarios } from "../../servidor/calificar";
import { cambiarEstadoArticulos } from "../../servidor/especiales";
import { useCalificar } from "../calificar/contexto";
import { FormularioRegistro } from "../formulario-registro";
import { ValorCampo } from "../valor-campo";
import { ModalCambiarPropietario, ModalAgregarCampana, ModalCorreoLista } from "./acciones-masivas";
import { GraficoLista } from "./grafico-lista";
import { ImportarCsv } from "./importar-csv";
import { FiltrosLeads, filtrosAparte } from "./filtros-leads";
import { Kanban, type ColumnaKanban } from "./kanban";
import { describirFiltro, PanelFiltros } from "./panel-filtros";
import { PanelLead } from "./panel-lead";
import { TablaLeads } from "./tabla-leads";

type Modal = "nuevo" | "importar" | "propietario" | "campana" | "correo" | { editar: FilaConNombres } | null;

/** Un botón de la barra de herramientas encendido se nota sin competir con «Nuevo», el único coral lleno de la pantalla. */
const ENCENDIDO = "border-marca-500 bg-marca-50 text-marca-800";

const iniciales = (nombre: string) =>
  nombre
    .split(/\s+/)
    .filter((p) => /^\p{L}/u.test(p))
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join("") || "?";

const ETIQUETA_CORTA: Record<string, string> = { abiertos: "Todos", por_calificar: "Por calificar", calientes: "Calientes", calificados: "Calificados", sin_contactar: "Sin contactar", mios: "Míos", para_hoy: "Para hoy", sin_paso: "Sin próximo paso" };

export function ListaInteractiva({
  objeto,
  app,
  estado,
  filas,
  columnasKanban = [],
  nombresFiltros = {},
  total,
  porPagina,
  ordenActual,
  direccionActual,
  moneda,
  grafico,
  campoGrafico,
  columnas: columnasPropias,
  vistasRapidas = [],
  cuentas = {},
  pasos = {},
  ahora = "",
  abrirNuevo = null,
  soloLoSuyo = false,
  abrirImportar = false,
  importarDe,
  permisos = { eliminar: true, repartir: true, importar: true, escribir: true },
}: {
  objeto: string;
  app: string;
  estado: EstadoLista;
  filas: FilaConNombres[];
  columnasKanban?: ColumnaKanban[];
  nombresFiltros?: Record<string, string>;
  total: number;
  porPagina: number;
  ordenActual: string | null;
  direccionActual: "asc" | "desc";
  moneda: string;
  grafico: { campo: string; etiqueta: string; grupos: { etiqueta: string; total: number; suma: number }[] } | null;
  campoGrafico: string | null;
  /** Columnas distintas de las del objeto (por ejemplo, las de los leads según el tipo de empresa). */
  columnas?: string[];
  /** Vistas que se muestran como pestañas, con cuántos hay en cada una. */
  vistasRapidas?: string[];
  cuentas?: Record<string, number>;
  /** Lo que sigue con cada lead: su próxima cita o tarea. */
  pasos?: Record<string, PasoLead>;
  /** La hora del servidor, para escribir «hace 3 h» igual en ambos lados. */
  ahora?: string;
  /** «rapido»: lo mínimo (leads); «completo»: el formulario con todos los campos. */
  abrirNuevo?: "rapido" | "completo" | null;
  /** Un asesor solo ve sus leads: no hay por qué filtrar por asesor. */
  soloLoSuyo?: boolean;
  abrirImportar?: boolean;
  /** El CRM de donde sale la lista que se va a importar (Conexiones). */
  importarDe?: string;
  /** Lo que el rol puede hacer; el servidor lo vuelve a exigir, esto solo evita mostrar botones que fallarían. */
  permisos?: { eliminar: boolean; repartir: boolean; importar: boolean; escribir: boolean };
}) {
  const router = useRouter();
  const def = obtenerObjeto(objeto)!;
  const base = `/${app}/o/${objeto}`;
  const [seleccion, setSeleccion] = useState<string[]>([]);
  const [modal, setModal] = useState<Modal>(abrirNuevo === "completo" ? "nuevo" : abrirImportar ? "importar" : null);
  const { nuevoLead, nuevaTarea, agendar } = useCalificar();
  const [menuVista, setMenuVista] = useState(false);
  const [menuFila, setMenuFila] = useState<{ fila: FilaConNombres; x: number; y: number } | null>(null);
  const [rapido, setRapido] = useState<FilaConNombres | null>(null);   // vista rápida del lead (solo en la lista de leads)
  const [pendiente, iniciar] = useTransition();

  const vista = def.vistas.find((v) => v.id === estado.vista);
  const columnas = (columnasPropias ?? def.columnas).map((c) => campoDe(def, c)).filter((c) => c !== undefined);
  const todosMarcados = filas.length > 0 && seleccion.length === filas.length;
  const paginas = Math.max(1, Math.ceil(total / porPagina));
  const url = (cambios: Partial<Record<string, string | null>>) => urlLista(base, estado, cambios);
  const nuevoTexto = def.genero === "f" ? "Nueva" : "Nuevo";
  const esFlujo = objeto === "flujos";

  // La selección es de lo que se ve: al cambiar de página o de filtro, no quedan marcados registros fuera de la pantalla.
  const [filasPrevias, setFilasPrevias] = useState(filas);
  if (filasPrevias !== filas) {
    setFilasPrevias(filas);
    setSeleccion((s) => s.filter((id) => filas.some((f) => f.id === id)));
  }

  // Un enlace que pide crear («?nuevo=1»): se abre y la dirección queda limpia, para que recargar o volver no lo abra otra vez.
  useEffect(() => {
    if (!abrirNuevo) return;
    if (abrirNuevo === "rapido") nuevoLead();
    else setModal("nuevo");
    router.replace(url({}), { scroll: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [abrirNuevo]);

  // El menú de una fila va fijo a la pantalla (dentro de la tabla se cortaba): si algo se mueve, se cierra.
  useEffect(() => {
    if (!menuFila) return;
    const cerrar = () => setMenuFila(null);
    const tecla = (e: KeyboardEvent) => e.key === "Escape" && cerrar();
    window.addEventListener("scroll", cerrar, true);
    window.addEventListener("resize", cerrar);
    window.addEventListener("keydown", tecla);
    return () => {
      window.removeEventListener("scroll", cerrar, true);
      window.removeEventListener("resize", cerrar);
      window.removeEventListener("keydown", tecla);
    };
  }, [menuFila]);

  const abrirMenu = (fila: FilaConNombres, boton: HTMLElement) => {
    const r = boton.getBoundingClientRect();
    setMenuFila({ fila, x: Math.max(8, r.right - 176), y: r.bottom + (objeto === "candidatos" ? 212 : 140) > window.innerHeight ? r.top - (objeto === "candidatos" ? 200 : 92) : r.bottom + 4 });
  };
  const eliminar = async (ids: string[]) => {
    const uno = ids.length === 1 ? filas.find((f) => f.id === ids[0]) : undefined;
    const si = await confirmar({
      titulo: uno ? `¿Eliminar «${nombreVisible(def, uno)}»?` : `¿Eliminar ${ids.length} registros?`,
      texto: "Esta acción no se puede deshacer.",
      boton: "Eliminar",
      peligro: true,
    });
    if (!si) return;
    iniciar(async () => {
      const r = await eliminarRegistros(objeto, ids);
      avisar(r.mensaje ?? "", r.ok ? "exito" : "error");
      if (r.ok) setSeleccion([]);
    });
  };

  const plural = (total === 1 ? def.etiqueta : def.etiquetaPlural).toLowerCase();
  const esLeads = objeto === "candidatos";
  // En leads, los filtros de siempre se ven en su botón; aquí quedan los que se pusieron por otro dato.
  const aparte = esLeads ? filtrosAparte(estado.filtros) : estado.filtros;
  const porCalificar = cuentas.por_calificar ?? 0;
  // La fila que llegó en la última carga: tras calificar, el panel muestra el estado nuevo y no el de cuando se abrió.
  const filaRapida = rapido ? (filas.find((f) => f.id === rapido.id) ?? rapido) : null;
  const puestoRapido = rapido ? filas.findIndex((f) => f.id === rapido.id) : -1;

  const calificarSeleccion = (decision: "si" | "no") =>
    iniciar(async () => {
      const r = await calificarVarios(seleccion, decision);
      const hechos = r.deshacer;
      avisar(r.mensaje ?? "", !r.ok ? "error" : decision === "si" ? "califico" : "info", {
        accion: hechos ? { texto: "Deshacer", alClic: () => void deshacerVarios(hechos).then((x) => avisar(x.mensaje ?? "", x.ok ? "info" : "error")) } : undefined,
        duracion: 9000,
      });
      if (r.ok) setSeleccion([]);
    });
  const urlVista = (id: string) => urlLista(base, { ...estado, filtros: [], q: "", pagina: 1, orden: undefined, direccion: undefined }, { vista: id });

  return (
    <div className="flex flex-col">
      {/* Cabecera */}
      <div className="rounded-t-xl border border-slate-200 bg-white px-5 pt-4 pb-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <IconoObjeto icono={def.icono} color={def.color} tamano="lg" />
            <div>
              <p className="text-xs text-slate-500">{def.etiquetaPlural}</p>
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setMenuVista(!menuVista)}
                  className="flex items-center gap-1.5 text-left text-xl font-semibold text-slate-800 hover:text-marca-800"
                  aria-haspopup="listbox"
                  aria-expanded={menuVista}
                >
                  {vista?.etiqueta}
                  <Icono nombre="ChevronDown" className="size-4" />
                </button>
                {menuVista ? (
                  <>
                    <button type="button" className="fixed inset-0 z-30 cursor-default" aria-label="Cerrar" onClick={() => setMenuVista(false)} />
                    <ul role="listbox" className="absolute z-40 mt-1 w-72 rounded-lg border border-slate-200 bg-white py-1 shadow-xl">
                      <li className="px-4 pt-2 pb-1 text-[11px] font-semibold tracking-wide text-slate-400 uppercase">Vistas de lista</li>
                      {def.vistas.map((v) => (
                        <li key={v.id} role="option" aria-selected={v.id === estado.vista}>
                          <Link
                            href={urlVista(v.id)}
                            onClick={() => setMenuVista(false)}
                            className="flex items-center gap-2 px-4 py-2 text-sm text-slate-700 hover:bg-slate-50"
                          >
                            <Icono nombre="Check" className={v.id === estado.vista ? "size-4 text-marca-700" : "size-4 text-transparent"} />
                            {v.etiqueta}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </>
                ) : null}
              </div>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {seleccion.length > 0 ? (
              <>
                <span className="mr-1 text-sm text-slate-600">{seleccion.length} seleccionado{seleccion.length === 1 ? "" : "s"}</span>
                {esLeads && permisos.escribir ? (
                  <>
                    <button type="button" disabled={pendiente} onClick={() => calificarSeleccion("si")} className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-si px-4 text-sm font-semibold text-si-sobre transition-colors hover:bg-si-fuerte disabled:opacity-60">
                      <Icono nombre="BadgeCheck" /> Sí {seleccion.length === 1 ? "califica" : "califican"}
                    </button>
                    <Boton icono="Ban" disabled={pendiente} onClick={() => calificarSeleccion("no")}>
                      No {seleccion.length === 1 ? "califica" : "califican"}
                    </Boton>
                  </>
                ) : null}
                {def.acciones.enviarCorreo ? (
                  <Boton icono="Mail" onClick={() => setModal("correo")}>
                    Enviar correo electrónico
                  </Boton>
                ) : null}
                {def.acciones.agregarCampana ? (
                  <Boton icono="Megaphone" onClick={() => setModal("campana")}>
                    Agregar a campaña
                  </Boton>
                ) : null}
                {def.acciones.cambiarPropietario && permisos.repartir ? (
                  <Boton icono="UserCog" onClick={() => setModal("propietario")}>
                    {esLeads ? "Cambiar asesor" : "Cambiar propietario"}
                  </Boton>
                ) : null}
                {objeto === "articulos" ? (
                  <>
                    <Boton
                      onClick={() =>
                        iniciar(async () => {
                          const r = await cambiarEstadoArticulos(seleccion, "publicar");
                          avisar(r.mensaje ?? "", r.ok ? "exito" : "error");
                          setSeleccion([]);
                        })
                      }
                    >
                      Publicar
                    </Boton>
                    <Boton
                      onClick={() =>
                        iniciar(async () => {
                          const r = await cambiarEstadoArticulos(seleccion, "archivar");
                          avisar(r.mensaje ?? "", r.ok ? "exito" : "error");
                          setSeleccion([]);
                        })
                      }
                    >
                      Archivar
                    </Boton>
                  </>
                ) : null}
                {permisos.eliminar ? (
                  <Boton variante={esLeads ? "fantasma" : "peligro"} icono="Trash" cargando={pendiente} onClick={() => eliminar(seleccion)}>
                    Eliminar
                  </Boton>
                ) : null}
              </>
            ) : (
              <>
                {def.acciones.importar && permisos.importar ? (
                  <Boton icono="Upload" className={esLeads ? "max-sm:hidden" : undefined} onClick={() => setModal("importar")}>
                    Importar
                  </Boton>
                ) : null}
                {objeto === "correos-lista" ? (
                  <Boton variante="primario" icono="Mail" onClick={() => setModal("correo")}>
                    Enviar correo electrónico
                  </Boton>
                ) : null}
                {def.acciones.nuevo && permisos.escribir ? (
                  esFlujo ? (
                    <Link href={`/${app}/p/flujo`} className={clasesBoton("primario")}>
                      <Icono nombre="Plus" /> {nuevoTexto}
                    </Link>
                  ) : (
                    <Boton variante={esLeads && porCalificar > 0 ? "secundario" : "primario"} icono="Plus" className={esLeads ? "max-sm:hidden" : undefined} onClick={() => (esLeads ? nuevoLead() : setModal("nuevo"))}>
                      {esLeads ? "Nuevo lead" : nuevoTexto}
                    </Boton>
                  )
                ) : null}
                {esLeads && permisos.escribir && porCalificar > 0 ? (
                  <Link href={estado.vista === "calientes" ? "/calificar?cola=calientes" : estado.vista === "sin_contactar" ? "/calificar?cola=nuevos" : "/calificar"} className={clasesBoton("primario")}>
                    <Icono nombre="BadgeCheck" /> Calificar leads
                  </Link>
                ) : null}
              </>
            )}
          </div>
        </div>

        {/* Barra de herramientas */}
        <div className="mt-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
            {vistasRapidas.length ? (
              <nav aria-label="Vistas rápidas" className="sin-barra flex max-w-full gap-1 overflow-x-auto rounded-full bg-slate-100 p-1">
                {vistasRapidas.map((id) => (
                  <Link
                    key={id}
                    href={urlVista(id)}
                    aria-current={id === estado.vista ? "true" : undefined}
                    className={clsx(
                      "inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors duration-150",
                      id === estado.vista ? "bg-white text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900",
                    )}
                  >
                    {id === "calificados" ? <Icono nombre="BadgeCheck" className="size-3.5 text-si" /> : id === "calientes" ? <Icono nombre="Flame" className="size-3.5 text-orange-600" /> : null}
                    {ETIQUETA_CORTA[id] ?? id}
                    <span className="text-slate-500 tabular-nums">{formatoNumero(cuentas[id] ?? 0)}</span>
                  </Link>
                ))}
              </nav>
            ) : null}
            <p className={clsx("text-xs text-slate-500", esLeads && "sr-only")} aria-live="polite">
              <strong className="font-semibold tabular-nums text-slate-700">{formatoNumero(total)}</strong> {plural}
              {estado.q ? ` con «${estado.q.length > 40 ? `${estado.q.slice(0, 40)}…` : estado.q}»` : ""}
            </p>
          </div>
          <div className="flex min-w-0 flex-wrap items-center gap-1.5 max-sm:w-full">
            {esLeads ? null : <form
              className="max-sm:w-full"
              onSubmit={(e) => {
                e.preventDefault();
                const q = String(new FormData(e.currentTarget).get("q") ?? "");
                router.push(url({ q: q.trim() || null, pagina: null }));
              }}
            >
              <label className="relative block">
                <span className="sr-only">Buscar en esta lista</span>
                <Icono nombre="Search" className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-slate-400" />
                <input
                  name="q"
                  type="search"
                  defaultValue={estado.q}
                  placeholder="Buscar en esta lista..."
                  className="h-8 w-56 max-sm:w-full rounded-full border border-slate-200 bg-white pr-3 pl-8 text-sm focus:border-marca-600 focus:outline-none focus:ring-2 focus:ring-marca-600/20"
                />
              </label>
            </form>}
            {def.campoKanban ? (
              <div className="flex overflow-hidden rounded-full border border-slate-200" role="group" aria-label="Visualización">
                <Link
                  href={url({ modo: null })}
                  className={clsx("px-2.5 py-1.5", estado.modo === "tabla" ? "bg-marca-50 text-marca-800" : "bg-white text-slate-600 hover:bg-slate-50")}
                  title="Tabla"
                  aria-label="Ver como tabla"
                >
                  <Icono nombre="Table2" />
                </Link>
                <Link
                  href={url({ modo: "kanban", pagina: null })}
                  className={clsx("px-2.5 py-1.5", estado.modo === "kanban" ? "bg-marca-50 text-marca-800" : "bg-white text-slate-600 hover:bg-slate-50")}
                  title="Tablero"
                  aria-label="Ver como tablero"
                >
                  <Icono nombre="SquareKanban" />
                </Link>
              </div>
            ) : null}
            {campoGrafico ? (
              <Link
                href={url({ graficos: estado.graficos ? null : "1" })}
                className={clasesBoton("secundario", "sm", estado.graficos ? ENCENDIDO : undefined)}
                title="Gráficos"
                aria-label="Mostrar gráficos"
              >
                <Icono nombre="ChartPie" />
              </Link>
            ) : null}
            <Link
              href={url({ filtros: estado.filtrosAbiertos ? null : "1" })}
              className={clasesBoton("secundario", "sm", estado.filtrosAbiertos || aparte.length ? ENCENDIDO : undefined)}
              title={esLeads ? "Filtrar por otro dato" : "Filtros"}
              aria-label={esLeads ? "Filtrar por otro dato" : "Mostrar filtros"}
            >
              <Icono nombre="Funnel" />
              {esLeads ? null : "Filtros"}
              {aparte.length ? <span>{aparte.length}</span> : null}
            </Link>
          </div>
        </div>
        {esLeads ? (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
            <FiltrosLeads def={def} estado={estado} nombres={nombresFiltros} url={url} sinAsesor={soloLoSuyo} />
            {estado.q || estado.filtros.length ? (
              <p aria-hidden className="text-xs text-slate-500">
                <strong className="font-semibold text-slate-700 tabular-nums">{formatoNumero(total)}</strong> {total === 1 ? "resultado" : "resultados"}
              </p>
            ) : null}
          </div>
        ) : null}
        {aparte.length ? (
          <ul aria-label="Filtros aplicados" className="mt-3 flex flex-wrap gap-1.5">
            {aparte.map((c, i) => {
              const resto = estado.filtros.filter((x) => x !== c);
              return (
                <li key={`${c.campo}-${i}`} className="animate-aparecer inline-flex max-w-full items-center gap-1 rounded-full border border-slate-200 bg-slate-50 py-1 pr-1 pl-3 text-xs text-slate-700">
                  <span className="truncate">{describirFiltro(def, c, nombresFiltros)}</span>
                  <Link href={url({ f: resto.length ? JSON.stringify(resto) : null, pagina: null })} aria-label={`Quitar el filtro ${describirFiltro(def, c, nombresFiltros)}`} className="rounded-full p-1 text-slate-500 hover:bg-slate-200 hover:text-slate-800">
                    <Icono nombre="X" className="size-3" />
                  </Link>
                </li>
              );
            })}
          </ul>
        ) : null}
      </div>

      {/* Cuerpo */}
      <div className="flex min-h-[24rem] max-lg:flex-col rounded-b-xl border border-t-0 border-slate-200 bg-white">
        <div className="min-w-0 flex-1">
          {filas.length === 0 ? (
            <EstadoVacio
              titulo={estado.q || estado.filtros.length ? "Sin resultados" : (def.vacio?.titulo ?? "Nada que ver aquí")}
              texto={estado.q || estado.filtros.length ? "Prueba con otra búsqueda o quita filtros." : (def.vacio?.texto ?? "No hay nada aún en tu lista. Prueba a agregar un nuevo registro.")}
              icono={def.icono}
            >
              {def.acciones.nuevo && permisos.escribir && !estado.q && !estado.filtros.length ? (
                esFlujo ? (
                  <Link href={`/${app}/p/flujo`} className={clasesBoton("primario")}>
                    {def.vacio?.boton ?? nuevoTexto}
                  </Link>
                ) : (
                  <Boton variante="primario" onClick={() => (esLeads ? nuevoLead() : setModal("nuevo"))}>
                    {def.vacio?.boton ?? `${nuevoTexto} ${def.etiqueta.toLowerCase()}`}
                  </Boton>
                )
              ) : null}
            </EstadoVacio>
          ) : estado.modo === "kanban" && def.campoKanban ? (
            <Kanban objeto={objeto} app={app} filas={filas} columnas={columnasKanban} moneda={moneda} editable={permisos.escribir} alAbrir={esLeads ? setRapido : undefined} pasos={pasos} ahora={ahora} />
          ) : esLeads ? (
            <TablaLeads
              def={def}
              base={base}
              app={app}
              moneda={moneda}
              filas={filas}
              columnas={columnas}
              pasos={pasos}
              ahora={ahora}
              seleccion={seleccion}
              alSeleccionar={setSeleccion}
              orden={ordenActual}
              direccion={direccionActual}
              urlOrden={(campo, dir) => url({ orden: campo, dir, pagina: null })}
              alAbrir={setRapido}
              alMenu={abrirMenu}
            />
          ) : (
            <div className="desplazable relative overflow-x-auto">
              <table className="w-full min-w-[720px] border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-left text-[11px] font-semibold tracking-wider text-slate-500 uppercase">
                    <th className="w-10 px-3 py-2">
                      <input
                        type="checkbox"
                        checked={todosMarcados}
                        onChange={() => setSeleccion(todosMarcados ? [] : filas.map((f) => f.id))}
                        aria-label="Seleccionar todo"
                        className="size-4 accent-marca-700"
                      />
                    </th>
                    {columnas.map((c) => {
                      const activa = ordenActual === c.nombre;
                      const siguiente = activa && direccionActual === "asc" ? "desc" : "asc";
                      const etiqueta = c.nombre === def.camposNombre[0] && def.camposNombre.length > 1 ? "Nombre completo" : c.etiqueta;
                      return (
                        <th key={c.nombre} className="px-3 py-2 font-medium" aria-sort={activa ? (direccionActual === "asc" ? "ascending" : "descending") : undefined}>
                          <Link href={url({ orden: c.nombre, dir: siguiente, pagina: null })} className="inline-flex items-center gap-1 hover:text-marca-800">
                            {etiqueta}
                            {activa ? <Icono nombre={direccionActual === "asc" ? "ArrowUp" : "ArrowDown"} className="size-3" /> : null}
                          </Link>
                        </th>
                      );
                    })}
                    <th className="w-12 px-3 py-2">
                      <span className="sr-only">Acciones</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {filas.map((fila, i) => (
                    <tr key={fila.id} className={clsx("border-b border-slate-100 hover:bg-slate-50", seleccion.includes(fila.id) && "bg-marca-50/60")}>
                      <td className="px-3 py-2">
                        <span className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            checked={seleccion.includes(fila.id)}
                            onChange={() => setSeleccion(seleccion.includes(fila.id) ? seleccion.filter((s) => s !== fila.id) : [...seleccion, fila.id])}
                            aria-label={`Seleccionar ${nombreVisible(def, fila)}`}
                            className="size-4 accent-marca-700"
                          />
                          <span className="w-5 text-right text-xs text-slate-400">{(estado.pagina - 1) * porPagina + i + 1}</span>
                        </span>
                      </td>
                      {columnas.map((c, j) => (
                        <td key={c.nombre} className="max-w-xs truncate px-3 py-2 text-slate-700">
                          {j === 0 ? (
                            <Link
                              href={`${base}/${fila.id}`}
                              className="group/nombre flex items-center gap-2.5 font-medium text-slate-800 hover:text-marca-700"
                            >
                              {objeto === "contactos" ? (
                                <span aria-hidden className="inline-flex size-7 shrink-0 items-center justify-center rounded-full bg-slate-100 text-[10px] font-semibold text-slate-600 transition-colors group-hover/nombre:bg-marca-50 group-hover/nombre:text-marca-800">
                                  {iniciales(nombreVisible(def, fila))}
                                </span>
                              ) : null}
                              <span className="truncate">{nombreVisible(def, fila)}</span>
                            </Link>
                          ) : (
                            <ValorCampo campo={c} fila={fila} app={app} moneda={moneda} />
                          )}
                        </td>
                      ))}
                      <td className="relative px-3 py-2">
                        <button
                          type="button"
                          onClick={(e) => abrirMenu(fila, e.currentTarget)}
                          aria-haspopup="menu"
                          className="rounded p-1 text-slate-500 hover:bg-slate-200"
                          aria-label="Acciones de la fila"
                        >
                          <Icono nombre="Ellipsis" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {paginas > 1 && estado.modo === "tabla" ? (
            <nav className="flex items-center justify-between border-t border-slate-100 px-4 py-3 text-sm" aria-label="Paginación">
              <span className="text-slate-500">
                {formatoNumero((estado.pagina - 1) * porPagina + 1)}–{formatoNumero(Math.min(estado.pagina * porPagina, total))} de {formatoNumero(total)}
              </span>
              <div className="flex gap-2">
                {estado.pagina > 1 ? (
                  <Link href={url({ pagina: String(estado.pagina - 1) })} className={clasesBoton("secundario", "sm")}>
                    <Icono nombre="ChevronLeft" /> Anterior
                  </Link>
                ) : null}
                {estado.pagina < paginas ? (
                  <Link href={url({ pagina: String(estado.pagina + 1) })} className={clasesBoton("secundario", "sm")}>
                    Siguiente <Icono nombre="ChevronRight" />
                  </Link>
                ) : null}
              </div>
            </nav>
          ) : null}
        </div>
        {estado.graficos && grafico ? <GraficoLista {...grafico} esMoneda={Boolean(def.campoSumaKanban)} moneda={moneda} /> : null}
        {estado.filtrosAbiertos ? <PanelFiltros key={JSON.stringify(estado.filtros)} objeto={objeto} nombres={nombresFiltros} filtros={estado.filtros} alAplicar={(f) => router.push(url({ f: f.length ? JSON.stringify(f) : null, pagina: null }))} /> : null}
      </div>

      {menuFila ? (
        <>
          <button type="button" className="fixed inset-0 z-40 cursor-default" aria-label="Cerrar" onClick={() => setMenuFila(null)} />
          <div role="menu" style={{ left: menuFila.x, top: menuFila.y }} className="animate-bajar fixed z-50 w-44 rounded-xl border border-slate-200 bg-white p-1 shadow-xl">
            {esLeads && permisos.escribir && !menuFila.fila.convertido
              ? ([["Agendar cita", "CalendarPlus", agendar], ["Nueva tarea", "ListChecks", nuevaTarea]] as const).map(([texto, icono, abrir]) => (
                  <button
                    key={texto}
                    role="menuitem"
                    type="button"
                    onClick={() => {
                      abrir({ id: menuFila.fila.id, nombre: nombreVisible(def, menuFila.fila) });
                      setMenuFila(null);
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-slate-700 hover:bg-slate-100"
                  >
                    <Icono nombre={icono} /> {texto}
                  </button>
                ))
              : null}
            {esLeads && permisos.escribir ? (
              <Link role="menuitem" href={`${base}/${menuFila.fila.id}`} className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-slate-700 hover:bg-slate-100">
                <Icono nombre="ExternalLink" /> Abrir ficha
              </Link>
            ) : null}
            {esFlujo ? (
              <Link role="menuitem" href={`/${app}/p/flujo?id=${menuFila.fila.id}`} className="block rounded-lg px-3 py-2 text-sm hover:bg-slate-100">
                Modificar
              </Link>
            ) : permisos.escribir ? (
              <button
                role="menuitem"
                type="button"
                onClick={() => {
                  setModal({ editar: menuFila.fila });
                  setMenuFila(null);
                }}
                className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-slate-700 hover:bg-slate-100"
              >
                <Icono nombre="Pencil" /> Modificar
              </button>
            ) : (
              <Link role="menuitem" href={`${base}/${menuFila.fila.id}`} className="block rounded-lg px-3 py-2 text-sm hover:bg-slate-100">
                Abrir
              </Link>
            )}
            {permisos.eliminar ? (
              <button
                role="menuitem"
                type="button"
                onClick={() => {
                  void eliminar([menuFila.fila.id]);
                  setMenuFila(null);
                }}
                className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-rose-700 hover:bg-rose-50"
              >
                <Icono nombre="Trash2" /> Eliminar
              </button>
            ) : null}
          </div>
        </>
      ) : null}

      {filaRapida ? (
        <PanelLead
          key={filaRapida.id}
          fila={filaRapida}
          paso={pasos[filaRapida.id] ?? null}
          def={def}
          app={app}
          moneda={moneda}
          columnas={columnas}
          alCerrar={() => setRapido(null)}
          alAnterior={puestoRapido > 0 ? () => setRapido(filas[puestoRapido - 1]!) : undefined}
          alSiguiente={puestoRapido >= 0 && puestoRapido < filas.length - 1 ? () => setRapido(filas[puestoRapido + 1]!) : undefined}
        />
      ) : null}
      {modal === "nuevo" ? <FormularioRegistro objeto={objeto} app={app} abierto alCerrar={() => setModal(null)} /> : null}
      {modal && typeof modal === "object" ? (
        <FormularioRegistro objeto={objeto} app={app} abierto registro={modal.editar} alCerrar={() => setModal(null)} />
      ) : null}
      {modal === "importar" ? <ImportarCsv objeto={objeto} de={importarDe} alCerrar={() => setModal(null)} /> : null}
      {modal === "propietario" ? (
        <ModalCambiarPropietario objeto={objeto} ids={seleccion} alCerrar={() => setModal(null)} alTerminar={() => setSeleccion([])} />
      ) : null}
      {modal === "campana" ? (
        <ModalAgregarCampana objeto={objeto} ids={seleccion} alCerrar={() => setModal(null)} alTerminar={() => setSeleccion([])} />
      ) : null}
      {modal === "correo" ? (
        <ModalCorreoLista
          objeto={objeto === "correos-lista" ? "contactos" : objeto}
          ids={objeto === "correos-lista" ? [] : seleccion}
          alCerrar={() => setModal(null)}
          alTerminar={() => setSeleccion([])}
        />
      ) : null}
    </div>
  );
}
