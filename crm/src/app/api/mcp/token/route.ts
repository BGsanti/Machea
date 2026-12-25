import { cuerpoCorto, errorOAuth, SIN_CACHE } from "@/crm/mcp/http";
import { canjear, ErrorOAuth } from "@/crm/mcp/oauth";

export const dynamic = "force-dynamic";

/** Cambia el código (o el token de renovar) por tokens. Form-urlencoded, como manda OAuth. */
export async function POST(req: Request) {
  try {
    const texto = await cuerpoCorto(req, 20_000);
    if (texto === null) throw new ErrorOAuth("invalid_request", "El pedido es demasiado grande.", 413);
    return Response.json(await canjear(new URLSearchParams(texto)), { headers: SIN_CACHE });
  } catch (e) {
    return errorOAuth(e);
  }
}
