import type { Metadata } from "next";
import { puede } from "@/auth/permisos";
import { requerirUsuario } from "@/auth/sesion";
import { ErrorOAuth, leerPedido, type PedidoMcp } from "@/crm/mcp/oauth";
import { Permitir } from "@/crm/mcp/ui/permitir";
import { obtenerConfiguracion } from "@/crm/servidor/consultas";
import { Icono } from "@/ui/icono";
import { FichaMarca } from "@/ui/marca-app";
import { LogoMacheaCompleto } from "@/ui/logo-machea";

export const metadata: Metadata = { title: "Conectar con Claude", robots: { index: false, follow: false }, referrer: "no-referrer" };

/** A dónde manda Claude a la persona para pedirle permiso. Si no ha iniciado sesión, entra y vuelve aquí. */
export default async function Conectar({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const q = Object.fromEntries(Object.entries(await searchParams).flatMap(([k, v]) => (typeof v === "string" ? [[k, v]] : [])));
  let pedido: PedidoMcp | null = null;
  let error = "";
  try {
    pedido = leerPedido(q);
  } catch (e) {
    if (!(e instanceof ErrorOAuth)) throw e;
    error = e.message;
  }
  // Primero se revisa el pedido: uno falso no llega ni a pedir la contraseña.
  const u = pedido ? await requerirUsuario(`/conectar?${new URLSearchParams(q)}`) : null;
  const empresa = u ? (await obtenerConfiguracion()).nombreEmpresa : "";
  const regreso = pedido ? new URL(pedido.redirigeA) : null;
  return (
    <main className="flex min-h-screen items-center justify-center bg-gradient-to-br from-riel to-riel-claro px-4 py-8">
      <div className="w-full max-w-md">
        <div className="mb-6 flex items-center justify-center text-white">
          <LogoMacheaCompleto className="h-9 w-auto" />
        </div>
        <div className="rounded-2xl bg-white p-7 shadow-2xl">
          {pedido && u && regreso ? (
            <>
              {/* El icono solo sale si el regreso es de verdad a Claude: el nombre lo escribe quien pide el permiso. */}
              {/^https:\/\/claude\.(ai|com)$/.test(regreso.origin) ? <FichaMarca marca="claude" tamano="lg" className="mb-4" /> : null}
              <h1 className="text-xl font-semibold text-slate-800">¿Conectar {pedido.cliente.nombre} con tu CRM?</h1>
              <p className="mt-1.5 text-sm text-slate-600">
                Entras como <strong>{u.nombre}</strong>, de {empresa}. Verá lo mismo que tú ves en Machea{puede(u.rol, "ver_todo") ? "" : ": solo tus leads"}.
              </p>
              <Permitir pedido={q} puedeEscribir={pedido.pideEscribir && puede(u.rol, "escribir")} />
              <p className="mt-4 flex items-start gap-2 text-xs text-slate-500">
                <Icono nombre="ShieldCheck" className="mt-0.5 size-3.5 shrink-0" />
                <span>
                  Vuelves a <strong>{regreso.host}</strong>. Si no fuiste tú quien empezó esta conexión, cancela. Puedes quitarla cuando quieras en Conexiones.
                </span>
              </p>
            </>
          ) : (
            <>
              <h1 className="text-xl font-semibold text-slate-800">No se pudo conectar</h1>
              <p className="mt-2 text-sm text-slate-600">{error}</p>
            </>
          )}
        </div>
      </div>
    </main>
  );
}
