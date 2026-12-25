import { ErrorOAuth, raizDelRecurso } from "./oauth";

export const SIN_CACHE = { "Cache-Control": "no-store", Pragma: "no-cache" };

/** Los documentos de descubrimiento son públicos y no llevan nada de nadie. */
export const publico = (datos: unknown) => Response.json(datos, { headers: { "Cache-Control": "public, max-age=3600", "Access-Control-Allow-Origin": "*" } });

export const sinPermiso = (vencido: boolean) =>
  Response.json(
    { error: vencido ? "invalid_token" : "unauthorized", error_description: "Conecta Machea desde Claude para seguir." },
    { status: 401, headers: { ...SIN_CACHE, "WWW-Authenticate": `Bearer ${vencido ? 'error="invalid_token", ' : ""}resource_metadata="${raizDelRecurso()}", scope="leer escribir"` } },
  );

export function errorOAuth(e: unknown): Response {
  if (e instanceof ErrorOAuth) return Response.json({ error: e.codigo, error_description: e.message }, { status: e.estado, headers: SIN_CACHE });
  console.error("[mcp] oauth:", e instanceof Error ? e.message : e);
  return Response.json({ error: "server_error", error_description: "Algo falló de nuestro lado. Intenta de nuevo." }, { status: 500, headers: SIN_CACHE });
}

/** Lee el cuerpo con tope: estas rutas son públicas. */
export async function cuerpoCorto(req: Request, max: number): Promise<string | null> {
  if (Number(req.headers.get("content-length") ?? 0) > max) return null;
  const t = await req.text();
  return t.length > max ? null : t;
}
