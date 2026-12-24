import type { Metadata } from "next";
import Link from "next/link";
import { requerirPagina } from "@/auth/sesion";
import { estadoDePasos } from "@/crm/catalogo/datos";
import { PasosFormulario } from "@/crm/catalogo/ui/pasos";
import { matchDeLaEmpresa } from "@/crm/quiz/panel";
import { EditorMatch } from "@/crm/quiz/ui/editor-match";

export const metadata: Metadata = { title: "Formulario de match" };

export default async function PaginaMatch() {
  await requerirPagina("formularios");
  const [match, hechos] = await Promise.all([matchDeLaEmpresa(), estadoDePasos()]);
  return (
    <main className="desplazable min-h-0 flex-1 overflow-y-auto p-4">
      <div className="animate-subir mx-auto max-w-5xl space-y-4">
        <PasosFormulario actual="match" hechos={hechos} />
        <header className="rounded-xl border border-slate-200 bg-white px-5 py-4 shadow-sm">
          <h1 className="text-xl font-semibold text-slate-800">Formulario de match</h1>
          <p className="mt-0.5 text-sm text-slate-500">
            Las preguntas con las que cada persona encuentra su proyecto ideal, con el % de match. Puedes cambiar cómo se dicen; las que el match necesita no se
            pueden quitar.
          </p>
          {match.catalogoSlug ? (
            <p className="mt-2 text-sm text-slate-600">
              {match.enElMatch} {match.enElMatch === 1 ? "proyecto entra" : "proyectos entran"} al match.{" "}
              {match.guardado ? (
                <>
                  Tus enlaces ya están creados en{" "}
                  <Link href="/formularios" className="font-medium text-marca-700 hover:underline">
                    Formularios
                  </Link>
                  .
                </>
              ) : (
                "Al guardar el formulario se crean tus enlaces: el del formulario general, el de tu catálogo y el de cada proyecto."
              )}
            </p>
          ) : (
            <p className="mt-2 text-sm text-amber-700">
              Primero <Link href="/formularios/proyectos" className="font-medium underline">sube tus proyectos</Link>: el formulario de match recomienda entre ellos.
            </p>
          )}
        </header>
        <EditorMatch inicial={match.ajustes} guardado={match.guardado} />
      </div>
    </main>
  );
}
