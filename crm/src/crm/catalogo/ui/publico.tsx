import Link from "next/link";
import type { CSSProperties } from "react";
import type { MarcaPublica, TarjetaProyecto } from "../publico";
import { familiaCss, urlGoogleFonts } from "../tipografias";

/** Piezas de las páginas públicas (/c/ y /p/): la marca de la empresa manda; Machea solo firma abajo. */

const BASE = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
export const urlFoto = (id: string) => `${BASE}/api/fotos/${id}`;
export const urlLogo = (catalogoSlug: string) => `${BASE}/api/marca/${catalogoSlug}/logo`;
export const pesos = (n: number | null) => (n ? `$ ${Math.round(n).toLocaleString("es-CO")}` : null);
const SEGMENTO: Record<string, string> = { vis: "VIS", vip: "VIP", no_vis: "No VIS" };

/**
 * El formulario de match vive en el sitio de Machea (/experiencia), no en el CRM: en producción ambos están en
 * www.machea.co. MACHEA_FRONT_URL lo apunta a otro origen (en local, el de Vite).
 */
export function urlDelMatch(catalogoSlug: string): string {
  const front = (process.env.MACHEA_FRONT_URL ?? "").replace(/\/+$/, "");
  return `${front}/experiencia/index.html?marca=machea&fuente=crm&f=${encodeURIComponent(catalogoSlug)}`;
}

/** Un color legible encima de otro (blanco o casi negro), por luminancia. */
export function textoSobre(hex: string): string {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b! > 0.4 ? "#111827" : "#ffffff";
}

export const estiloMarca = (m: MarcaPublica) =>
  ({
    "--primario": m.colores.primario,
    "--primario-texto": textoSobre(m.colores.primario),
    "--secundario": m.colores.secundario,
    "--secundario-texto": textoSobre(m.colores.secundario),
    "--acento": m.colores.acento,
    "--acento-texto": textoSobre(m.colores.acento),
    ...(m.fuente ? { fontFamily: familiaCss(m.fuente) } : {}),
  }) as CSSProperties;

/** Carga la tipografía de la marca desde Google Fonts (solo si la empresa tiene una). Va dentro de la página que la usa. */
export function FuenteDeMarca({ marca }: { marca: MarcaPublica }) {
  if (!marca.fuente) return null;
  return (
    <>
      <link rel="preconnect" href="https://fonts.googleapis.com" />
      <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
      <link rel="stylesheet" href={urlGoogleFonts(marca.fuente)} precedence="fuente-de-marca" />
    </>
  );
}

export function CabeceraMarca({ marca, children }: { marca: MarcaPublica; children?: React.ReactNode }) {
  return (
    <header className="bg-[var(--secundario)] text-[var(--secundario-texto)]">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3">
        <Link href={`/c/${marca.catalogoSlug}`} className="flex items-center gap-2" aria-label={`${marca.nombre}: ver todos los proyectos`}>
          {marca.tieneLogo ? (
            // eslint-disable-next-line @next/next/no-img-element -- nuestra ruta /api/marca, ya procesada
            <img src={urlLogo(marca.catalogoSlug)} alt={marca.nombre} className="h-9 max-w-40 object-contain" />
          ) : (
            <span className="text-lg font-bold">{marca.nombre}</span>
          )}
        </Link>
        {children}
      </div>
    </header>
  );
}

export function TarjetaProyectoPublica({ p }: { p: TarjetaProyecto }) {
  const lugar = [p.barrio, p.localidad, p.ciudad].filter(Boolean).join(", ");
  return (
    <Link href={`/p/${p.slug}`} className="group flex w-full flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition-shadow hover:shadow-md">
      <div className="aspect-[4/3] overflow-hidden bg-slate-100">
        {p.portada ? (
          // eslint-disable-next-line @next/next/no-img-element -- nuestra ruta /api/fotos, ya procesada
          <img src={urlFoto(p.portada)} alt={`Foto de ${p.nombre}`} className="size-full object-cover transition-transform duration-300 group-hover:scale-[1.03]" loading="lazy" />
        ) : (
          <div className="flex size-full items-center justify-center text-sm text-slate-400">Sin foto todavía</div>
        )}
      </div>
      <div className="flex flex-1 flex-col gap-1 p-4">
        <h2 className="text-base font-semibold text-slate-900">{p.nombre}</h2>
        {lugar ? <p className="text-sm text-slate-500">{lugar}</p> : null}
        <p className="text-sm text-slate-600">
          {[p.habitaciones.length ? `${p.habitaciones.join(" y ")} hab.` : null, p.areaDesde ? `desde ${p.areaDesde} m²` : null, p.tipoVivienda ? SEGMENTO[p.tipoVivienda] : null].filter(Boolean).join(" · ")}
        </p>
        {pesos(p.precioDesde) ? (
          <p className="mt-auto pt-2 text-sm">
            <span className="text-slate-500">{p.operacion === "arriendo" ? "Canon desde " : "Desde "}</span>
            <strong className="text-lg text-[var(--secundario)]">{pesos(p.precioDesde)}</strong>
          </p>
        ) : null}
      </div>
    </Link>
  );
}

export function PieMachea() {
  return <p className="py-6 text-center text-xs text-slate-400">Hecho con Machea</p>;
}
