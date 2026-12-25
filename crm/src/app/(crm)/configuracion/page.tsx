import type { Metadata } from "next";
import { puede } from "@/auth/permisos";
import { ejemplosPermitidos } from "@/auth/servidor";
import { requerirUsuario } from "@/auth/sesion";
import { leerAlta } from "@/crm/alta/pasos";
import { PuestaEnMarcha } from "@/crm/alta/puesta-en-marcha";
import { conexionVisible, ultimosEnvios } from "@/crm/meta/conexion";
import { ConexionMeta } from "@/crm/meta/ui/conexion-meta";
import { monedas } from "@/crm/opciones";
import { PERFILES } from "@/crm/perfiles";
import { consumoDelMes } from "@/crm/servidor/consumo";
import { empresaEsInterna, listaUsuarios, obtenerConfiguracion } from "@/crm/servidor/consultas";
import { ConsumoMes } from "@/crm/ui/consumo-mes";
import { Tarjeta } from "@/ui/basicos";
import { EnlaceBoton } from "@/ui/boton";
import { Icono } from "@/ui/icono";
import { IconoMarca } from "@/ui/marca-app";
import { DatosEjemplo, FormularioEmpresa } from "./cliente";

export const metadata: Metadata = { title: "Configuración" };

export default async function Configuracion() {
  const usuario = await requerirUsuario();
  const [config, usuarios, interna] = await Promise.all([obtenerConfiguracion(), listaUsuarios(), empresaEsInterna()]);
  const admin = puede(usuario.rol, "configurar");
  const alta = leerAlta(config.onboarding);
  const consumo = admin ? await consumoDelMes() : null;
  // Meta (píxel y API de conversiones): solo el dueño de la cuenta lo ve y lo cambia.
  const [conexionMeta, enviosMeta] = admin ? await Promise.all([conexionVisible(usuario.empresaId), ultimosEnvios(usuario.empresaId)]) : [null, []];

  return (
    <main className="desplazable min-h-0 flex-1 overflow-y-auto p-4">
      <div className="mx-auto max-w-5xl space-y-4">
        <div className="rounded-xl border border-slate-200 bg-white px-5 py-4 shadow-sm">
          <p className="text-xs text-slate-500">Configuración</p>
          <h1 className="text-xl font-semibold text-slate-800">Empresa</h1>
          {!admin ? <p className="mt-1 text-sm text-slate-500">Solo el dueño de la cuenta puede cambiar esta configuración.</p> : null}
        </div>
        <Tarjeta titulo="Empresa" icono={<Icono nombre="Building" className="size-4 text-slate-500" />}>
          <FormularioEmpresa
            admin={admin}
            valores={{ nombreEmpresa: config.nombreEmpresa, moneda: config.moneda, pais: config.pais ?? "", impuestoPorcentaje: config.impuestoPorcentaje, perfil: config.perfil }}
            monedas={monedas}
            perfiles={Object.values(PERFILES)
              .filter((p) => p.id !== "machea" || interna || config.perfil === "machea")
              .map((p) => ({ valor: p.id, etiqueta: p.etiqueta, descripcion: p.descripcion }))}
          />
        </Tarjeta>
        {Object.keys(alta).length ? <PuestaEnMarcha alta={alta} admin={admin} empresa={config.nombreEmpresa} /> : null}
        <Tarjeta titulo="Equipo" icono={<Icono nombre="Users" className="size-4 text-slate-500" />}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-slate-600">
              {usuarios.length} {usuarios.length === 1 ? "persona" : "personas"} con acceso. Invita asesores, cambia roles y define cómo se reparten los leads.
            </p>
            {puede(usuario.rol, "equipo") ? (
              <EnlaceBoton href="/equipo" variante="primario" icono="UserCog">
                Ir a Equipo
              </EnlaceBoton>
            ) : null}
          </div>
        </Tarjeta>
        {admin ? (
          <Tarjeta titulo="Meta: píxel y API de conversiones" icono={<IconoMarca marca="meta" className="size-5" />}>
            <ConexionMeta
              conexion={conexionMeta ? { ...conexionMeta, ultimoEnvioEn: conexionMeta.ultimoEnvioEn?.toISOString() ?? null } : null}
              envios={enviosMeta.map((e) => ({ ...e, creadoEn: e.creadoEn.toISOString() }))}
              slug={config.catalogoSlug ?? null}
            />
          </Tarjeta>
        ) : null}
        {consumo ? (
          <Tarjeta titulo="Consumo del mes" icono={<Icono nombre="Gauge" className="size-4 text-slate-500" />}>
            <ConsumoMes consumo={consumo} />
          </Tarjeta>
        ) : null}
        {admin && ejemplosPermitidos() ? (
          <Tarjeta titulo="Datos de ejemplo" icono={<Icono nombre="Sparkles" className="size-4 text-amber-500" />}>
            <DatosEjemplo />
          </Tarjeta>
        ) : null}
      </div>
    </main>
  );
}
