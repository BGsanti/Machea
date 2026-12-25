"use client";

import { useTransition } from "react";
import { avisar } from "@/ui/avisos";
import { Insignia, Tarjeta } from "@/ui/basicos";
import { Boton, clasesBoton } from "@/ui/boton";
import { confirmar } from "@/ui/confirmar";
import { FichaMarca, IconoMarca } from "@/ui/marca-app";
import { cambiarPagina } from "../../facebook/acciones";
import type { PaginaVisible } from "../../facebook/datos";
import { cuando } from "./cuando";

/** Lo que pasó al volver de Facebook. */
const RESULTADOS: Record<string, { ok: boolean; texto: string }> = {
  lista: { ok: true, texto: "Página conectada. Los leads de sus formularios entran solos desde ahora." },
  elegir: { ok: true, texto: "Listo. Ahora enciende las páginas que traen leads a esta empresa." },
  cancelo: { ok: false, texto: "Cancelaste en Facebook. No se conectó nada." },
  vencio: { ok: false, texto: "Pasó mucho tiempo o abriste otra ventana. Pulsa el botón otra vez." },
  "sin-paginas": { ok: false, texto: "Facebook no nos dio ninguna página. Vuelve a conectar y marca al menos una." },
  ocupada: { ok: false, texto: "Esa página ya le manda leads a otra empresa en Machea. Desconéctala allá primero." },
  fallo: { ok: false, texto: "Facebook no completó la conexión. Intenta de nuevo en un momento." },
  no: { ok: false, texto: "No se pudo conectar. Revisa que tu cuenta tenga permiso para importar leads." },
};

export function ConFacebook({ listo, inicio, paginas, resultado }: { listo: boolean; inicio: string; paginas: PaginaVisible[]; resultado?: string }) {
  const [pendiente, iniciar] = useTransition();
  const r = resultado && Object.hasOwn(RESULTADOS, resultado) ? RESULTADOS[resultado] : null;
  const hacer = (p: PaginaVisible, que: "encender" | "quitar") => async () => {
    if (que === "quitar" && !(await confirmar({ titulo: `¿Quitar «${p.nombre}»?`, texto: "Sus leads nuevos dejan de entrar solos. Los que ya tienes se quedan.", boton: "Quitar", peligro: true }))) return;
    iniciar(async () => {
      const x = await cambiarPagina(p.id, que);
      avisar(x.mensaje ?? "", x.ok ? "exito" : "error");
    });
  };
  const conError = paginas.some((p) => p.ultimoError);
  return (
    <Tarjeta
      titulo="Facebook e Instagram"
      icono={
        <span className="flex items-center gap-1">
          <IconoMarca marca="facebook" className="size-5" />
          <IconoMarca marca="instagram" className="size-5" />
        </span>
      }
      acciones={paginas.some((p) => p.activa) ? <Insignia color={conError ? "bg-rose-100 text-rose-800" : "bg-emerald-100 text-emerald-800"}>{conError ? "Reconectar" : "Conectado"}</Insignia> : null}
    >
      {r ? (
        <p role="status" className={`mb-3 rounded-md border px-3 py-2 text-sm ${r.ok ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-amber-200 bg-amber-50 text-amber-900"}`}>
          {r.texto}
        </p>
      ) : null}
      <p className="text-sm text-slate-700">Los leads de tus formularios instantáneos entran apenas los llenan, con la campaña y el anuncio que los trajo.</p>
      {paginas.length ? (
        <ul className="mt-3 divide-y divide-slate-100 border-y border-slate-100">
          {paginas.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
              <div className="min-w-0 text-sm">
                <span className="font-medium text-slate-800">{p.nombre}</span>
                <span className={`block text-xs ${p.ultimoError ? "text-rose-700" : "text-slate-500"}`}>
                  {p.ultimoError ?? (p.activa ? (p.ultimoLeadEn ? `Último lead ${cuando(p.ultimoLeadEn)}` : "Encendida. Esperando el primer lead.") : "Apagada")}
                </span>
              </div>
              <div className="flex gap-1">
                {!p.activa ? (
                  <Boton tamano="sm" disabled={pendiente} onClick={hacer(p, "encender")}>
                    Encender
                  </Boton>
                ) : null}
                <Boton tamano="sm" variante="fantasma" disabled={pendiente} onClick={hacer(p, "quitar")}>
                  Quitar
                </Boton>
              </div>
            </li>
          ))}
        </ul>
      ) : null}
      {listo ? (
        <>
          {/* Un enlace normal y no <Link>: es una ruta que redirige a facebook.com. */}
          <a href={inicio} className={clasesBoton(paginas.length ? "secundario" : "primario", "md", "mt-4")}>
            <FichaMarca marca="facebook" tamano="xs" />
            {paginas.length ? "Conectar otra página o reconectar" : "Conectar Facebook"}
          </a>
          <p className="mt-2 text-xs text-slate-500">Te lleva a Facebook, eliges tus páginas y vuelves aquí. Necesitas ser administrador de la página.</p>
        </>
      ) : (
        <p className="mt-3 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
          El botón para conectar aparece aquí cuando Meta apruebe la aplicación de Machea. Mientras tanto, descarga tus leads de Facebook en CSV y súbelos con «Excel o CSV».
        </p>
      )}
    </Tarjeta>
  );
}
