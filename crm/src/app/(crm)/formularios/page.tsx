import type { Metadata } from "next";
import Link from "next/link";
import { requerirPagina } from "@/auth/sesion";
import { EnlaceAnuncio } from "@/crm/canales/ui/enlace-anuncio";
import { estadoDePasos, formularioDeProyectos, listarCatalogo, marcaDeLaEmpresa } from "@/crm/catalogo/datos";
import { ActivarConexion, ConectarFormulario } from "@/crm/catalogo/ui/conectar-formulario";
import { CopiarEnlace } from "@/crm/catalogo/ui/copiar-enlace";
import { PasosFormulario } from "@/crm/catalogo/ui/pasos";
import { ProyectosConFotos } from "@/crm/catalogo/ui/proyectos-con-fotos";
import { urlDelMatch } from "@/crm/catalogo/ui/publico";
import { claveDeCaptacion } from "@/crm/quiz/captacion";
import { completarFormularios, matchDeLaEmpresa } from "@/crm/quiz/panel";
import { Insignia, Tarjeta } from "@/ui/basicos";
import { clasesBoton } from "@/ui/boton";
import { Icono } from "@/ui/icono";

export const metadata: Metadata = { title: "Formularios" };

const LISTO = "bg-emerald-100 text-emerald-800";
const AVISO = "bg-amber-100 text-amber-800";

/**
 * Los formularios de la empresa. Ya no se arman a mano: salen de su catálogo. Un formulario GENERAL de match (con el % de
 * compatibilidad) y uno por proyecto, para pautar cada apartamento. Se editan las preguntas del general y el texto del de
 * proyecto, pero no se "crean": suba o cambie el catálogo y se actualizan solos.
 */
export default async function PaginaFormularios() {
  const usuario = await requerirPagina("formularios");
  // Una empresa que subió su catálogo antes de que el formulario de proyecto se publicara solo: se pone al día aquí.
  const previa = await marcaDeLaEmpresa();
  if (previa.catalogoSlug) await completarFormularios(usuario.empresaId, usuario.id, previa.nombre);
  const [hechos, catalogo, marca, deProyecto, match] = await Promise.all([estadoDePasos(), listarCatalogo(), marcaDeLaEmpresa(), formularioDeProyectos(), matchDeLaEmpresa()]);
  const activos = catalogo.filter((p) => p.activo);
  const enMatch = activos.filter((p) => !p.motivoFueraDelMatch);
  const slug = marca.catalogoSlug;

  return (
    <main className="desplazable min-h-0 flex-1 overflow-y-auto p-4">
      <div className="animate-subir mx-auto max-w-5xl space-y-4">
        <PasosFormulario hechos={hechos} />
        <header className="rounded-xl border border-slate-200 bg-white px-5 py-4 shadow-sm">
          <h1 className="text-xl font-semibold text-slate-800">Formularios</h1>
          <p className="mt-0.5 text-sm text-slate-500">
            Tus formularios salen de tu catálogo: uno general para encontrar el proyecto ideal con el % de match y uno por proyecto. Sube o cambia tus proyectos y se actualizan solos.
          </p>
        </header>

        {!activos.length || !slug ? (
          <section className="rounded-xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
            <span className="mx-auto inline-flex size-14 items-center justify-center rounded-full bg-marca-50 text-marca-700">
              <Icono nombre="FileSpreadsheet" className="size-7" />
            </span>
            <h2 className="mt-4 text-lg font-semibold text-slate-800">Empieza subiendo tus proyectos</h2>
            <p className="mx-auto mt-1 max-w-md text-sm text-slate-500">Carga tu catálogo en CSV, Excel o JSON y se crean tu formulario general y el de cada proyecto.</p>
            <Link href="/formularios/proyectos" className={`${clasesBoton("primario")} mt-5 inline-flex`}>
              Subir mis proyectos
            </Link>
          </section>
        ) : (
          <>
            <Tarjeta
              titulo="Formulario general (match)"
              icono={<Icono nombre="Sparkles" className="size-4 text-marca-700" />}
              acciones={<Insignia color={enMatch.length ? LISTO : AVISO}>{enMatch.length ? "Publicado" : "Sin proyectos para el match"}</Insignia>}
            >
              <p className="text-sm text-slate-600">
                La persona responde unas preguntas y el modelo le muestra cuáles de tus proyectos le encajan, con el % de match. {enMatch.length}{" "}
                {enMatch.length === 1 ? "proyecto puntúa" : "proyectos puntúan"}.
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <CopiarEnlace ruta={urlDelMatch(slug)} />
                <EnlaceAnuncio ruta={urlDelMatch(slug)} nombre="Formulario general" />
                <a href={urlDelMatch(slug)} target="_blank" rel="noopener" className={clasesBoton("secundario", "sm")}>
                  <Icono nombre="ExternalLink" className="size-3.5" /> Verlo
                </a>
                <Link href="/formularios/match" className={clasesBoton("secundario", "sm")}>
                  <Icono nombre="Pencil" className="size-3.5" /> Editar preguntas
                </Link>
              </div>
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3">
                <p className="text-sm text-slate-600">Tu catálogo: la página con todos tus proyectos, para mandarla por WhatsApp.</p>
                <span className="flex flex-wrap gap-2">
                  <CopiarEnlace ruta={`/c/${slug}`} etiqueta="Copiar enlace del catálogo" />
                  <a href={`/c/${slug}`} target="_blank" rel="noopener" className={clasesBoton("secundario", "sm")}>
                    <Icono nombre="Building2" className="size-3.5" /> Verlo
                  </a>
                </span>
              </div>
            </Tarjeta>

            <Tarjeta
              titulo="Formulario de cada proyecto"
              icono={<Icono nombre="ClipboardList" className="size-4 text-marca-700" />}
              acciones={<Insignia color={deProyecto?.estado === "activo" ? LISTO : AVISO}>{deProyecto?.estado === "activo" ? "Publicado" : "Pausado"}</Insignia>}
            >
              <p className="text-sm text-slate-600">
                Cada proyecto tiene su página con un formulario corto (nombre, correo, teléfono y la llamada) para pautar un solo apartamento. Es el mismo formulario en todas.
                {deProyecto ? ` ${deProyecto.envios} ${deProyecto.envios === 1 ? "respuesta" : "respuestas"} hasta hoy.` : ""}
              </p>
              <ProyectosConFotos proyectos={activos} />
            </Tarjeta>
          </>
        )}

        <Tarjeta titulo="Conecta el formulario que ya tienes en tu sitio" icono={<Icono nombre="Plug" className="size-4 text-marca-700" />}>
          <p className="mb-3 text-sm text-slate-600">
            ¿Tu sitio ya tiene un formulario de contacto? No tienes que cambiarlo: haz que mande una copia de cada envío a tu CRM y los leads llegan aquí, con su autorización guardada.
          </p>
          {slug ? <ConectarFormulario slug={slug} clave={usuario.rol === "admin" ? claveDeCaptacion(slug) : null} /> : <ActivarConexion />}
        </Tarjeta>
      </div>
    </main>
  );
}
