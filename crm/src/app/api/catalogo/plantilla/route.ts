import { usuarioActual } from "@/auth/sesion";
import { plantillaCsv } from "@/crm/catalogo/importar";

export const dynamic = "force-dynamic";

/** La plantilla del catálogo (CSV que Excel abre con sus tildes): las columnas que se leen y un proyecto de ejemplo. */
export async function GET() {
  if (!(await usuarioActual())) return new Response("Inicie sesión.", { status: 401 });
  return new Response(plantillaCsv(), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="plantilla-proyectos-machea.csv"',
      "Cache-Control": "no-store",
    },
  });
}
