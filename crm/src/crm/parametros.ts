import { campoDeFiltro } from "./objetos";
import type { Condicion, DefObjeto, OperadorCondicion } from "./tipos";

export type ParametrosUrl = Record<string, string | string[] | undefined>;

export interface EstadoLista {
  vista: string;
  q: string;
  orden?: string;
  direccion?: "asc" | "desc";
  pagina: number;
  filtros: Condicion[];
  modo: "tabla" | "kanban";
  graficos: boolean;
  filtrosAbiertos: boolean;
}

const operadoresFiltro: OperadorCondicion[] = ["en", "igual", "distinto", "contiene", "mayor", "menor", "vacio", "no_vacio", "verdadero", "falso"];

function uno(v: string | string[] | undefined): string | undefined {
  return Array.isArray(v) ? v[0] : v;
}

const PAGINA_MAXIMA = 100_000;

/** Una página entera entre 1 y un máximo sano: «Infinity» o un número de 20 cifras tumbaban la consulta. */
export function numeroDePagina(valor: string | undefined): number {
  const n = Math.trunc(Number(valor));
  return Number.isFinite(n) ? Math.min(Math.max(n, 1), PAGINA_MAXIMA) : 1;
}

export function leerEstadoLista(def: DefObjeto, p: ParametrosUrl): EstadoLista {
  const vista = uno(p.vista);
  let filtros: Condicion[] = [];
  const crudo = uno(p.f);
  if (crudo) {
    try {
      const lista = JSON.parse(crudo) as unknown;
      if (Array.isArray(lista)) {
        filtros = lista
          .filter(
            (c): c is Condicion & { valor?: unknown } =>
              typeof c === "object" &&
              c !== null &&
              typeof (c as Condicion).campo === "string" &&
              Boolean(campoDeFiltro(def, (c as Condicion).campo)) &&
              operadoresFiltro.includes((c as Condicion).operador),
          )
          .slice(0, 10)
          // La dirección la puede escribir cualquiera: el valor de un filtro siempre es un texto corto.
          // «en» lleva varios («Nuevo o Contactado»): una lista corta de textos cortos.
          .map(({ campo, operador, valor }) => operador === "en" ? { campo, operador, valor: (Array.isArray(valor) ? (valor as unknown[]) : []).filter((v): v is string => typeof v === "string").slice(0, 30).map((v) => v.slice(0, 200)) } : ({
            campo,
            operador,
            ...(typeof valor === "string" || typeof valor === "number" || typeof valor === "boolean" ? { valor: String(valor).slice(0, 200) } : {}),
          }))
          .filter((c) => c.operador !== "en" || (c.valor?.length ?? 0) > 0);
      }
    } catch {
      filtros = [];
    }
  }
  const direccion = uno(p.dir);
  return {
    vista: vista && def.vistas.some((v) => v.id === vista) ? vista : def.vistaPorDefecto,
    q: (uno(p.q) ?? "").slice(0, 100),
    orden: uno(p.orden),
    direccion: direccion === "desc" ? "desc" : direccion === "asc" ? "asc" : undefined,
    pagina: numeroDePagina(uno(p.pagina)),
    filtros,
    modo: uno(p.modo) === "kanban" && def.campoKanban ? "kanban" : "tabla",
    graficos: uno(p.graficos) === "1",
    filtrosAbiertos: uno(p.filtros) === "1",
  };
}

/** Construye la URL de la lista cambiando solo algunos parámetros. */
export function urlLista(base: string, estado: EstadoLista, cambios: Partial<Record<string, string | null>>): string {
  const valores: Record<string, string | null> = {
    vista: estado.vista,
    q: estado.q || null,
    orden: estado.orden ?? null,
    dir: estado.direccion ?? null,
    pagina: estado.pagina > 1 ? String(estado.pagina) : null,
    f: estado.filtros.length ? JSON.stringify(estado.filtros) : null,
    modo: estado.modo === "kanban" ? "kanban" : null,
    graficos: estado.graficos ? "1" : null,
    filtros: estado.filtrosAbiertos ? "1" : null,
    ...cambios,
  };
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(valores)) if (v) qs.set(k, v);
  const s = qs.toString();
  return s ? `${base}?${s}` : base;
}
