import { eq, sql } from "drizzle-orm";
import { bd } from "@/db/cliente";
import { configuracion } from "@/db/esquema";
import { empresaActual } from "@/db/empresa";
import { ZONA_HORARIA } from "../fechas";

/**
 * Qué trae cada canal, campaña y proyecto: leads → contactados → calificados → citas → ventas, y lo que costó cada uno. Se
 * cuenta por GRUPO de llegada: los leads que entraron en el periodo y hasta dónde han llegado hoy. Así un canal no parece malo
 * porque sus leads de ayer todavía no agendan, ni bueno por las ventas de leads de hace un año.
 */
export interface Embudo {
  leads: number;
  contactados: number;
  calificados: number;
  citas: number;
  ventas: number;
  valorVentas: number;
  /** Lo invertido en el periodo, o null si no se ha anotado ni importado nada. */
  gasto: number | null;
  /** La parte del gasto que trae impresiones y la que trae clics: lo anotado a mano no entra en el CPM ni en el CPC. */
  gastoImpresiones: number;
  gastoClics: number;
  impresiones: number | null;
  clicsAnuncio: number | null;
}
export interface FilaCanal extends Embudo {
  canalId: string | null;
  /** Clics en el enlace propio del canal (/r/…), no en el anuncio. */
  clics: number;
}
export interface FilaCampana extends Embudo {
  canalId: string | null;
  campana: string;
  conjunto: string | null;
  anuncio: string | null;
  nivel: "campana" | "conjunto" | "anuncio";
  /** Personas alcanzadas. Solo cuando sale de una sola fila de Meta: sumarlas contaría dos veces a la misma persona. */
  alcance: number | null;
}
export interface FilaProyecto {
  proyecto: string;
  leads: number;
  contactados: number;
  calificados: number;
  citas: number;
  ventas: number;
  /** La parte de la inversión que le toca según los interesados que trajo cada campaña (un estimado). null: nada pagado. */
  gasto: number | null;
  /** Los que llegaron por algo pagado: entre ellos se divide el gasto, para que los gratis no lo abaraten. */
  leadsPagados: number;
  calificadosPagados: number;
  citasPagadas: number;
}
export interface InformeCanales {
  dias: number;
  total: Embudo;
  /** Solo los canales con inversión: los resultados que llegaron gratis no abaratan lo pagado. */
  pagado: Embudo;
  sinIdentificar: number;
  /** Lo invertido entre las citas de los canales donde se invirtió. null si no hay inversión o todavía no hay citas. */
  costoPorCita: number | null;
  porCanal: FilaCanal[];
  campanas: FilaCampana[];
  porProyecto: FilaProyecto[];
  /** Qué parte de cada venta gana la empresa (%), para el retorno. null: no se ha dicho. */
  comision: number | null;
}

const n = (v: unknown) => Number(v ?? 0) || 0;

interface Nombrada extends Record<string, unknown> {
  canal_id: string | null;
  campana: string | null;
  conjunto: string | null;
  anuncio: string | null;
  campana_id: string | null;
  conjunto_id: string | null;
  anuncio_id: string | null;
}
interface Llegadas extends Nombrada {
  interes: string | null;
  leads: string;
  contactados: string;
  calificados: string;
  citas: string;
  ventas: string;
  valor: string;
}
interface Gasto extends Nombrada {
  valor: string;
  valor_impresiones: string | null;
  valor_clics: string | null;
  impresiones: string | null;
  clics: string | null;
  filas_csv: string;
  alcance: string | null;
}

const NIVELES = ["campana", "conjunto", "anuncio"] as const;

/**
 * La llave de cada fila en cada nivel. Manda el id de Meta (sobrevive a que renombren el anuncio); lo que llegó solo con el
 * nombre se une al id que tenga ese nombre, si es uno solo.
 */
function llavesDe(filas: Nombrada[]): Map<Nombrada, string[]> {
  const llaves = new Map(filas.map((f) => [f, [] as string[]]));
  const padres = new Map(filas.map((f) => [f, JSON.stringify(f.canal_id)]));
  for (const nivel of NIVELES) {
    const conId = new Map<string, Set<string>>();
    for (const f of filas) {
      const id = f[`${nivel}_id`];
      if (!id || !f[nivel]) continue;
      const k = JSON.stringify([padres.get(f), f[nivel]]);
      conId.set(k, (conId.get(k) ?? new Set()).add(id));
    }
    for (const f of filas) {
      const suyos = conId.get(JSON.stringify([padres.get(f), f[nivel]]));
      const llave = f[`${nivel}_id`] ?? (suyos?.size === 1 ? [...suyos][0]! : `nombre:${f[nivel] ?? ""}`);
      llaves.get(f)!.push(llave);
      padres.set(f, JSON.stringify([padres.get(f), llave]));
    }
  }
  return llaves;
}

const vacio = (): Embudo => ({ leads: 0, contactados: 0, calificados: 0, citas: 0, ventas: 0, valorVentas: 0, gasto: null, gastoImpresiones: 0, gastoClics: 0, impresiones: null, clicsAnuncio: null });

const sumarLlegadas = (a: Embudo, f: Llegadas) => {
  a.leads += n(f.leads);
  a.contactados += n(f.contactados);
  a.calificados += n(f.calificados);
  a.citas += n(f.citas);
  a.ventas += n(f.ventas);
  a.valorVentas += n(f.valor);
};
const sumarGasto = (a: Embudo, g: Gasto) => {
  a.gasto = (a.gasto ?? 0) + n(g.valor);
  a.gastoImpresiones += n(g.valor_impresiones);
  a.gastoClics += n(g.valor_clics);
  if (g.impresiones !== null) a.impresiones = (a.impresiones ?? 0) + Math.round(n(g.impresiones));
  if (g.clics !== null) a.clicsAnuncio = (a.clicsAnuncio ?? 0) + Math.round(n(g.clics));
};

/**
 * Lo que costó cada grupo de llegadas: la inversión de una campaña entre los leads que trajo, y la anotada sin campaña entre
 * todos los del canal. Lo gastado en campañas que no trajeron a nadie no se le carga a ningún proyecto.
 */
function costoDeCadaLlegada(llegadas: Llegadas[], gastos: Gasto[], llaves: Map<Nombrada, string[]>): Map<Llegadas, number> {
  const delCanal = (f: Nombrada) => JSON.stringify([f.canal_id, null]);
  const deLaCampana = (f: Nombrada) => (f.campana ? JSON.stringify([f.canal_id, llaves.get(f)![0]]) : delCanal(f));
  const invertido = new Map<string, number>();
  for (const g of gastos) invertido.set(deLaCampana(g), (invertido.get(deLaCampana(g)) ?? 0) + n(g.valor));
  const leads = new Map<string, number>();
  for (const f of llegadas) for (const k of new Set([delCanal(f), deLaCampana(f)])) leads.set(k, (leads.get(k) ?? 0) + n(f.leads));
  const porLead = (k: string) => (invertido.get(k) ?? 0) / (leads.get(k) || 1);
  return new Map(llegadas.map((f) => [f, n(f.leads) * [...new Set([delCanal(f), deLaCampana(f)])].reduce((suma, k) => suma + porLead(k), 0)]));
}

export async function informeDeCanales(dias: number): Promise<InformeCanales> {
  const empresaId = await empresaActual();
  const db = await bd();
  const hoy = sql`(now() at time zone ${ZONA_HORARIA})::date`;
  const desde = sql`(${hoy} - (${dias - 1})::int)`;
  const [llegadas, clics, gastos, [config]] = await Promise.all([
    // Los ids de Meta salen de la llegada que le puso la campaña al lead.
    db.execute<Llegadas>(sql`
      select l.canal_id, l.campana, l.conjunto, l.anuncio, t.campana_id, t.conjunto_id, t.anuncio_id,
        nullif(trim(l.interes), '') as interes,
        count(*) as leads,
        count(*) filter (where l.primer_contacto_en is not null) as contactados,
        count(*) filter (where l.estado = 'calificado' or l.convertido) as calificados,
        count(*) filter (where exists (
          select 1 from crm.eventos e where e.empresa_id = ${empresaId}
            and ((e.quien_objeto = 'candidatos' and e.quien_id = l.id) or (e.quien_objeto = 'contactos' and e.quien_id = l.contacto_convertido_id))
        )) as citas,
        count(o.id) as ventas,
        coalesce(sum(o.importe), 0) as valor
      from crm.candidatos l
      left join crm.oportunidades o on o.id = l.oportunidad_convertida_id and o.empresa_id = ${empresaId} and o.etapa = 'cerrada_ganada'
      left join lateral (
        select q.campana_externa_id as campana_id, q.conjunto_externo_id as conjunto_id, q.anuncio_externo_id as anuncio_id
        from crm.toques_lead q
        where q.empresa_id = ${empresaId} and q.candidato_id = l.id and q.campana is not distinct from l.campana
          and q.conjunto is not distinct from l.conjunto and q.anuncio is not distinct from l.anuncio
        order by q.creado_en limit 1
      ) t on true
      where l.empresa_id = ${empresaId} and l.migrado_de is null and (l.creado_en at time zone ${ZONA_HORARIA})::date between ${desde} and ${hoy}
      group by 1, 2, 3, 4, 5, 6, 7, 8`),
    db.execute<{ canal_id: string; total: string }>(sql`
      select canal_id, sum(total) as total from crm.clics_canal where empresa_id = ${empresaId} and dia between ${desde} and ${hoy} group by 1`),
    // Una inversión de todo un mes cuenta en proporción a los días que caen en el periodo. El nombre más reciente va primero.
    db.execute<Gasto>(sql`
      select canal_id, campana, conjunto, anuncio,
        campana_externa_id as campana_id, conjunto_externo_id as conjunto_id, anuncio_externo_id as anuncio_id,
        sum(valor * dentro / largo) as valor,
        sum(valor * dentro / largo) filter (where impresiones is not null) as valor_impresiones,
        sum(valor * dentro / largo) filter (where clics is not null) as valor_clics,
        sum(impresiones::numeric * dentro / largo) as impresiones,
        sum(clics::numeric * dentro / largo) as clics,
        count(*) filter (where origen = 'meta_csv') as filas_csv,
        max(alcance) filter (where dentro = largo) as alcance
      from (
        select *, (least(hasta, ${hoy}) - greatest(desde, ${desde}) + 1) as dentro, (hasta - desde + 1) as largo
        from crm.gastos_canal where empresa_id = ${empresaId} and desde <= ${hoy} and hasta >= ${desde}
      ) g
      group by 1, 2, 3, 4, 5, 6, 7
      order by max(hasta) desc`),
    db.select({ perfil: configuracion.perfil, comision: configuracion.comisionVentas }).from(configuracion).where(eq(configuracion.empresaId, empresaId)),
  ]);

  const total = vacio();
  const canales = new Map<string | null, FilaCanal>();
  const canal = (id: string | null) => {
    let c = canales.get(id);
    if (!c) canales.set(id, (c = { canalId: id, clics: 0, ...vacio() }));
    return c;
  };
  const llaves = llavesDe([...gastos.rows, ...llegadas.rows]);
  const niveles = new Map<string, FilaCampana>();
  const filasCsv = new Map<FilaCampana, number>();
  /** Las filas de campaña, conjunto y anuncio a las que pertenece algo (las que tenga nombre). */
  const nivelesDe = (f: Nombrada) => {
    const [campana, conjunto, anuncio] = llaves.get(f)!;
    if (!f.campana) return [];
    const uno = (cual: FilaCampana["nivel"], llave: unknown[], conjuntoNombre: string | null, anuncioNombre: string | null) => {
      const k = JSON.stringify([cual, f.canal_id, ...llave]);
      let fila = niveles.get(k);
      if (!fila) niveles.set(k, (fila = { canalId: f.canal_id, campana: f.campana!, conjunto: conjuntoNombre, anuncio: anuncioNombre, nivel: cual, alcance: null, ...vacio() }));
      return fila;
    };
    return [
      uno("campana", [campana], null, null),
      ...(f.conjunto ? [uno("conjunto", [campana, conjunto], f.conjunto, null)] : []),
      ...(f.anuncio ? [uno("anuncio", [campana, conjunto, anuncio], f.conjunto, f.anuncio)] : []),
    ];
  };

  // Primero la inversión: así cada campaña queda con el nombre que tiene hoy en Meta.
  for (const g of gastos.rows) {
    sumarGasto(total, g);
    sumarGasto(canal(g.canal_id), g);
    for (const fila of nivelesDe(g)) {
      sumarGasto(fila, g);
      if (!n(g.filas_csv)) continue;
      const antes = filasCsv.get(fila) ?? 0;
      filasCsv.set(fila, antes + n(g.filas_csv));
      fila.alcance = antes === 0 && n(g.filas_csv) === 1 && g.alcance !== null ? n(g.alcance) : null;
    }
  }
  const proyectos = new Map<string, FilaProyecto>();
  const costos = costoDeCadaLlegada(llegadas.rows, gastos.rows, llaves);
  for (const f of llegadas.rows) {
    sumarLlegadas(total, f);
    sumarLlegadas(canal(f.canal_id), f);
    for (const fila of nivelesDe(f)) sumarLlegadas(fila, f);
    if (!f.interes) continue;
    let p = proyectos.get(f.interes);
    if (!p) proyectos.set(f.interes, (p = { proyecto: f.interes, leads: 0, contactados: 0, calificados: 0, citas: 0, ventas: 0, gasto: null, leadsPagados: 0, calificadosPagados: 0, citasPagadas: 0 }));
    p.leads += n(f.leads);
    p.contactados += n(f.contactados);
    p.calificados += n(f.calificados);
    p.citas += n(f.citas);
    p.ventas += n(f.ventas);
    const costo = costos.get(f)!;
    if (!costo) continue;
    p.gasto = (p.gasto ?? 0) + costo;
    p.leadsPagados += n(f.leads);
    p.calificadosPagados += n(f.calificados);
    p.citasPagadas += n(f.citas);
  }
  for (const c of clics.rows) canal(c.canal_id).clics = n(c.total);

  const pagado = vacio();
  for (const c of canales.values()) {
    if (!c.gasto) continue;
    for (const k of ["leads", "contactados", "calificados", "citas", "ventas", "valorVentas", "gastoImpresiones", "gastoClics"] as const) pagado[k] += c[k];
    pagado.gasto = (pagado.gasto ?? 0) + c.gasto;
    if (c.impresiones !== null) pagado.impresiones = (pagado.impresiones ?? 0) + c.impresiones;
    if (c.clicsAnuncio !== null) pagado.clicsAnuncio = (pagado.clicsAnuncio ?? 0) + c.clicsAnuncio;
  }

  const porLeads = <T extends Embudo>(a: T, b: T) => b.leads - a.leads || b.citas - a.citas || (b.gasto ?? 0) - (a.gasto ?? 0);
  return {
    dias,
    total,
    pagado,
    sinIdentificar: canales.get(null)?.leads ?? 0,
    costoPorCita: pagado.gasto && pagado.citas ? pagado.gasto / pagado.citas : null,
    // Lo que no se sabe va al final: no es un canal con el que se pueda hacer algo.
    porCanal: [...canales.values()].sort((a, b) => Number(a.canalId === null) - Number(b.canalId === null) || porLeads(a, b)),
    campanas: [...niveles.values()].sort(porLeads),
    porProyecto: [...proyectos.values()].sort((a, b) => b.leads - a.leads || b.citas - a.citas).slice(0, 20),
    // Una constructora vende lo suyo: gana la venta entera. Una inmobiliaria gana una comisión, y tiene que decir cuál.
    comision: config?.comision ?? (config?.perfil === "constructora" ? 100 : null),
  };
}
