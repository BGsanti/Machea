import { manejar } from "@/crm/quiz/http";
import { llamadaDelQuiz } from "@/crm/quiz/match";

export const dynamic = "force-dynamic";

/** La llamada de Manuela sobre un proyecto de esta empresa (la pide el backend, con sus topes y su horario). */
export async function POST(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return manejar(req, (cuerpo, ip) => llamadaDelQuiz(slug, cuerpo, ip));
}
