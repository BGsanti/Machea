import { cuerpoCorto, errorOAuth, SIN_CACHE } from "@/crm/mcp/http";
import { ErrorOAuth, registrarCliente } from "@/crm/mcp/oauth";

export const dynamic = "force-dynamic";

/** Registro automático del cliente (RFC 7591). No guarda nada: el client_id va firmado. */
export async function POST(req: Request) {
  try {
    const texto = await cuerpoCorto(req, 10_000);
    let cuerpo: unknown = null;
    try {
      cuerpo = JSON.parse(texto ?? "");
    } catch {
      throw new ErrorOAuth("invalid_client_metadata", "El registro no es JSON.");
    }
    return Response.json(registrarCliente(cuerpo), { status: 201, headers: SIN_CACHE });
  } catch (e) {
    return errorOAuth(e);
  }
}
