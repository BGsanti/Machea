import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { requerirPagina } from "@/auth/sesion";
import { contratoFirmado, firmados } from "@/crm/contrato/datos";
import { DATOS_EJEMPLO, estadoContrato, faltantes, textoContrato, VERSION } from "@/crm/contrato/texto";
import { Documento } from "@/crm/contrato/ui/documento";
import { Firmar } from "@/crm/contrato/ui/firmar";
import { empresaEsInterna, obtenerConfiguracion } from "@/crm/servidor/consultas";
import { EstadoVacio, Tarjeta } from "@/ui/basicos";

export const metadata: Metadata = { title: "Contrato" };

const fecha = new Intl.DateTimeFormat("es-CO", { timeZone: "America/Bogota", dateStyle: "medium", timeStyle: "short" });

export default async function PaginaContrato() {
  const usuario = await requerirPagina("configurar");
  if (await empresaEsInterna()) return <DeMachea />;
  const estado = estadoContrato();
  if (estado === "apagado") redirect("/inicio");
  const firmado = await contratoFirmado();
  if (firmado?.version === VERSION) redirect(`/contrato/${firmado.id}`);
  const config = await obtenerConfiguracion();
  return (
    <main className="desplazable min-h-0 flex-1 overflow-y-auto p-4">
      <div className="mx-auto max-w-3xl space-y-3 pb-10">
        {estado === "borrador" ? <p className="rounded-lg bg-amber-50 px-4 py-2 text-sm text-amber-800">Borrador de prueba: solo se ve en desarrollo.</p> : null}
        <Firmar correo={usuario.email} empresa={config.nombreEmpresa === "Mi empresa" ? "" : config.nombreEmpresa} />
      </div>
    </main>
  );
}

/** Lo que ve Machea: qué falta para activarlo, quiénes firmaron y el texto. */
async function DeMachea() {
  const lista = await firmados();
  const falta = faltantes();
  return (
    <main className="desplazable min-h-0 flex-1 overflow-y-auto p-4">
      <div className="mx-auto max-w-3xl space-y-4 pb-10">
        {falta.length ? (
          <section className="rounded-xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900">
            <h1 className="text-base font-semibold">Los clientes todavía no ven este contrato</h1>
            <p className="mt-1">Falta:</p>
            <ul className="mt-1 list-disc space-y-0.5 pl-5">
              {falta.map((f) => (
                <li key={f}>{f}</li>
              ))}
            </ul>
          </section>
        ) : null}
        <Tarjeta titulo="Quiénes firmaron" sinRelleno>
          {lista.length ? (
            <ul className="divide-y divide-slate-100">
              {lista.map((c) => (
                <li key={c.id}>
                  <Link href={`/contrato/${c.id}`} className="flex items-center justify-between gap-3 px-5 py-3 text-sm hover:bg-slate-50">
                    <span className="min-w-0">
                      <span className="block truncate font-medium text-slate-800">{c.razonSocial}</span>
                      <span className="block truncate text-xs text-slate-500">{c.empresa}</span>
                    </span>
                    <span className="shrink-0 text-xs text-slate-500">{c.firmadoEn ? fecha.format(c.firmadoEn) : ""}</span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <EstadoVacio icono="FileText" titulo="Nadie ha firmado todavía" />
          )}
        </Tarjeta>
        <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
          <Documento texto={textoContrato(DATOS_EJEMPLO, "[correo del Cliente]")} />
        </section>
      </div>
    </main>
  );
}
