import type { Metadata } from "next";
import { requerirPagina } from "@/auth/sesion";
import { estadoDePasos, listarCatalogo, marcaDeLaEmpresa } from "@/crm/catalogo/datos";
import { urlDelMatch } from "@/crm/catalogo/ui/publico";
import { completarFormularios } from "@/crm/quiz/panel";
import { CatalogoCliente } from "@/crm/catalogo/ui/catalogo-cliente";
import { PasosFormulario } from "@/crm/catalogo/ui/pasos";

export const metadata: Metadata = { title: "Proyectos del formulario" };

export default async function PaginaProyectos() {
  const usuario = await requerirPagina("formularios");
  // Una empresa que ya había cargado su catálogo antes de que esto se creara solo se pone al día aquí.
  const previa = await marcaDeLaEmpresa();
  if (previa.catalogoSlug) await completarFormularios(usuario.empresaId, usuario.id, previa.nombre);
  const [proyectos, hechos] = await Promise.all([listarCatalogo(), estadoDePasos()]);
  return (
    <main className="desplazable min-h-0 flex-1 overflow-y-auto p-4">
      <div className="animate-subir mx-auto max-w-5xl space-y-4">
        <PasosFormulario actual="proyectos" hechos={hechos} />
        <header className="rounded-xl border border-slate-200 bg-white px-5 py-4 shadow-sm">
          <h1 className="text-xl font-semibold text-slate-800">Sus proyectos</h1>
          <p className="mt-0.5 text-sm text-slate-500">
            Suba un archivo con todos sus proyectos y póngale fotos a cada uno. Con ellos se arman su catálogo, la página de cada proyecto y el formulario de match.
          </p>
        </header>
        <CatalogoCliente proyectos={proyectos} catalogoSlug={previa.catalogoSlug} urlMatch={previa.catalogoSlug ? urlDelMatch(previa.catalogoSlug) : null} />
      </div>
    </main>
  );
}
