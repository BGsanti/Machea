import { cuerpoCorto, SIN_CACHE, sinPermiso } from "@/crm/mcp/http";
import { sesionDelToken } from "@/crm/mcp/oauth";
import { atender, VERSIONES } from "@/crm/mcp/servidor";
import { origenPermitido } from "@/crm/quiz/http";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

const DE_CLAUDE = new Set(["https://claude.ai", "https://claude.com"]);
const fallo = (status: number, code: number, message: string) => Response.json({ jsonrpc: "2.0", id: null, error: { code, message } }, { status, headers: SIN_CACHE });

/** El CRM como conector de Claude: la persona pega esta dirección, inicia sesión y listo. */
export async function POST(req: Request) {
  if (!origenPermitido(req) && !DE_CLAUDE.has(req.headers.get("origin") ?? "")) return fallo(403, -32600, "Origen no permitido.");
  const sesion = await sesionDelToken(req.headers.get("authorization"));
  if (!sesion) return sinPermiso(req.headers.has("authorization"));
  const version = req.headers.get("mcp-protocol-version");
  if (version && !VERSIONES.includes(version)) return fallo(400, -32600, "Versión del protocolo no soportada.");
  const texto = await cuerpoCorto(req, 100_000);
  if (texto === null) return fallo(413, -32600, "El mensaje es demasiado grande.");
  let cuerpo: unknown;
  try {
    cuerpo = JSON.parse(texto);
  } catch {
    return fallo(400, -32700, "El mensaje no es JSON.");
  }
  // La versión 2025-03-26 todavía permite varios mensajes en uno.
  if (Array.isArray(cuerpo)) {
    if (!cuerpo.length || cuerpo.length > 10) return fallo(400, -32600, "Manda entre 1 y 10 mensajes.");
    const respuestas = [];
    for (const m of cuerpo) respuestas.push(await atender(m, sesion));
    const conRespuesta = respuestas.filter(Boolean);
    return conRespuesta.length ? Response.json(conRespuesta, { headers: SIN_CACHE }) : new Response(null, { status: 202 });
  }
  const r = await atender(cuerpo, sesion);
  return r ? Response.json(r, { headers: SIN_CACHE }) : new Response(null, { status: 202 });
}

/** No hay mensajes del servidor hacia el cliente ni sesiones que cerrar. */
const noHay = () => new Response(null, { status: 405, headers: { Allow: "POST" } });
export { noHay as DELETE, noHay as GET };
