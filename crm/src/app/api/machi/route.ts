import { usuarioActual } from "@/auth/sesion";
import { conEmpresa } from "@/db/contexto";
import { AvisoMachi, conversar } from "@/crm/machi/agente";
import { responderSinIA } from "@/crm/machi/atajos";
import { iaEncendida } from "@/crm/machi/ia";
import { esquemaPedido, type Evento } from "@/crm/machi/tipos";
import { cuerpoCorto, SIN_CACHE } from "@/crm/mcp/http";
import { origenPermitido } from "@/crm/quiz/http";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const no = (status: number, texto: string) => Response.json({ t: "error", texto } satisfies Evento, { status, headers: SIN_CACHE });

/** Una pregunta a Machi. Contesta por renglones de JSON: lo que va consultando y, al final, la respuesta. */
export async function POST(req: Request) {
  if (!origenPermitido(req)) return no(403, "Origen no permitido.");
  const u = await usuarioActual();
  if (!u) return no(401, "Tu sesión se cerró. Entra de nuevo.");
  const texto = await cuerpoCorto(req, 200_000);
  if (texto === null) return no(413, "La conversación está muy larga. Empieza una nueva.");
  let crudo: unknown;
  try {
    crudo = JSON.parse(texto);
  } catch {
    return no(400, "No entendí el mensaje.");
  }
  const p = esquemaPedido.safeParse(crudo);
  if (!p.success) return no(400, "Escribe una pregunta de hasta 1.000 letras.");

  const enc = new TextEncoder();
  const cuerpo = new ReadableStream<Uint8Array>({
    async start(c) {
      // Si la persona cierra el panel, el envío falla y no importa: lo gastado se anota igual.
      const mandar = (e: Evento) => {
        try {
          c.enqueue(enc.encode(`${JSON.stringify(e)}\n`));
        } catch {}
      };
      try {
        const r = iaEncendida() ? await conEmpresa(u.empresaId, () => conversar(p.data, u, (x) => mandar({ t: "paso", texto: x })), u) : responderSinIA(p.data.pregunta, u, p.data.boveda);
        mandar({ t: "respuesta", ...r });
      } catch (e) {
        if (!(e instanceof AvisoMachi)) console.error("[machi]", e instanceof Error ? e.message : e);
        mandar({ t: "error", texto: e instanceof AvisoMachi ? e.message : "Algo falló de nuestro lado. Intenta de nuevo." });
      }
      try {
        c.close();
      } catch {}
    },
  });
  return new Response(cuerpo, { headers: { ...SIN_CACHE, "Content-Type": "application/x-ndjson; charset=utf-8", "X-Accel-Buffering": "no" } });
}
