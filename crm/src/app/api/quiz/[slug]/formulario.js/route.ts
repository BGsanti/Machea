import { formularioDelQuiz } from "@/crm/quiz/match";

export const dynamic = "force-dynamic";

/**
 * El formulario de match de una empresa, como script: lo carga el quiz de Machea con ?fuente=crm&f=<slug>
 * (frontend/public/experiencia/index.html). Sin caché: si la empresa cambia sus proyectos, sus colores o sus
 * preguntas, la siguiente visita ya lo ve.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const js = await formularioDelQuiz(slug);
  const cabeceras = { "Content-Type": "text/javascript; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };
  // Sin formulario, un script vacío con 404: js/crm-respaldo.js del quiz ve que no llegó y abre el de Machea.
  if (!js) return new Response("/* Este formulario no existe. */\n", { status: 404, headers: cabeceras });
  return new Response(js, { headers: cabeceras });
}
