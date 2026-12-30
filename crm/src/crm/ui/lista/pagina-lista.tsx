import { notFound, redirect } from "next/navigation";
import { puede, soloVeLoSuyo } from "@/auth/permisos";
import { usuarioActual } from "@/auth/sesion";
import { campoDe, obtenerObjeto } from "../../objetos";
import { leerEstadoLista, urlLista, type ParametrosUrl } from "../../parametros";
import { perfilDe } from "../../perfiles";
import { NINGUNO } from "../../seguimiento";
import { obtenerConfiguracion } from "../../servidor/consultas";
import { agruparPor, listar, nombresDeIds, type Grupo } from "../../servidor/repositorio";
import { contarVistas } from "../../servidor/calificacion-datos";
import { proximosPasos } from "../../servidor/seguimiento-datos";
import { etiquetaOpcion } from "../../formato";
import type { ColumnaKanban } from "./kanban";
import { ListaInteractiva } from "./lista-interactiva";

/** Tarjetas que se cargan por columna del tablero; el resto se abre en la tabla, ya filtrada. */
const POR_COLUMNA = 25;
/** Las vistas de todos los días van a la vista, no dentro de un menú. */
const VISTAS_LEADS = ["abiertos", "para_hoy", "por_calificar", "calientes", "calificados", "sin_paso", "mios"];

export async function PaginaLista({
  app,
  objeto,
  parametros,
  usuarioId,
}: {
  app: string;
  objeto: string;
  parametros: ParametrosUrl;
  usuarioId: string;
}) {
  const def = obtenerObjeto(objeto);
  if (!def || objeto === "usuarios") notFound();
  const estado = leerEstadoLista(def, parametros);
  const opciones = {
    vista: estado.vista,
    q: estado.q,
    orden: estado.orden,
    direccion: estado.direccion,
    pagina: estado.pagina,
    filtros: estado.filtros,
    usuarioId,
    porPagina: 50,
  };
  const [datos, config, usuario] = await Promise.all([listar(objeto, opciones), obtenerConfiguracion(), usuarioActual()]);

  const base = `/${app}/o/${objeto}`;
  // Una página que ya no existe (se borraron registros o la dirección es vieja): se abre la última, no una lista vacía.
  const ultima = Math.max(1, Math.ceil(datos.total / datos.porPagina));
  if (estado.modo === "tabla" && estado.pagina > ultima) redirect(urlLista(base, estado, { pagina: ultima > 1 ? String(ultima) : null }));

  // El tablero carga las primeras de cada columna y cuenta todas en la base: con 3.000 leads, los totales siguen siendo ciertos.
  let filas = datos.filas;
  let columnasKanban: ColumnaKanban[] = [];
  const campoTablero = estado.modo === "kanban" && def.campoKanban ? campoDe(def, def.campoKanban) : undefined;
  if (campoTablero?.opciones) {
    const deColumna = (valor: string) => [...estado.filtros, { campo: campoTablero.nombre, operador: "igual" as const, valor }];
    const [porColumna, grupos] = await Promise.all([
      Promise.all(campoTablero.opciones.map((o) => listar(objeto, { ...opciones, pagina: 1, porPagina: POR_COLUMNA, filtros: deColumna(o.valor) }))),
      agruparPor(objeto, campoTablero.nombre, opciones, def.campoSumaKanban),
    ]);
    filas = porColumna.flatMap((c) => c.filas);
    columnasKanban = campoTablero.opciones.map((o) => {
      const g = grupos.find((x) => x.valor === o.valor);
      return { valor: o.valor, total: g?.total ?? 0, suma: g?.suma ?? 0, href: urlLista(base, estado, { modo: null, pagina: null, f: JSON.stringify(deColumna(o.valor)) }) };
    });
  }

  // Los filtros por persona o registro guardan un id: aquí se busca el nombre para mostrarlo.
  const nombresFiltros: Record<string, string> = {};
  for (const f of estado.filtros) {
    const destino = campoDe(def, f.campo)?.objetoDestino;
    const ids = destino ? [f.valor ?? []].flat().filter((v) => v !== NINGUNO) : [];
    if (!destino || !ids.length) continue;
    const nombres = await nombresDeIds(destino, ids).catch(() => null);
    for (const id of ids) nombresFiltros[id] = nombres?.get(id) ?? "(ya no existe)";
  }

  const campoGrafico = def.campoKanban ?? def.columnas.find((c) => campoDe(def, c)?.tipo === "lista");
  let grafico: { campo: string; etiqueta: string; grupos: { etiqueta: string; total: number; suma: number }[] } | null = null;
  if (estado.graficos && campoGrafico) {
    const campo = campoDe(def, campoGrafico)!;
    const grupos: Grupo[] = await agruparPor(objeto, campoGrafico, opciones, def.campoSumaKanban);
    // En el orden del proceso (Nuevo, Contactado...), no por alfabeto.
    const orden = campo.opciones?.map((o) => o.valor) ?? [];
    const puesto = (g: Grupo) => orden.indexOf(g.valor ?? "") + 1 || 999;
    grafico = {
      campo: campoGrafico,
      etiqueta: campo.etiqueta,
      grupos: grupos.toSorted((a, b) => puesto(a) - puesto(b)).map((g) => ({ etiqueta: etiquetaOpcion(campo, g.valor) || "(vacío)", total: g.total, suma: g.suma })),
    };
  }

  // En leads, cada pestaña lleva su número y cada lead dice qué sigue con él.
  const esLeads = objeto === "candidatos";
  const vistasRapidas = esLeads ? VISTAS_LEADS.filter((v) => v !== "mios" || !soloVeLoSuyo(usuario?.rol)) : [];
  const [cuentas, pasos] = await Promise.all([
    esLeads ? contarVistas(objeto, vistasRapidas, usuarioId) : {},
    esLeads ? proximosPasos(filas.map((f) => f.id)) : {},
  ]);

  return (
    <ListaInteractiva
      vistasRapidas={vistasRapidas}
      cuentas={cuentas}
      pasos={pasos}
      ahora={new Date().toISOString()}
      objeto={objeto}
      app={app}
      estado={estado}
      filas={filas}
      columnasKanban={columnasKanban}
      nombresFiltros={nombresFiltros}
      total={datos.total}
      porPagina={datos.porPagina}
      ordenActual={datos.orden}
      direccionActual={datos.direccion}
      moneda={config.moneda}
      grafico={grafico}
      campoGrafico={campoGrafico ?? null}
      columnas={objeto === "candidatos" ? perfilDe(config.perfil).leads.columnas : undefined}
      soloLoSuyo={soloVeLoSuyo(usuario?.rol)}
      abrirNuevo={(parametros.nuevo === "1" || parametros.nuevo === "completo") && Boolean(def.acciones.nuevo) && puede(usuario?.rol, "escribir") ? (esLeads && parametros.nuevo === "1" ? "rapido" : "completo") : null}
      importarDe={typeof parametros.de === "string" ? parametros.de.slice(0, 40) : undefined}
      abrirImportar={parametros.importar === "1" && Boolean(def.acciones.importar) && puede(usuario?.rol, "importar")}
      permisos={{ eliminar: puede(usuario?.rol, "eliminar"), repartir: puede(usuario?.rol, "repartir"), importar: puede(usuario?.rol, "importar"), escribir: puede(usuario?.rol, "escribir") }}
    />
  );
}
