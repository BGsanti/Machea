import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { catalogoPublico } from "@/crm/catalogo/publico";
import { VisitaPublica } from "@/crm/canales/ui/visita-publica";
import { CabeceraMarca, estiloMarca, FuenteDeMarca, PieMachea, TarjetaProyectoPublica, urlDelMatch } from "@/crm/catalogo/ui/publico";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const c = await catalogoPublico(slug).catch(() => null);
  return { title: { absolute: c ? `Proyectos de ${c.marca.nombre}` : "Proyectos" } };
}

/** El catálogo público de una empresa: todos sus proyectos activos y, arriba, el botón para hacer el match. */
export default async function PaginaCatalogo({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const c = await catalogoPublico(slug);
  if (!c) notFound();
  const { marca, proyectos } = c;
  return (
    <div style={estiloMarca(marca)} className="min-h-screen bg-[#fafaf9]">
      <VisitaPublica clave={marca.catalogoSlug} pixel={c.pixel} empresa={c.marca.nombre} vio={{ id: c.marca.catalogoSlug, nombre: `Catálogo de ${c.marca.nombre}` }} />
      <FuenteDeMarca marca={marca} />
      <CabeceraMarca marca={marca} />
      <section className="bg-[var(--secundario)] pb-10 text-[var(--secundario-texto)]">
        <div className="mx-auto max-w-6xl px-4 pt-6">
          <h1 className="text-3xl font-bold sm:text-4xl">Encuentra tu próximo hogar</h1>
          <p className="mt-2 max-w-2xl text-base opacity-90">
            {proyectos.length} {proyectos.length === 1 ? "proyecto" : "proyectos"} de {marca.nombre}. Responde unas preguntas y te mostramos cuáles encajan contigo.
          </p>
          <a
            href={urlDelMatch(marca.catalogoSlug)}
            className="boton-resalte mt-5 inline-flex items-center gap-2 rounded-full bg-[var(--primario)] px-6 py-3 text-base font-semibold text-[var(--primario-texto)] shadow-sm transition-[filter] hover:brightness-110"
          >
            Encuentra tu hogar ideal
            <span aria-hidden className="flecha-resalte">
              →
            </span>
          </a>
        </div>
      </section>
      <main className="mx-auto max-w-6xl px-4 py-8">
        {proyectos.length === 0 ? (
          <p className="py-16 text-center text-slate-500">Pronto verás aquí los proyectos de {marca.nombre}.</p>
        ) : (
          <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {proyectos.map((p) => (
              <li key={p.slug} className="flex">
                <TarjetaProyectoPublica p={p} />
              </li>
            ))}
          </ul>
        )}
      </main>
      <PieMachea />
    </div>
  );
}
