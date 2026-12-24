import { manejar } from "@/crm/quiz/http";
import { leadDelQuiz } from "@/crm/quiz/match";

export const dynamic = "force-dynamic";

/** El lead del formulario de match: entra al CRM de esta empresa (src/crm/formularios/lead.ts). */
export async function POST(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return manejar(req, (cuerpo, ip) => leadDelQuiz(slug, cuerpo, ip, req.headers.get("user-agent")));
}
