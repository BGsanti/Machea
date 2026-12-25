import { sql } from "drizzle-orm";
import { bd } from "@/db/cliente";
import { empresaActual } from "@/db/empresa";
import { ZONA_HORARIA } from "../fechas";

/**
 * Qué trae cada canal y cada campaña: leads → calificados → citas → ventas, y lo que costó cada uno. Se cuenta por GRUPO de
 * llegada: los leads que entraron en el periodo y hasta dónde han llegado hoy. Así un canal no parece malo porque sus leads
 * de ayer todavía no agendan, ni bueno por las ventas de leads de hace un año.
 */
export interface Embudo {
  leads: number;
  calificados: number;
  citas: number;
  ventas: number;
  valorVentas: number;
  /** Lo invertido en el periodo, o null si no se ha anotado nada. */
  gasto: number | null;
}
export interface FilaCanal extends Embudo {
  canalId: string | null;
  clics: number;
}
export interface FilaCampana extends Embudo {
  canalId: string | null;
  campana: string;
  conjunto: string | null;
  anuncio: string | null;
  nivel: "campana" | "conjunto" | "anuncio";
}
export interface InformeCanales {
  dias: number;
  total: Embudo;
  sinIdentificar: number;
  /** Lo invertido entre las citas de los canales donde se invirtió. null si no hay inversión o todavía no hay citas. */
  costoPorCita: number | null;
  porCanal: FilaCanal[];
  campanas: FilaCampana[];
}

const n = (v: unknown) => Number(v ?? 0) || 0;
interface Cruda extends Record<string, unknown> {
  canal_id: string | null;
  campana: string | null;
  conjunto: string | null;
  anuncio: string | null;
  leads: string;
  calificados: string;
  citas: string;
  ventas: string;
  valor: string;
}

const sumar = (a: Embudo, f: Cruda) => {
  a.leads += n(f.leads);
  a.calificados += n(f.calificados);
  a.citas += n(f.citas);
  a.ventas += n(f.ventas);
  a.valorVentas += n(f.valor);
};
const vacio = (): Embudo => ({ leads: 0, calificados: 0, citas: 0, ventas: 0, valorVentas: 0, gasto: null });

export async function informeDeCanales(dias: number): Promise<InformeCanales> {
  const empresaId = await empresaActual();
  const db = await bd();
  const hoy = sql`(now() at time zone ${ZONA_HORARIA})::date`;
  const desde = sql`(${hoy} - (${dias - 1})::int)`;
  const [filas, clics, gastos] = await Promise.all([
    db.execute<Cruda>(sql`
      select l.canal_id, l.campana, l.conjunto, l.anuncio,
        count(*) as leads,
        count(*) filter (where l.estado = 'calificado' or l.convertido) as calificados,
        count(*) filter (where exists (
          select 1 from crm.eventos e where e.empresa_id = ${empresaId}
            and ((e.quien_objeto = 'candidatos' and e.quien_id = l.id) or (e.quien_objeto = 'contactos' and e.quien_id = l.contacto_convertido_id))
        )) as citas,
        count(o.id) as ventas,
        coalesce(sum(o.importe), 0) as valor
      from crm.candidatos l
      left join crm.oportunidades o on o.id = l.oportunidad_convertida_id and o.empresa_id = ${empresaId} and o.etapa = 'cerrada_ganada'
      where l.empresa_id = ${empresaId} and l.migrado_de is null and (l.creado_en at time zone ${ZONA_HORARIA})::date between ${desde} and ${hoy}
      group by 1, 2, 3, 4`),
    db.execute<{ canal_id: string; total: string }>(sql`
      select canal_id, sum(total) as total from crm.clics_canal where empresa_id = ${empresaId} and dia between ${desde} and ${hoy} group by 1`),
    // Una inversión de todo un mes cuenta en proporción a los días que caen en el periodo.
    db.execute<{ canal_id: string; campana: string | null; valor: string }>(sql`
      select canal_id, campana, sum(valor * (least(hasta, ${hoy}) - greatest(desde, ${desde}) + 1) / (hasta - desde + 1)) as valor
      from crm.gastos_canal where empresa_id = ${empresaId} and desde <= ${hoy} and hasta >= ${desde} group by 1, 2`),
  ]);

  const total = vacio();
  const canales = new Map<string | null, FilaCanal>();
  const canal = (id: string | null) => {
    let c = canales.get(id);
    if (!c) canales.set(id, (c = { canalId: id, clics: 0, ...vacio() }));
    return c;
  };
  const niveles = new Map<string, FilaCampana>();
  const nivel = (canalId: string | null, campana: string, conjunto: string | null, anuncio: string | null, cual: FilaCampana["nivel"]) => {
    const llave = JSON.stringify([canalId, campana, conjunto, anuncio, cual]);
    let f = niveles.get(llave);
    if (!f) niveles.set(llave, (f = { canalId, campana, conjunto, anuncio, nivel: cual, ...vacio() }));
    return f;
  };
  for (const f of filas.rows) {
    sumar(total, f);
    sumar(canal(f.canal_id), f);
    if (!f.campana) continue;
    sumar(nivel(f.canal_id, f.campana, null, null, "campana"), f);
    if (f.conjunto) sumar(nivel(f.canal_id, f.campana, f.conjunto, null, "conjunto"), f);
    if (f.anuncio) sumar(nivel(f.canal_id, f.campana, f.conjunto, f.anuncio, "anuncio"), f);
  }
  for (const c of clics.rows) canal(c.canal_id).clics = n(c.total);
  for (const g of gastos.rows) {
    const v = n(g.valor);
    total.gasto = (total.gasto ?? 0) + v;
    const c = canal(g.canal_id);
    c.gasto = (c.gasto ?? 0) + v;
    if (g.campana) {
      const f = nivel(g.canal_id, g.campana, null, null, "campana");
      f.gasto = (f.gasto ?? 0) + v;
    }
  }
  const porLeads = <T extends Embudo>(a: T, b: T) => b.leads - a.leads || b.citas - a.citas || (b.gasto ?? 0) - (a.gasto ?? 0);
  // Las citas que llegaron gratis no abaratan las pagadas: solo cuentan los canales con inversión anotada.
  const citasPagadas = [...canales.values()].filter((c) => c.gasto).reduce((s, c) => s + c.citas, 0);
  return {
    dias,
    total,
    sinIdentificar: canales.get(null)?.leads ?? 0,
    costoPorCita: total.gasto && citasPagadas ? total.gasto / citasPagadas : null,
    // Lo que no se sabe va al final: no es un canal con el que se pueda hacer algo.
    porCanal: [...canales.values()].sort((a, b) => Number(a.canalId === null) - Number(b.canalId === null) || porLeads(a, b)),
    campanas: [...niveles.values()].sort(porLeads),
  };
}
