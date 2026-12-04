import type { Metadata } from "next";
import { requerirPagina } from "@/auth/sesion";
import { estadoDePasos, marcaDeLaEmpresa } from "@/crm/catalogo/datos";
import { MarcaCliente } from "@/crm/catalogo/ui/marca-cliente";
import { PasosFormulario } from "@/crm/catalogo/ui/pasos";

export const metadata: Metadata = { title: "Marca del formulario" };

export default async function PaginaMarca() {
  await requerirPagina("formularios");
  const [marca, hechos] = await Promise.all([marcaDeLaEmpresa(), estadoDePasos()]);
  const base = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
  const urlLogo = marca.tieneLogo && marca.catalogoSlug ? `${base}/api/marca/${marca.catalogoSlug}/logo` : null;
  return (
    <main className="desplazable min-h-0 flex-1 overflow-y-auto p-4">
      <div className="animate-subir mx-auto max-w-5xl space-y-4">
        <PasosFormulario actual="marca" hechos={hechos} />
        <header className="rounded-xl border border-slate-200 bg-white px-5 py-4 shadow-sm">
          <h1 className="text-xl font-semibold text-slate-800">Su marca</h1>
          <p className="mt-0.5 text-sm text-slate-500">Elija los 3 colores y la tipografía de su marca, y suba su logo. Se usan en su catálogo, en la página de cada proyecto y en el formulario de match.</p>
        </header>
        <MarcaCliente inicial={marca.colores} fuenteInicial={marca.fuente} nombre={marca.nombre} urlLogo={urlLogo} />
      </div>
    </main>
  );
}
