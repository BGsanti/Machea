import type { Metadata } from "next";
import { puede } from "@/auth/permisos";
import { requerirUsuario } from "@/auth/sesion";
import { conexionesDe } from "@/crm/conexiones/datos";
import { raizPublica } from "@/crm/conexiones/raiz";
import { conteoFrios } from "@/crm/conexiones/reactivar";
import { ConClaude } from "@/crm/conexiones/ui/claude";
import { OtrosCrms } from "@/crm/conexiones/ui/crms";
import { ConFacebook } from "@/crm/conexiones/ui/facebook";
import { paginasDe } from "@/crm/facebook/datos";
import { appDeFacebook } from "@/crm/facebook/graph";
import { accesosDe } from "@/crm/mcp/datos";
import { urlMcp } from "@/crm/mcp/oauth";
import { hayClaveDeCifrado } from "@/crm/meta/cifrado";
import { Tarjeta } from "@/ui/basicos";
import { EnlaceBoton } from "@/ui/boton";
import { Icono } from "@/ui/icono";

export const metadata: Metadata = { title: "Conexiones" };

const N = new Intl.NumberFormat("es-CO");

/** Todo lo que se puede conectar con el CRM. Cada quien ve lo que su rol puede conectar; Claude es para todos. */
export default async function PaginaConexiones({ searchParams }: { searchParams: Promise<{ facebook?: string }> }) {
  const usuario = await requerirUsuario("/conexiones");
  const importar = puede(usuario.rol, "importar");
  const repartir = puede(usuario.rol, "repartir");
  const [q, accesos, conexiones, paginas, frios] = await Promise.all([
    searchParams,
    accesosDe(usuario),
    importar ? conexionesDe(usuario.empresaId) : [],
    importar ? paginasDe(usuario.empresaId) : [],
    repartir ? conteoFrios(usuario.empresaId, "todos") : null,
  ]);
  const dormidos = frios?.[90] ?? 0;
  return (
    <main className="desplazable min-h-0 flex-1 overflow-y-auto p-4">
      <div className="animate-subir mx-auto max-w-5xl space-y-4">
        <header className="rounded-xl border border-slate-200 bg-white px-5 py-4 shadow-sm">
          <h1 className="text-xl font-semibold text-slate-800">Conexiones</h1>
          <p className="mt-0.5 text-sm text-slate-500">{importar ? "Conecta Facebook, tu CRM anterior y Claude. Sin programar nada." : "Conecta Claude con tus leads y tu agenda."}</p>
        </header>
        {importar ? <ConFacebook listo={appDeFacebook() !== null && hayClaveDeCifrado()} inicio={`${raizPublica()}/api/facebook/iniciar`} paginas={paginas} resultado={typeof q.facebook === "string" ? q.facebook : undefined} /> : null}
        <ConClaude url={urlMcp()} listo={hayClaveDeCifrado()} accesos={accesos} />
        {importar ? <OtrosCrms conexiones={conexiones} /> : null}
        {repartir ? (
          <Tarjeta titulo="Reactiva los leads que se enfriaron" icono={<Icono nombre="Flame" className="size-4 text-marca-600" />}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="max-w-xl text-sm text-slate-700">
                {dormidos
                  ? `${N.format(dormidos)} ${dormidos === 1 ? "lead lleva" : "leads llevan"} más de 90 días sin que nadie ${dormidos === 1 ? "lo" : "los"} toque. Repártelos en llamadas para tu equipo.`
                  : "Cuando haya leads que nadie toca hace meses, aquí los conviertes en llamadas para tu equipo."}
              </p>
              <EnlaceBoton href="/conexiones/reactivar" icono="PhoneCall">
                Ver leads fríos
              </EnlaceBoton>
            </div>
          </Tarjeta>
        ) : null}
      </div>
    </main>
  );
}
