import type { Metadata } from "next";
import { requerirPagina } from "@/auth/sesion";
import { colaDe } from "@/crm/calificacion";
import { contarPorCalificar, siguientesPorCalificar } from "@/crm/servidor/calificacion-datos";
import { ColaCalificar } from "@/crm/ui/calificar/cola";

export const metadata: Metadata = { title: "Calificar leads" };

/** Un lead a la vez, con todo lo necesario para decidir y cuatro respuestas. Al decidir pasa solo al siguiente. */
export default async function PaginaCalificar({ searchParams }: { searchParams: Promise<{ cola?: string; lead?: string }> }) {
  await requerirPagina("escribir");
  const p = await searchParams;
  const cola = colaDe(p.cola);
  const lead = typeof p.lead === "string" ? p.lead : undefined;
  const [cuentas, leads] = await Promise.all([contarPorCalificar(), siguientesPorCalificar(cola, [], 8, lead)]);
  return (
    <main className="desplazable min-h-0 flex-1 overflow-y-auto">
      <ColaCalificar key={`${cola}-${lead ?? ""}`} cola={cola} cuentas={cuentas} iniciales={leads} ahora={new Date().toISOString()} />
    </main>
  );
}
