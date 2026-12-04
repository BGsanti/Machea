import { manejar } from "@/crm/quiz/http";
import { recomendarDelQuiz } from "@/crm/quiz/match";

export const dynamic = "force-dynamic";

/** El match del modelo con el catálogo de esta empresa (el mismo contrato que /api/recomendar del backend). */
export async function POST(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return manejar(req, (cuerpo, ip) => recomendarDelQuiz(slug, cuerpo, ip));
}
