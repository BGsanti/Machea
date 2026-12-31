import type { Metadata } from "next";
import { puede } from "@/auth/permisos";
import { ejemplosPermitidos } from "@/auth/servidor";
import { requerirUsuario } from "@/auth/sesion";
import { leerAlta } from "@/crm/alta/pasos";
import { leerAjustes } from "@/crm/automatizaciones/ajustes";
import { esDeMachea } from "@/crm/automatizaciones/camila-llama";
import { TarjetaAutomatizaciones } from "@/crm/automatizaciones/ui/tarjeta-automatizaciones";
import { TEXTO_REACTIVAR } from "@/crm/conexiones/reactivar";
import { TarjetaContrato } from "@/crm/contrato/ui/tarjeta";
import { faltaBusinessManager } from "@/crm/onboarding/datos";
import { PuestaEnMarcha } from "@/crm/alta/puesta-en-marcha";
import { conexionVisible } from "@/crm/meta/conexion";
import { monedas } from "@/crm/opciones";
import { PERFILES } from "@/crm/perfiles";
import { consumoDeCreditos } from "@/crm/creditos/datos";
import { num } from "@/crm/creditos/tarifas";
import { empresaEsInterna, listaUsuarios, obtenerConfiguracion } from "@/crm/servidor/consultas";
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
  const consumo = admin ? await consumoDeCreditos() : null;
  // Meta (píxel y API de conversiones): solo el dueño de la cuenta lo ve y lo cambia.
  const conexionMeta = admin ? await conexionVisible(usuario.empresaId) : null;

  const secciones = [
    ["empresa", "Empresa"],
    ...(Object.keys(alta).length ? [["puesta-en-marcha", "Puesta en marcha"]] : []),
    ["equipo", "Equipo"],
    ...(admin ? [["automatizaciones", "Automatizaciones"]] : []),
    ...(admin ? [["meta", "Meta: píxel"]] : []),
    ...(consumo ? [["consumo", "Consumo del mes"]] : []),
    ...(admin && ejemplosPermitidos() ? [["ejemplos", "Datos de ejemplo"]] : []),
  ] as [string, string][];

  return (
    <main className="desplazable min-h-0 flex-1 overflow-y-auto p-4">
      <div className="mx-auto max-w-5xl space-y-4">
        <div className="rounded-xl border border-slate-200 bg-white px-5 py-4 shadow-sm">
          <h1 className="text-xl font-semibold text-slate-800">Configuración</h1>
          {!admin ? <p className="mt-1 text-sm text-slate-500">Solo el dueño de la cuenta puede cambiar esta configuración.</p> : null}
          {/* Índice: la página es larga y lo de abajo (Meta, consumo) no se adivinaba. */}
          <nav aria-label="Secciones de Configuración" className="mt-3 flex flex-wrap gap-1.5">
            {secciones.map(([id, nombre]) => (
              <a key={id} href={`#${id}`} className="rounded-full border border-slate-200 px-3 py-1 text-xs font-medium text-slate-600 transition-colors hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900">
                {nombre}
              </a>
            ))}
          </nav>
        </div>
        <div id="empresa" className="scroll-mt-4"><Tarjeta titulo="Empresa" icono={<Icono nombre="Building" className="size-4 text-slate-500" />}>
          <FormularioEmpresa
            admin={admin}
            valores={{ nombreEmpresa: config.nombreEmpresa, moneda: config.moneda, pais: config.pais ?? "", impuestoPorcentaje: config.impuestoPorcentaje, perfil: config.perfil }}
            monedas={monedas}
            perfiles={Object.values(PERFILES)
              .filter((p) => p.id !== "machea" || interna || config.perfil === "machea")
              .map((p) => ({ valor: p.id, etiqueta: p.etiqueta, descripcion: p.descripcion }))}
          />
        </Tarjeta></div>
        {Object.keys(alta).length ? <div id="puesta-en-marcha" className="scroll-mt-4"><PuestaEnMarcha alta={alta} admin={admin} empresa={config.nombreEmpresa} sinBusinessManager={faltaBusinessManager(config.onboarding)} /></div> : null}
        {admin ? <TarjetaContrato siempre /> : null}
        <div id="equipo" className="scroll-mt-4"><Tarjeta titulo="Equipo" icono={<Icono nombre="Users" className="size-4 text-slate-500" />}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-slate-600">
              {usuarios.length} {usuarios.length === 1 ? "persona" : "personas"} con acceso. Invita asesores, cambia roles y define cómo se reparten los leads.
            </p>
            {puede(usuario.rol, "equipo") ? (
              <EnlaceBoton href="/equipo" icono="UserCog">
                Ir a Equipo
              </EnlaceBoton>
            ) : null}
          </div>
        </Tarjeta></div>
        {admin ? (
          <div id="automatizaciones" className="scroll-mt-4"><Tarjeta titulo="Automatizaciones" icono={<Icono nombre="Workflow" className="size-4 text-slate-500" />}>
            <TarjetaAutomatizaciones ajustes={leerAjustes(config.automatizaciones)} programado={(process.env.CRON_SECRET ?? "").length >= 24} textoAutorizo={TEXTO_REACTIVAR} puedeCamila={await esDeMachea(config.empresaId)} />
          </Tarjeta></div>
        ) : null}
        {admin ? (
          <div id="meta" className="scroll-mt-4"><Tarjeta titulo="Meta: píxel y API de conversiones" icono={<IconoMarca marca="meta" className="size-5" />}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-slate-600">
                {conexionMeta ? `Píxel ${conexionMeta.pixelId} ${conexionMeta.activo ? "encendido" : "apagado"}.` : "Conecta tu píxel y tus anuncios aprenden quién agenda y quién compra."}
              </p>
              <EnlaceBoton href="/canales/meta" icono="Settings">
                {conexionMeta ? "Ver píxel y eventos" : "Conectar Meta"}
              </EnlaceBoton>
            </div>
          </Tarjeta></div>
        ) : null}
        {consumo ? (
          <div id="consumo" className="scroll-mt-4"><Tarjeta titulo="Consumo del mes" icono={<Icono nombre="Gauge" className="size-4 text-slate-500" />}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-slate-600">
                Llevas <strong className="font-semibold text-slate-800 tabular-nums">{num(consumo.saldo.usados)}</strong> créditos{consumo.saldo.tope !== null ? ` de ${num(consumo.saldo.tope)}` : ""} este mes entre llamadas, WhatsApp, IA y automatizaciones.
              </p>
              <EnlaceBoton href="/consumo" icono="Gauge">
                Ver el consumo
              </EnlaceBoton>
            </div>
          </Tarjeta></div>
        ) : null}
        {admin && ejemplosPermitidos() ? (
          <div id="ejemplos" className="scroll-mt-4"><Tarjeta titulo="Datos de ejemplo" icono={<Icono nombre="Sparkles" className="size-4 text-amber-500" />}>
            <DatosEjemplo />
          </Tarjeta></div>
        ) : null}
      </div>
    </main>
  );
}
