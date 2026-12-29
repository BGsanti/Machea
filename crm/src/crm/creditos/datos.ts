import { eq, sql, type SQL } from "drizzle-orm";
import { bd } from "@/db/cliente";
import { empresaActual } from "@/db/empresa";
import { consumosCredito, empresas } from "@/db/esquema";
import { ZONA_HORARIA, fechaLocal } from "../fechas";
import { esPlan, evaluarSaldo, tarifaDe, topeDe, type Saldo, type Tipo } from "./tarifas";

// Cuántos créditos gastó cada empresa. Las llamadas, los WhatsApp y las automatizaciones se cuentan de donde ya quedan
// guardados; lo demás, de crm.consumos_credito. No lleva "use server": se llama desde las páginas del servidor.

/** Qué pasó con la llamada, con las razones de Dapta: en «resultado» viene en disconnection_reason y en captación, en motivo_corte. */
const CLASE = sql`case
  when razon in ('dial_failed', 'failed', 'invalid_destination', 'telephony_provider_permission_denied', 'error_no_audio_received') then 'fallida'
  when razon in ('voicemail_reached', 'machine_detected') then 'buzon'
  when razon in ('dial_no_answer', 'no_answer', 'dial_busy', 'busy') then 'sin_respuesta'
  when dur > 0 then 'contestada'
  when sin_contacto then 'sin_respuesta'
  else 'fallida' end`;

const llamadasBase = (filtro: SQL) => sql`
  select empresa_id, origen_id, creado_en, (creado_en at time zone ${ZONA_HORARIA})::date::text as dia,
    coalesce(datos ->> 'disconnection_reason', datos ->> 'motivo_corte', '') as razon,
    case when datos ->> 'duracion_ms' ~ '^[0-9]{1,9}$' then (datos ->> 'duracion_ms')::bigint else 0 end as dur,
    datos ->> 'sin_contacto' = 'true' as sin_contacto,
    datos ->> 'whatsapp_enviado_en' is not null as wa,
    coalesce(nullif(trim(concat_ws(' ', datos ->> 'nombre', datos ->> 'apellido')), ''), datos ->> 'empresa') as quien
  from crm.bandeja_leads
  where origen in ('resultado', 'llamada_captacion') and ${filtro}`;

/** Primer día del mes de `hoy` y del siguiente, AAAA-MM-DD en la zona del negocio. */
export function limitesDelMes(hoy: Date): { desde: string; hasta: string; dia: number; dias: number } {
  const f = fechaLocal(hoy);
  const [a, m] = [Number(f.slice(0, 4)), Number(f.slice(5, 7))];
  const hasta = m === 12 ? `${a + 1}-01-01` : `${a}-${String(m + 1).padStart(2, "0")}-01`;
  return { desde: `${f.slice(0, 8)}01`, hasta, dia: Number(f.slice(8, 10)), dias: new Date(Date.UTC(a, m, 0)).getUTCDate() };
}
const enRango = (desde: string, hasta: string) =>
  sql`creado_en >= (${desde}::date)::timestamp at time zone ${ZONA_HORARIA} and creado_en < (${hasta}::date)::timestamp at time zone ${ZONA_HORARIA}`;

export interface Renglon {
  empresaId: string;
  dia: string;
  tipo: Tipo;
  /** Minutos en las llamadas contestadas; en lo demás, cuántos. */
  cantidad: number;
  /** Cuántas llamadas o mensajes fueron. */
  veces: number;
  creditos: number;
}

/** Lo gastado por empresa, día y tipo. Sin `empresaId` trae las de TODAS las empresas: solo para el panel de Machea. */
async function renglones(desde: string, hasta: string, empresaId?: string): Promise<Renglon[]> {
  const db = await bd();
  const filtro = empresaId ? sql`empresa_id = ${empresaId} and ${enRango(desde, hasta)}` : enRango(desde, hasta);
  const [llamadas, otros, flujos] = await Promise.all([
    db.execute<{ empresa_id: string; dia: string; clase: string; veces: string; minutos: string; wa: string }>(sql`
      select empresa_id, dia, ${CLASE} as clase, count(*) as veces, sum(ceil(dur / 60000.0)) as minutos, count(*) filter (where wa) as wa
      from (${llamadasBase(filtro)}) x group by 1, 2, 3`),
    db.execute<{ empresa_id: string; dia: string; tipo: Tipo; veces: string; creditos: string }>(sql`
      select empresa_id, (creado_en at time zone ${ZONA_HORARIA})::date::text as dia, tipo, count(*) as veces, sum(creditos) as creditos
      from crm.consumos_credito where ${filtro} group by 1, 2, 3`),
    db.execute<{ empresa_id: string; dia: string; veces: string }>(sql`
      select empresa_id, (creado_en at time zone ${ZONA_HORARIA})::date::text as dia, count(*) as veces
      from crm.ejecuciones_flujo where estado = 'completada' and ${filtro} group by 1, 2`),
  ]);
  const salida: Renglon[] = [];
  for (const f of llamadas.rows) {
    const t = tarifaDe(f.dia);
    const [veces, minutos, wa] = [Number(f.veces), Number(f.minutos), Number(f.wa)];
    const base = { empresaId: f.empresa_id, dia: f.dia };
    if (f.clase === "contestada") salida.push({ ...base, tipo: "llamada", cantidad: minutos, veces, creditos: minutos * t.minuto });
    else if (f.clase !== "fallida") salida.push({ ...base, tipo: "sin_contacto", cantidad: veces, veces, creditos: veces * (f.clase === "buzon" ? t.buzon : t.sinRespuesta) });
    if (wa) salida.push({ ...base, tipo: "whatsapp", cantidad: wa, veces: wa, creditos: wa * t.whatsapp });
  }
  for (const f of otros.rows) salida.push({ empresaId: f.empresa_id, dia: f.dia, tipo: f.tipo, cantidad: Number(f.veces), veces: Number(f.veces), creditos: Number(f.creditos) });
  for (const f of flujos.rows) salida.push({ empresaId: f.empresa_id, dia: f.dia, tipo: "automatizacion", cantidad: Number(f.veces), veces: Number(f.veces), creditos: Number(f.veces) * tarifaDe(f.dia).automatizacion });
  return salida;
}

export interface ConsumoEmpresa {
  desde: string;
  dias: number;
  plan: string | null;
  saldo: Saldo;
  porTipo: Partial<Record<Tipo, { cantidad: number; veces: number; creditos: number }>>;
  /** Créditos de cada día del mes, del 1 al último. */
  porDia: number[];
}

function armar(filas: Renglon[], empresa: { plan: string | null; creditosMes: number | null }, hoy: Date, mesEnCurso: boolean): ConsumoEmpresa {
  const { desde, dia, dias } = limitesDelMes(hoy);
  const porTipo: ConsumoEmpresa["porTipo"] = {};
  const porDia = Array.from({ length: dias }, () => 0);
  let usados = 0;
  for (const f of filas) {
    const t = (porTipo[f.tipo] ??= { cantidad: 0, veces: 0, creditos: 0 });
    t.cantidad += f.cantidad;
    t.veces += f.veces;
    t.creditos += f.creditos;
    porDia[Number(f.dia.slice(8, 10)) - 1]! += f.creditos;
    usados += f.creditos;
  }
  return { desde, dias, plan: esPlan(empresa.plan) ? empresa.plan : null, saldo: evaluarSaldo(usados, topeDe(empresa), mesEnCurso ? dia : dias, dias), porTipo, porDia };
}

/** El consumo de la empresa de la sesión en el mes de `mes` (por defecto, el actual). */
export async function consumoDeCreditos(mes: Date = new Date(), ahora: Date = new Date()): Promise<ConsumoEmpresa> {
  const empresaId = await empresaActual();
  const { desde, hasta } = limitesDelMes(mes);
  const db = await bd();
  const [filas, [e]] = await Promise.all([
    renglones(desde, hasta, empresaId),
    db.select({ plan: empresas.plan, creditosMes: empresas.creditosMes }).from(empresas).where(eq(empresas.id, empresaId)),
  ]);
  return armar(filas, e ?? { plan: null, creditosMes: null }, mes, limitesDelMes(ahora).desde === desde);
}

export interface Movimiento {
  id: string;
  cuando: Date;
  tipo: Tipo;
  que: string;
  creditos: number;
}

/** Lo último que gastó créditos, uno por uno. Las automatizaciones van solo en el total: son muchas y de un crédito. */
export async function movimientos(mes: Date = new Date(), limite = 60): Promise<Movimiento[]> {
  const empresaId = await empresaActual();
  const { desde, hasta } = limitesDelMes(mes);
  const db = await bd();
  const filtro = sql`empresa_id = ${empresaId} and ${enRango(desde, hasta)}`;
  const [llamadas, otros] = await Promise.all([
    db.execute<{ origen_id: string; creado_en: Date | string; dia: string; clase: string; dur: string; wa: boolean; quien: string | null }>(sql`
      select origen_id, creado_en, dia, ${CLASE} as clase, dur, wa, quien from (${llamadasBase(filtro)}) x order by creado_en desc limit ${limite}`),
    db.execute<{ id: string; creado_en: Date | string; tipo: Tipo; creditos: number; detalle: string | null }>(sql`
      select id, creado_en, tipo, creditos, detalle from crm.consumos_credito where ${filtro} order by creado_en desc limit ${limite}`),
  ]);
  const salida: Movimiento[] = [];
  for (const f of llamadas.rows) {
    const t = tarifaDe(f.dia);
    const cuando = new Date(f.creado_en);
    const quien = f.quien ? ` a ${f.quien}` : "";
    const min = Math.ceil(Number(f.dur) / 60_000);
    if (f.clase === "contestada") salida.push({ id: `${f.origen_id}-l`, cuando, tipo: "llamada", que: `Llamada${quien} · ${min} min`, creditos: min * t.minuto });
    else if (f.clase === "buzon") salida.push({ id: `${f.origen_id}-l`, cuando, tipo: "sin_contacto", que: `Llamada${quien} · buzón de voz`, creditos: t.buzon });
    else if (f.clase === "sin_respuesta") salida.push({ id: `${f.origen_id}-l`, cuando, tipo: "sin_contacto", que: `Llamada${quien} · no contestó`, creditos: t.sinRespuesta });
    else salida.push({ id: `${f.origen_id}-l`, cuando, tipo: "sin_contacto", que: `Llamada${quien} · no salió`, creditos: 0 });
    if (f.wa) salida.push({ id: `${f.origen_id}-w`, cuando, tipo: "whatsapp", que: `WhatsApp de seguimiento${quien}`, creditos: t.whatsapp });
  }
  for (const f of otros.rows) salida.push({ id: f.id, cuando: new Date(f.creado_en), tipo: f.tipo, que: f.detalle ?? "Respuesta de la IA", creditos: f.creditos });
  return salida.sort((a, b) => b.cuando.getTime() - a.cuando.getTime()).slice(0, limite);
}

/** Anota un gasto de la empresa actual. Con la misma referencia no cobra dos veces. Devuelve si lo anotó. */
export async function anotarConsumo(c: { tipo: "ia"; referencia: string; creditos: number; detalle?: string; usuarioId?: string }): Promise<boolean> {
  if (!Number.isInteger(c.creditos) || c.creditos < 0) throw new Error("Los créditos deben ser un entero positivo.");
  const db = await bd();
  const r = await db
    .insert(consumosCredito)
    .values({ ...c, empresaId: await empresaActual() })
    .onConflictDoNothing()
    .returning({ id: consumosCredito.id });
  return r.length > 0;
}

export interface ClienteConsumo extends ConsumoEmpresa {
  id: string;
  nombre: string;
  creditosMes: number | null;
  enPrueba: boolean;
}

/** Todas las empresas y lo que gastaron. SOLO para el panel de Machea: quien la llame debe pasar antes por `exigirMachea`. */
export async function consumoDeTodas(mes: Date = new Date(), ahora: Date = new Date()): Promise<ClienteConsumo[]> {
  const { desde, hasta } = limitesDelMes(mes);
  const db = await bd();
  const [filas, lista] = await Promise.all([renglones(desde, hasta), db.select().from(empresas)]);
  const por = Map.groupBy(filas, (f) => f.empresaId);
  const actual = limitesDelMes(ahora).desde === desde;
  return lista
    .map((e) => ({ id: e.id, nombre: e.nombre, creditosMes: e.creditosMes, enPrueba: e.pruebaLeadsMax !== null || e.pruebaVenceEn !== null, ...armar(por.get(e.id) ?? [], e, mes, actual) }))
    .sort((a, b) => b.saldo.usados - a.saldo.usados || a.nombre.localeCompare(b.nombre, "es"));
}
