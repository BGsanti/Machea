import { after } from "next/server";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { urlMachea } from "@/auth/machea";
import { puede, soloVeLoSuyo } from "@/auth/permisos";
import { modoAuth } from "@/auth/servidor";
import { requerirUsuario } from "@/auth/sesion";
import { esEsquemaIncompleto } from "@/db/esquema-listo";
import { Actualizando } from "@/ui/actualizando";
import { notificacionesDe, obtenerConfiguracion, tareasAbiertas } from "@/crm/servidor/consultas";
import { reintentarPendientes } from "@/crm/meta/eventos";
import { procesarBandeja } from "@/crm/servidor/ingesta";
import { medidorRespuesta } from "@/crm/servidor/panel";
import { estadoDePrueba } from "@/crm/servidor/prueba";
import { consumoDeCreditos } from "@/crm/creditos/datos";
import { TarjetaCreditos } from "@/crm/creditos/ui/contador";
import { ProveedorCalificar } from "@/crm/ui/calificar/contexto";
import { BarraMovil } from "@/crm/ui/shell/barra-movil";
import { BarraApps } from "@/crm/ui/shell/barra-apps";
import { BarraProgreso } from "@/crm/ui/shell/barra-progreso";
import { AvisosEnVivo } from "@/crm/ui/shell/avisos-en-vivo";
import { BarraUtilidades } from "@/crm/ui/shell/barra-utilidades";
import { CuentaMenu } from "@/crm/ui/shell/cuenta-menu";
import { TarjetaMedidor } from "@/crm/ui/shell/medidor-respuesta";
import { TarjetaPrueba } from "@/crm/ui/shell/tarjeta-prueba";
import { PaletaComandos } from "@/crm/ui/shell/paleta-comandos";
import { Cabecera } from "@/crm/ui/shell/cabecera";
import { RecorridoGuiado } from "@/crm/ui/shell/recorrido";
import { iaEncendida } from "@/crm/machi/ia";
import { ProveedorMachi } from "@/crm/machi/ui/contexto";
import { Marco } from "@/crm/machi/ui/marco";
import { PanelMachi } from "@/crm/machi/ui/panel";

export default async function LayoutCrm({ children }: { children: React.ReactNode }) {
  let usuario;
  try {
    usuario = await requerirUsuario();
  } catch (e) {
    // La migración de la base no está aplicada todavía: pantalla clara en vez de un error. (Las redirecciones pasan de largo.)
    if (esEsquemaIncompleto(e)) return <Actualizando error={e} />;
    throw e;
  }
  // Leads nuevos de Machea (ingesta.ts): se procesan al entrar, en lotes cortos. Un fallo no tumba la página.
  if (modoAuth() === "machea") {
    await procesarBandeja(usuario).catch((e) => console.error("[crm] bandeja de leads:", e));
  }
  // Lo que Meta no recibió se reintenta después de responder: no demora la página ni depende del cron.
  after(() => reintentarPendientes({ empresaId: usuario.empresaId, limite: 10, topeMs: 10_000 }).catch((e) => console.error("[meta] reintentos:", e instanceof Error ? e.message : e)));
  const [config, notificaciones, tareas] = await Promise.all([
    obtenerConfiguracion(),
    notificacionesDe(usuario.id),
    tareasAbiertas(usuario.id),
  ]);
  // Lo que acompaña abajo de la barra lateral. Si algo falla, la barra sale sin esa tarjeta: nunca tumba la página.
  const medidor = await medidorRespuesta(soloVeLoSuyo(usuario.rol) ? usuario.id : null, config.slaMinutos).catch(() => null);
  // La prueba gratis de los pilotos (30 leads, 25 días). Sin prueba, o si la consulta falla, no sale la tarjeta.
  const prueba = await estadoDePrueba(usuario.empresaId).catch(() => null);
  // El contador de créditos: solo para quien maneja la cuenta.
  const creditos = puede(usuario.rol, "configurar") ? await consumoDeCreditos().catch(() => null) : null;
  // La bienvenida: el dueño de una cuenta de prueba nueva la ve una sola vez (o la salta). El resto del equipo, no.
  if (prueba?.enPrueba && !config.onboardingEn && usuario.rol === "admin") redirect("/bienvenida");
  const enMachea = modoAuth() === "machea";
  return (
    <ProveedorCalificar deEmpresas={config.perfil === "machea"} puede={puede(usuario.rol, "escribir")} reparte={puede(usuario.rol, "repartir")}>
    <ProveedorMachi usuarioId={usuario.id} nombre={usuario.nombre} rol={usuario.rol} conIa={iaEncendida()}>
    <div className="flex h-dvh overflow-hidden">
      <Marco />
      <div data-cromo className="contents">
        <BarraApps
          empresa={config.nombreEmpresa}
          perfil={config.perfil}
          rol={usuario.rol}
          pie={
            medidor || creditos || prueba?.enPrueba ? (
              <div className="space-y-2">
                {prueba?.enPrueba ? (
                  <div data-recorrido="prueba">
                    <TarjetaPrueba estado={prueba} />
                  </div>
                ) : null}
                {creditos ? <TarjetaCreditos saldo={creditos.saldo} /> : null}
                {medidor ? <TarjetaMedidor m={medidor} /> : null}
              </div>
            ) : null
          }
          cuenta={<CuentaMenu usuario={{ nombre: usuario.nombre, email: usuario.email, rol: usuario.rol }} urlMachea={enMachea ? urlMachea() : undefined} />}
        />
      </div>
      <Suspense fallback={null}>
        <BarraProgreso />
      </Suspense>
      <AvisosEnVivo />
      <PaletaComandos rol={usuario.rol} />
      <RecorridoGuiado rol={usuario.rol} nombre={usuario.nombre} usuarioId={usuario.id} enPrueba={Boolean(prueba?.enPrueba)} />
      <div className="flex min-w-0 flex-1 flex-col">
        <div data-cromo className="contents">
          <Cabecera perfil={config.perfil} notificaciones={notificaciones.lista} sinLeer={notificaciones.sinLeer} />
        </div>
        <div className="flex min-h-0 flex-1 flex-col">{children}</div>
        <div data-cromo className="contents">
          <BarraUtilidades
            tareas={tareas.map((t) => ({ id: t.id, asunto: t.asunto, fechaVencimiento: t.fechaVencimiento, prioridad: t.prioridad }))}
          />
          <BarraMovil perfil={config.perfil} rol={usuario.rol} cuenta={<CuentaMenu conNombre usuario={{ nombre: usuario.nombre, email: usuario.email, rol: usuario.rol }} urlMachea={enMachea ? urlMachea() : undefined} />} />
        </div>
      </div>
      <div data-cromo className="contents">
        <PanelMachi />
      </div>
    </div>
    </ProveedorMachi>
    </ProveedorCalificar>
  );
}
