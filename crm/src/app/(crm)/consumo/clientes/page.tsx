import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requerirPagina } from "@/auth/sesion";
import { consumoDeTodas, limitesDelMes } from "@/crm/creditos/datos";
import { mesPedido } from "@/crm/creditos/mes";
import { esDeMachea } from "@/crm/creditos/permiso";
import { num } from "@/crm/creditos/tarifas";
import { TablaClientes } from "@/crm/creditos/ui/clientes";
import { SelectorMes } from "@/crm/creditos/ui/piezas";
import { EnlaceBoton } from "@/ui/boton";

export const metadata: Metadata = { title: "Consumo de clientes" };

/** Solo Machea: cuánto gasta cada cliente y qué tope tiene. */
export default async function PaginaClientes({ searchParams }: { searchParams: Promise<{ mes?: string | string[] }> }) {
  await requerirPagina("configurar");
  if (!(await esDeMachea())) redirect("/consumo");
  const mes = mesPedido((await searchParams).mes);
  const clientes = await consumoDeTodas(mes);
  const total = clientes.reduce((s, c) => s + c.saldo.usados, 0);
  const cerca = clientes.filter((c) => c.saldo.nivel === "atento" || c.saldo.nivel === "agotado").length;
  return (
    <main className="desplazable min-h-0 flex-1 overflow-y-auto p-4">
      <div className="animate-subir mx-auto max-w-6xl space-y-4">
        <section className="rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
            <div>
              <h1 className="text-xl font-semibold text-slate-800">Consumo de clientes</h1>
              <p className="text-sm text-slate-500">
                {num(total)} créditos entre {num(clientes.length)} {clientes.length === 1 ? "cuenta" : "cuentas"}
                {cerca ? ` · ${cerca} cerca del tope o pasadas` : ""}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <SelectorMes desde={limitesDelMes(mes).desde} actual={limitesDelMes(new Date()).desde} ruta="/consumo/clientes" />
              <EnlaceBoton href="/consumo">El de Machea</EnlaceBoton>
            </div>
          </div>
          <TablaClientes clientes={clientes} />
          <p className="border-t border-slate-100 px-5 py-3 text-xs text-slate-500">
            «Nos cuesta» es un estimado con las tarifas de Dapta (1.000 créditos = US$1). No incluye líneas telefónicas, servidores ni chats de agentes de texto.
          </p>
        </section>
      </div>
    </main>
  );
}
