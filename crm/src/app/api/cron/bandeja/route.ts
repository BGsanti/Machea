import { timingSafeEqual } from "node:crypto";
import { sql } from "drizzle-orm";
import { bd } from "@/db/cliente";
import { correrDiarias } from "@/crm/automatizaciones/diario";
import { MAX_INTENTOS } from "@/crm/servidor/atascados";
import { procesarBandeja } from "@/crm/servidor/ingesta";
import { sincronizarPendientes } from "@/crm/conexiones/sincronizar";
import { procesarLeads } from "@/crm/facebook/datos";
import { limpiarMcp } from "@/crm/mcp/oauth";
import { reintentarPendientes } from "@/crm/meta/eventos";
import { usuarioSistema } from "@/crm/servidor/reparto";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const igual = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

/**
 * Procesa la bandeja de leads de todas las empresas sin esperar a que alguien abra el CRM. Sin esto, un lead que llega
 * de noche no entra (ni se le asigna asesor, ni cuenta para el reloj de respuesta) hasta que alguien entra.
 *
 * Lo llama un cron externo cada ~5 minutos (cron-job.org, como el de Camila), con la cabecera
 * `Authorization: Bearer <CRON_SECRET>`. CRON_SECRET va en Vercel (proyecto del CRM), 24+ caracteres. Sin ella la ruta
 * no hace nada. No se usa el cron de Vercel: uno cada pocos minutos exige el plan Pro.
 */
export async function POST(req: Request) {
  const clave = process.env.CRON_SECRET;
  const cabeceras = { "Cache-Control": "no-store" };
  if (!clave || clave.length < 24) return Response.json({ ok: false, error: "CRON_SECRET no está configurada" }, { status: 503, headers: cabeceras });
  if (!igual(req.headers.get("authorization") ?? "", `Bearer ${clave}`)) return Response.json({ ok: false }, { status: 401, headers: cabeceras });

  const db = await bd();
  const empresas = await db.execute<{ empresa_id: string }>(sql`
    select distinct empresa_id from crm.bandeja_leads where procesado_en is null and intentos < ${MAX_INTENTOS}`);
  let procesadas = 0;
  let conError = 0;
  for (const { empresa_id } of empresas.rows) {
    try {
      procesadas += await procesarBandeja(await usuarioSistema(empresa_id));
    } catch (e) {
      // Una empresa con problemas (por ejemplo, sin dueño) no detiene a las demás.
      conError++;
      console.error("[crm] cron de la bandeja:", e);
    }
  }
  // Los avisos que Meta no recibió. Su falla no puede tapar que los leads sí entraron.
  const meta = await reintentarPendientes().catch((e) => {
    console.error("[meta] no se pudieron reintentar los envíos:", e instanceof Error ? e.message : e);
    return null;
  });
  const aparte = <T,>(que: string, p: Promise<T>) =>
    p.catch((e) => {
      console.error(`[conexiones] cron ${que}:`, e instanceof Error ? e.message : e);
      return null;
    });
  // Lo que corre una vez al día por empresa: reactivar leads fríos y el resumen de la mañana.
  const diarias = await correrDiarias().catch((e) => {
    console.error("[crm] cron lo diario:", e instanceof Error ? e.message : e);
    return null;
  });
  // Leads de Facebook que quedaron esperando y contactos nuevos de los CRMs conectados. A la vez: son servicios distintos.
  const [facebook, crms] = await Promise.all([aparte("facebook", procesarLeads()), aparte("crms", sincronizarPendientes()), aparte("limpieza", limpiarMcp())]);
  return Response.json({ ok: true, empresas: empresas.rows.length, procesadas, conError, meta, diarias, facebook, crms }, { headers: cabeceras });
}
