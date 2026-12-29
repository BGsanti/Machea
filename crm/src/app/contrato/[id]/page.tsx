import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requerirPagina } from "@/auth/sesion";
import { contratoPorId, integro } from "@/crm/contrato/datos";
import { Documento } from "@/crm/contrato/ui/documento";
import { Imprimir } from "@/crm/contrato/ui/imprimir";
import { esDeMachea } from "@/crm/creditos/permiso";

export const metadata: Metadata = { title: "Contrato firmado", robots: { index: false } };

const fecha = new Intl.DateTimeFormat("es-CO", { timeZone: "America/Bogota", dateStyle: "long", timeStyle: "medium" });

/** La copia firmada, sin el marco del CRM para que se imprima limpia. */
export default async function PaginaContratoFirmado({ params }: { params: Promise<{ id: string }> }) {
  await requerirPagina("configurar");
  const { id } = await params;
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) notFound();
  const c = await contratoPorId(id, await esDeMachea());
  if (!c) notFound();
  const igual = integro(c);
  return (
    <main className="min-h-screen bg-slate-100 px-4 py-8 print:bg-white print:p-0">
      <div className="mx-auto max-w-3xl">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 print:hidden">
          <Link href="/configuracion" className="text-sm font-medium text-slate-600 hover:text-slate-900">
            ← Volver
          </Link>
          <Imprimir />
        </div>
        <article className="papel rounded-xl p-6 shadow-sm sm:p-12 print:rounded-none print:p-0 print:shadow-none">
          <Documento texto={c.texto} nivel={1} />
          <section className="mt-10 break-inside-avoid border-t border-slate-200 pt-8" aria-label="Firma">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={c.firma} alt={`Firma de ${c.firmante}`} className="h-24 w-auto max-w-full" />
            <p className="mt-2 border-t border-slate-400 pt-2 font-semibold text-slate-900 sm:w-80">{c.firmante}</p>
            <p className="text-sm text-slate-600">{c.razonSocial}</p>
            <dl className="mt-6 grid gap-x-6 gap-y-1 text-xs text-slate-600 sm:grid-cols-[auto_1fr]">
              {[
                ["Firmado", `${fecha.format(c.firmadoEn)} (hora de Colombia)`],
                ["Código confirmado en", c.correo],
                ["Dirección IP", c.ip],
                ["Navegador", c.navegador],
                ["Versión del texto", c.version],
                ["Huella SHA-256", c.huella],
              ].map(([que, v]) => (
                <div key={que} className="contents">
                  <dt className="font-medium text-slate-700">{que}</dt>
                  <dd className="break-all max-sm:mb-1.5">{v}</dd>
                </div>
              ))}
            </dl>
            <p className={`mt-4 text-sm font-medium ${igual ? "text-emerald-700" : "text-rose-700"}`}>{igual ? "✓ El documento está igual a como se firmó." : "La huella no coincide: este documento no está como se firmó."}</p>
          </section>
        </article>
      </div>
    </main>
  );
}
