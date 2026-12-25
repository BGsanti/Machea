import { timingSafeEqual } from "node:crypto";
import { after } from "next/server";
import { anotarAviso, procesarLeads } from "@/crm/facebook/datos";
import { appDeFacebook, firmaDeMeta } from "@/crm/facebook/graph";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const igual = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

/** Meta comprueba la dirección una vez, al configurarla en la app. */
export function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const clave = process.env.META_WEBHOOK_VERIFY_TOKEN ?? "";
  const reto = q.get("hub.challenge") ?? "";
  if (clave.length < 16 || q.get("hub.mode") !== "subscribe" || !igual(q.get("hub.verify_token") ?? "", clave) || !/^\w{1,100}$/.test(reto)) return new Response(null, { status: 403 });
  return new Response(reto, { headers: { "Content-Type": "text/plain" } });
}

/** Un lead nuevo en un formulario instantáneo. Se anota y se contesta de una vez; el lead se busca después de responder. */
export async function POST(req: Request) {
  const app = appDeFacebook();
  if (!app) return new Response(null, { status: 503 });
  const cuerpo = await req.text();
  if (cuerpo.length > 1_000_000) return new Response(null, { status: 413 });
  if (!firmaDeMeta(app, cuerpo, req.headers.get("x-hub-signature-256"))) return new Response(null, { status: 401 });
  let datos: unknown;
  try {
    datos = JSON.parse(cuerpo);
  } catch {
    return new Response(null, { status: 400 });
  }
  // Si la base falla, Meta recibe un error y vuelve a mandar el aviso.
  const nuevos = await anotarAviso(datos);
  if (nuevos.length) after(() => procesarLeads(nuevos).then(() => undefined, (e) => console.error("[facebook] webhook:", e instanceof Error ? e.message : e)));
  return Response.json({ ok: true });
}
