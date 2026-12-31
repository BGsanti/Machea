import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { proyectoPublico } from "@/crm/catalogo/publico";
import { CabeceraMarca, estiloMarca, FuenteDeMarca, pesos, PieMachea, urlFoto } from "@/crm/catalogo/ui/publico";
import { VisitaPublica } from "@/crm/canales/ui/visita-publica";
import { CAMPO_PROYECTO } from "@/crm/formularios/plantillas";
import { FormularioPublico } from "@/crm/formularios/ui/formulario-publico";

// Cada visita firma la hora de apertura del formulario (anti-robots): nunca se guarda en caché.
export const dynamic = "force-dynamic";

const SEGMENTO: Record<string, string> = { vis: "VIS", vip: "VIP", no_vis: "No VIS" };

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const r = await proyectoPublico(slug).catch(() => null);
  return { title: { absolute: r ? `${r.proyecto.nombre} · ${r.marca.nombre}` : "Proyecto" } };
}

/** La página de un solo proyecto (la que se pauta): sus fotos y datos, un formulario corto y el camino a todos los demás. */
export default async function PaginaProyecto({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const r = await proyectoPublico(slug);
  if (!r) notFound();
  const { marca, proyecto: p, formulario } = r;
  const lugar = [p.barrio, p.localidad, p.ciudad].filter(Boolean).join(", ");
  const datos = [
    p.habitaciones.length ? { t: "Habitaciones", v: p.habitaciones.join(" y ") } : null,
    p.banos ? { t: "Baños", v: String(p.banos) } : null,
    p.areaDesde ? { t: "Área desde", v: `${p.areaDesde} m²` } : null,
    p.tipoVivienda ? { t: "Segmento", v: SEGMENTO[p.tipoVivienda] ?? p.tipoVivienda } : null,
  ].filter((d): d is { t: string; v: string } => d !== null);

  return (
    <div style={estiloMarca(marca)} className="min-h-screen bg-[#fafaf9]">
      <VisitaPublica clave={marca.catalogoSlug} pixel={r.pixel} empresa={marca.nombre} vio={{ id: slug, nombre: p.nombre }} />
      <FuenteDeMarca marca={marca} />
      <CabeceraMarca marca={marca} />

      <main className="mx-auto grid max-w-6xl gap-8 px-4 py-6 lg:grid-cols-[1fr_420px]">
        <section className="min-w-0 space-y-5">
          <Link href={`/c/${marca.catalogoSlug}`} className="inline-flex items-center gap-1 text-sm font-medium text-slate-600 hover:text-slate-900">
            <span aria-hidden>←</span> Todos los proyectos de {marca.nombre}
          </Link>
          <div>
            <h1 className="text-3xl font-bold text-slate-900">{p.nombre}</h1>
            {lugar ? <p className="mt-1 text-slate-600">{[lugar, p.direccion].filter(Boolean).join(" · ")}</p> : null}
            {pesos(p.precioDesde) ? (
              <p className="mt-3 text-lg">
                <span className="text-slate-500">{p.operacion === "arriendo" ? "Canon desde " : "Desde "}</span>
                <strong className="text-2xl text-[var(--secundario)]">{pesos(p.precioDesde)}</strong>
              </p>
            ) : null}
          </div>

          {p.fotos.length ? (
            <div className="space-y-2">
              {/* eslint-disable-next-line @next/next/no-img-element -- nuestra ruta /api/fotos, ya procesada */}
              <img src={urlFoto(p.fotos[0]!)} alt={`Foto principal de ${p.nombre}`} className="aspect-[16/10] w-full rounded-2xl object-cover" />
              {p.fotos.length > 1 ? (
                <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                  {p.fotos.slice(1).map((id, i) => (
                    <li key={id}>
                      {/* eslint-disable-next-line @next/next/no-img-element -- nuestra ruta /api/fotos */}
                      <img src={urlFoto(id)} alt={`Foto ${i + 2} de ${p.nombre}`} className="aspect-[4/3] w-full rounded-lg object-cover" loading="lazy" />
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          ) : null}

          {datos.length ? (
            <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {datos.map((d) => (
                <div key={d.t} className="rounded-xl border border-slate-200 bg-white p-3">
                  <dt className="text-xs text-slate-500">{d.t}</dt>
                  <dd className="text-lg font-semibold text-slate-900">{d.v}</dd>
                </div>
              ))}
            </dl>
          ) : null}

          {p.descripcion ? <p className="whitespace-pre-line text-slate-700">{p.descripcion}</p> : null}

          {p.amenidades.length ? (
            <div>
              <h2 className="text-lg font-semibold text-slate-900">Zonas comunes</h2>
              <ul className="mt-2 flex flex-wrap gap-2">
                {p.amenidades.map((a) => (
                  <li key={a} className="rounded-full border border-slate-200 bg-white px-3 py-1 text-sm text-slate-700">
                    {a}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </section>

        <aside className="lg:sticky lg:top-4 lg:self-start">
          <div className="rounded-2xl bg-white p-6 shadow-[0_1px_2px_rgba(45,59,78,.05),0_12px_32px_-16px_rgba(45,59,78,.18)]">
            {formulario ? (
              <FormularioPublico
                config={{ ...formulario.config, marca: { ...formulario.config.marca, color: marca.colores.primario, logoUrl: "" } }}
                catalogo={[p.nombre]}
                slug={formulario.slug}
                token={formulario.token}
                nombreEmpresa={marca.nombre}
                visita={{ clave: marca.catalogoSlug, pixel: r.pixel }}
                fijos={{ [CAMPO_PROYECTO]: p.nombre }}
              />
            ) : (
              <div className="text-center">
                <h2 className="text-lg font-semibold text-slate-900">¿Te interesa {p.nombre}?</h2>
                <p className="mt-2 text-sm text-slate-600">Muy pronto podrás dejar tus datos aquí. Mientras tanto, mira los demás proyectos de {marca.nombre}.</p>
              </div>
            )}
          </div>
        </aside>
      </main>
      <PieMachea />
    </div>
  );
}
