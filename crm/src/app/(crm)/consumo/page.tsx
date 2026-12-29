import type { Metadata } from "next";
import { requerirPagina } from "@/auth/sesion";
import { consumoDeCreditos, limitesDelMes, movimientos } from "@/crm/creditos/datos";
import { mesPedido } from "@/crm/creditos/mes";
import { esDeMachea } from "@/crm/creditos/permiso";
import { tarifaDe } from "@/crm/creditos/tarifas";
import { CuantoCuesta, Movimientos, PorDia, PorTipo, Resumen, SelectorMes } from "@/crm/creditos/ui/piezas";
import { Tarjeta } from "@/ui/basicos";
import { EnlaceBoton } from "@/ui/boton";

export const metadata: Metadata = { title: "Consumo" };

export default async function PaginaConsumo({ searchParams }: { searchParams: Promise<{ mes?: string | string[] }> }) {
  await requerirPagina("configurar");
  const mes = mesPedido((await searchParams).mes);
  const [c, lista, machea] = await Promise.all([consumoDeCreditos(mes), movimientos(mes), esDeMachea()]);
  return (
    <main className="desplazable min-h-0 flex-1 overflow-y-auto p-4">
      <div className="animate-subir mx-auto max-w-5xl space-y-4">
        <section className="rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
            <h1 className="text-xl font-semibold text-slate-800">Consumo</h1>
            <div className="flex flex-wrap items-center gap-3">
              <SelectorMes desde={c.desde} actual={limitesDelMes(new Date()).desde} ruta="/consumo" />
              {machea ? (
                <EnlaceBoton href="/consumo/clientes" icono="Building">
                  Clientes
                </EnlaceBoton>
              ) : null}
            </div>
          </div>
          <Resumen c={c} />
        </section>
        <div className="grid gap-4 lg:grid-cols-2">
          <Tarjeta titulo="En qué se fueron" sinRelleno>
            <PorTipo c={c} />
          </Tarjeta>
          <Tarjeta titulo="Día por día">
            <PorDia c={c} />
          </Tarjeta>
        </div>
        <Tarjeta titulo="Últimos movimientos" sinRelleno>
          <Movimientos lista={lista} />
        </Tarjeta>
        <Tarjeta titulo="Cuántos créditos gasta cada cosa">
          <CuantoCuesta t={tarifaDe(c.desde)} />
        </Tarjeta>
      </div>
    </main>
  );
}
