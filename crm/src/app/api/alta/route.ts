import { createHash, timingSafeEqual } from "node:crypto";
import { esEstado, esPaso } from "@/crm/alta/pasos";
import { cambiarPasoDeEmpresa } from "@/crm/servidor/alta-bd";

export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const huella = (s: string) => createHash("sha256").update(s).digest();

/**
 * Machea cambia un paso del alta de una empresa (agentes creados, número verificado, WhatsApp conectado, plantillas
 * aprobadas). Lo llama quien hace el paso a mano (curl) o, más adelante, el backend al terminar de crear los agentes.
 *
 * Cabecera `x-machea-secreto`: el mismo AGENTES_CRM_SECRET que usa el backend de Render (24+ caracteres). Sin él, 503.
 * Cuerpo: { empresaId, paso: agentes|numero|whatsapp|plantillas, estado: pendiente|cliente|revision|listo|error, nota? }
 */
export async function POST(req: Request) {
  const cabeceras = { "Cache-Control": "no-store" };
  const secreto = (process.env.AGENTES_CRM_SECRET ?? "").trim();
  if (secreto.length < 24) return Response.json({ ok: false, error: "AGENTES_CRM_SECRET no está configurada" }, { status: 503, headers: cabeceras });
  const dado = (req.headers.get("x-machea-secreto") ?? "").trim();
  if (!timingSafeEqual(huella(dado), huella(secreto))) return Response.json({ ok: false }, { status: 401, headers: cabeceras });

  let cuerpo: unknown;
  try {
    cuerpo = await req.json();
  } catch {
    return Response.json({ ok: false, error: "Cuerpo inválido" }, { status: 422, headers: cabeceras });
  }
  const { empresaId, paso, estado, nota } = (cuerpo ?? {}) as Record<string, unknown>;
  if (typeof empresaId !== "string" || !UUID.test(empresaId) || !esPaso(paso) || !esEstado(estado) || (nota !== undefined && typeof nota !== "string")) {
    return Response.json({ ok: false, error: "empresaId, paso o estado inválidos" }, { status: 422, headers: cabeceras });
  }
  const hecho = await cambiarPasoDeEmpresa(empresaId, paso, estado, nota);
  if (!hecho) return Response.json({ ok: false, error: "No existe esa empresa" }, { status: 404, headers: cabeceras });
  return Response.json({ ok: true }, { headers: cabeceras });
}
