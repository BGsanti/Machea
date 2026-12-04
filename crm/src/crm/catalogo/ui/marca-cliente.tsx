"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { avisar } from "@/ui/avisos";
import { Tarjeta, claseInput } from "@/ui/basicos";
import { Boton } from "@/ui/boton";
import { Icono } from "@/ui/icono";
import { coloresDominantes } from "../colores-marca";
import { guardarMarca, traerMarcaDelSitio } from "../servidor";
import { familiaCss, TIPOGRAFIAS, urlGoogleFonts } from "../tipografias";

type Clave = "primario" | "secundario" | "acento";
const COLORES: { clave: Clave; etiqueta: string; ayuda: string }[] = [
  { clave: "primario", etiqueta: "Color principal", ayuda: "Botones y títulos." },
  { clave: "secundario", etiqueta: "Color secundario", ayuda: "Fondos y textos fuertes." },
  { clave: "acento", etiqueta: "Color de acento", ayuda: "Detalles: precios, % de match." },
];
const POR_DEFECTO: Record<Clave, string> = { primario: "#ff6259", secundario: "#1f2e42", acento: "#f5b041" };
const esHex = (v: string) => /^#[0-9a-fA-F]{6}$/.test(v);

/** Un color legible encima de otro (blanco o casi negro), por luminancia. */
function textoSobre(hex: string): string {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b! > 0.4 ? "#111827" : "#ffffff";
}

export function MarcaCliente({ inicial, fuenteInicial, nombre, urlLogo }: { inicial: Record<Clave, string> | null; fuenteInicial: string | null; nombre: string; urlLogo: string | null }) {
  const router = useRouter();
  const [fuente, setFuente] = useState(fuenteInicial ?? "");
  const [colores, setColores] = useState<Record<Clave, string>>(inicial ?? POR_DEFECTO);
  const [logo, setLogo] = useState<File | null>(null);
  const [vistaLogo, setVistaLogo] = useState<string | null>(urlLogo);
  const [pendiente, iniciar] = useTransition();
  const [sitio, setSitio] = useState("");
  const [buscando, buscar] = useTransition();
  const [paletaSitio, setPaletaSitio] = useState<string[]>([]);
  const [coloresLogo, setColoresLogo] = useState<string[]>([]);

  // Los colores del propio logo (el que ya está guardado o el que se acaba de elegir), sacados aquí en el navegador.
  useEffect(() => {
    if (!vistaLogo) {
      setColoresLogo([]);
      return;
    }
    let vigente = true;
    const img = new Image();
    img.onload = () => {
      try {
        const lado = 64;
        const escala = Math.min(lado / img.naturalWidth, lado / img.naturalHeight, 1);
        const [w, h] = [Math.max(1, Math.round(img.naturalWidth * escala)), Math.max(1, Math.round(img.naturalHeight * escala))];
        const lienzo = document.createElement("canvas");
        lienzo.width = w;
        lienzo.height = h;
        const ctx = lienzo.getContext("2d", { willReadFrequently: true });
        if (!ctx || !vigente) return;
        ctx.drawImage(img, 0, 0, w, h);
        setColoresLogo(coloresDominantes(ctx.getImageData(0, 0, w, h).data));
      } catch {
        setColoresLogo([]);
      }
    };
    img.onerror = () => vigente && setColoresLogo([]);
    img.src = vistaLogo;
    return () => {
      vigente = false;
    };
  }, [vistaLogo]);

  const opciones = [...new Set([...coloresLogo, ...paletaSitio])].slice(0, 10);


  /** Pide la marca del sitio y la deja en pantalla como sugerencia: no se guarda hasta pulsar «Guardar marca». */
  const traer = () =>
    buscar(async () => {
      const r = await traerMarcaDelSitio(sitio);
      if (!r.ok || !r.colores) {
        avisar(r.mensaje ?? "No pudimos leer ese sitio.", "error");
        return;
      }
      setColores(r.colores);
      setPaletaSitio(r.paleta ?? []);
      if (r.fuente) setFuente(r.fuente);
      if (r.logo) {
        const bytes = Uint8Array.from(atob(r.logo.base64), (c) => c.charCodeAt(0));
        setLogo(new File([bytes], "logo.webp", { type: r.logo.tipo }));
      }
      avisar(r.mensaje ?? "", "exito");
    });

  useEffect(() => {
    if (!logo) return;
    const url = URL.createObjectURL(logo);
    setVistaLogo(url);
    return () => URL.revokeObjectURL(url);
  }, [logo]);

  const listos = COLORES.every((c) => esHex(colores[c.clave]));

  const guardar = () =>
    iniciar(async () => {
      const fd = new FormData();
      for (const c of COLORES) fd.set(c.clave, colores[c.clave]);
      fd.set("fuente", fuente);
      if (logo) fd.set("logo", logo);
      const r = await guardarMarca(fd);
      avisar(r.mensaje ?? "", r.ok ? "exito" : "error");
      if (r.ok) {
        setLogo(null);
        router.refresh();
      }
    });

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
      <Tarjeta titulo="Colores y logo" icono={<Icono nombre="Palette" className="size-4 text-marca-700" />}>
        <div className="mb-6 rounded-xl border border-slate-200 bg-slate-50 p-4">
          <label htmlFor="sitio-web" className="mb-1 block text-xs font-medium text-slate-600">
            ¿Tiene sitio web? Tráigalo de ahí
          </label>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              id="sitio-web"
              className={claseInput}
              placeholder="miempresa.com"
              value={sitio}
              maxLength={300}
              onChange={(e) => setSitio(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && sitio.trim() && !buscando) traer();
              }}
            />
            <Boton variante="secundario" icono="Sparkles" cargando={buscando} disabled={!sitio.trim()} onClick={traer}>
              Traer mi marca
            </Boton>
          </div>
          <p className="mt-1 text-xs text-slate-500">Buscamos los colores y el logo de su sitio. Usted los revisa y los ajusta antes de guardar.</p>
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          {COLORES.map((c) => (
            <div key={c.clave}>
              <label htmlFor={`color-${c.clave}`} className="mb-1 block text-xs font-medium text-slate-600">
                {c.etiqueta}
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  aria-label={`${c.etiqueta}: selector`}
                  value={esHex(colores[c.clave]) ? colores[c.clave] : "#000000"}
                  onChange={(e) => setColores({ ...colores, [c.clave]: e.target.value })}
                  className="h-9 w-11 shrink-0 cursor-pointer rounded border border-slate-300 bg-white p-0.5"
                />
                <input
                  id={`color-${c.clave}`}
                  className={claseInput}
                  value={colores[c.clave]}
                  maxLength={7}
                  onChange={(e) => setColores({ ...colores, [c.clave]: e.target.value.trim() })}
                  aria-invalid={!esHex(colores[c.clave])}
                />
              </div>
              <p className="mt-1 text-xs text-slate-500">{esHex(colores[c.clave]) ? c.ayuda : <span className="text-rose-600">Escríbalo como #c0392b.</span>}</p>
              {opciones.length > 0 && (
                <div className="mt-2 flex flex-wrap items-center gap-1.5" role="group" aria-label={`Otras opciones para ${c.etiqueta.toLowerCase()}`}>
                  {opciones.map((o) => (
                    <button
                      key={o}
                      type="button"
                      title={o}
                      aria-label={`Usar ${o} como ${c.etiqueta.toLowerCase()}`}
                      onClick={() => setColores((previos) => ({ ...previos, [c.clave]: o }))}
                      className={`size-6 rounded-full border ${colores[c.clave] === o ? "ring-2 ring-slate-700 ring-offset-1" : "border-slate-300"}`}
                      style={{ background: o }}
                    />
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>

        <div className="mt-6">
          <label htmlFor="tipografia" className="mb-1 block text-xs font-medium text-slate-600">
            Tipografía
          </label>
          <select id="tipografia" className={claseInput} value={fuente} onChange={(e) => setFuente(e.target.value)} style={fuente ? { fontFamily: familiaCss(fuente) } : undefined}>
            <option value="">La de Machea (por defecto)</option>
            {TIPOGRAFIAS.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
          <p className="mt-1 text-xs text-slate-500">Las letras de su catálogo, de la página de cada proyecto y del formulario de match. Al traer su sitio buscamos la suya.</p>
        </div>

        <div className="mt-6">
          <p className="mb-1 text-xs font-medium text-slate-600">Logo</p>
          <label className="flex cursor-pointer items-center gap-4 rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 p-4 hover:border-marca-400">
            <span className="inline-flex h-16 w-32 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-white">
              {vistaLogo ? (
                // eslint-disable-next-line @next/next/no-img-element -- vista previa local o nuestra ruta /api/marca
                <img src={vistaLogo} alt={`Logo de ${nombre}`} className="max-h-full max-w-full object-contain" />
              ) : (
                <Icono nombre="Image" className="size-6 text-slate-400" />
              )}
            </span>
            <span className="min-w-0">
              <span className="block text-sm font-semibold text-slate-800">{vistaLogo ? "Cambiar el logo" : "Subir el logo"}</span>
              <span className="block text-xs text-slate-500">PNG con fondo transparente, JPG o WEBP. Hasta 8 MB.</span>
            </span>
            <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={(e) => setLogo(e.target.files?.[0] ?? null)} />
          </label>
        </div>

        <div className="mt-6 flex justify-end">
          <Boton variante="primario" icono="Check" cargando={pendiente} disabled={!listos} onClick={guardar}>
            Guardar marca
          </Boton>
        </div>
      </Tarjeta>

      <Tarjeta titulo="Así se verá" icono={<Icono nombre="Eye" className="size-4 text-marca-700" />}>
        {fuente ? <link rel="stylesheet" href={urlGoogleFonts(fuente)} precedence="fuente-de-marca" /> : null}
        <div className="overflow-hidden rounded-xl border border-slate-200" style={{ background: "#fafaf9", ...(fuente ? { fontFamily: familiaCss(fuente) } : {}) }}>
          <div className="flex items-center gap-2 px-4 py-3" style={{ background: listos ? colores.secundario : "#1f2e42" }}>
            {vistaLogo ? (
              // eslint-disable-next-line @next/next/no-img-element -- vista previa
              <img src={vistaLogo} alt="" className="h-7 max-w-28 object-contain" />
            ) : (
              <span className="text-sm font-bold" style={{ color: textoSobre(listos ? colores.secundario : "#1f2e42") }}>
                {nombre || "Su empresa"}
              </span>
            )}
          </div>
          <div className="space-y-3 p-4">
            <p className="text-base font-semibold" style={{ color: listos ? colores.secundario : "#1f2e42" }}>
              Encuentre su próximo hogar
            </p>
            <div className="rounded-lg border border-slate-200 bg-white p-3">
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold text-slate-800">Proyecto de ejemplo</span>
                <span className="rounded-full px-2 py-0.5 text-xs font-bold" style={{ background: listos ? colores.acento : "#f5b041", color: textoSobre(listos ? colores.acento : "#f5b041") }}>
                  92% match
                </span>
              </div>
              <p className="mt-1 text-xs text-slate-500">Suba, Bogotá · desde $ 350.000.000</p>
            </div>
            <span
              className="inline-flex w-full items-center justify-center rounded-full px-4 py-2 text-sm font-semibold"
              style={{ background: listos ? colores.primario : "#ff6259", color: textoSobre(listos ? colores.primario : "#ff6259") }}
            >
              Encuentra tu hogar ideal
            </span>
          </div>
        </div>
      </Tarjeta>
    </div>
  );
}
