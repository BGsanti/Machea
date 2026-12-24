"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { avisar } from "@/ui/avisos";
import { Boton } from "@/ui/boton";
import { Icono } from "@/ui/icono";
import { activarCaptacion } from "../servidor";

const RAIZ = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

/** Un bloque de código de una línea (o varias) con su botón de copiar. */
export function Copiable({ texto, etiqueta }: { texto: string; etiqueta: string }) {
  return (
    <div className="group/codigo relative">
      <pre className="desplazable overflow-x-auto rounded-lg bg-slate-900 px-3.5 py-3 pr-24 text-[12px] leading-relaxed text-slate-100">
        <code>{texto}</code>
      </pre>
      <Boton
        tamano="sm"
        icono="Copy"
        className="absolute top-2 right-2"
        onClick={async () => {
          await navigator.clipboard.writeText(texto).catch(() => undefined);
          avisar(`${etiqueta} copiado.`);
        }}
      >
        Copiar
      </Boton>
    </div>
  );
}

const PASOS = [
  {
    id: "script",
    titulo: "Pegar un script (lo más fácil)",
    texto: "Funciona con WordPress, Elementor, Wix, Webflow o HTML. Se pega una sola vez y copia cada formulario que se envíe, sin cambiar lo que ya hace.",
  },
  {
    id: "webhook",
    titulo: "Conectar por webhook (Zapier, Make, Elementor Pro)",
    texto: "Cada envío llega a esta dirección. No hace falta tocar el sitio.",
  },
] as const;

/**
 * «Conecte su formulario actual»: el paquete para que el formulario que la empresa ya tiene en su sitio mande sus leads al
 * CRM. Dos caminos: un script que se pega una vez, o un webhook. `clave` solo llega si quien mira es administrador.
 */
export function ConectarFormulario({ slug, clave }: { slug: string; clave: string | null }) {
  const [camino, setCamino] = useState<(typeof PASOS)[number]["id"]>("script");
  const [origen, setOrigen] = useState("https://www.machea.co");
  // El origen real (en local no es machea.co) se conoce solo en el navegador.
  useEffect(() => setOrigen(window.location.origin), []);
  const base = `${origen}${RAIZ}/api/captar/${slug}`;
  const script = `<script src="${base}/script.js" defer></script>`;
  const scriptProyecto = `<script src="${base}/script.js" data-proyecto="Nombre de su proyecto" data-llamar="si" defer></script>`;
  const webhook = clave ? `${base}?clave=${clave}` : `${base}?clave=PIDA_LA_CLAVE_A_UN_ADMINISTRADOR`;
  const paso = PASOS.find((p) => p.id === camino)!;

  return (
    <div className="space-y-4">
      <div role="tablist" aria-label="Cómo conectarlo" className="grid gap-2 sm:grid-cols-2">
        {PASOS.map((p, i) => (
          <button
            key={p.id}
            type="button"
            role="tab"
            aria-selected={camino === p.id}
            onClick={() => setCamino(p.id)}
            className={`rounded-xl border px-4 py-3 text-left transition-[border-color,background-color,box-shadow] duration-150 ${
              camino === p.id ? "border-marca-500 bg-marca-50 shadow-sm" : "border-slate-200 bg-white hover:border-slate-300"
            }`}
          >
            <span className="flex items-center gap-2 text-sm font-semibold text-slate-800">
              <span className={`inline-flex size-5 items-center justify-center rounded-full text-[11px] font-bold ${camino === p.id ? "bg-marca-500 text-white" : "bg-slate-200 text-slate-600"}`}>{i + 1}</span>
              {p.titulo}
            </span>
          </button>
        ))}
      </div>

      <div key={camino} role="tabpanel" className="animate-subir space-y-3">
        <p className="text-sm text-slate-600">{paso.texto}</p>

        {camino === "script" ? (
          <>
            <Copiable texto={script} etiqueta="El script" />
            <ol className="space-y-1.5 text-sm text-slate-600">
              <li>
                <b className="text-slate-800">WordPress:</b> Apariencia → Editor (o el plugin «WPCode») → pegue el script antes de <code className="rounded bg-slate-100 px-1">&lt;/body&gt;</code>.
              </li>
              <li>
                <b className="text-slate-800">Elementor:</b> agregue un widget «HTML» en la página del formulario y pegue el script.
              </li>
              <li>
                <b className="text-slate-800">Wix:</b> Configuración → Código personalizado → Agregar código → pegue el script y elija «Cuerpo - final».
              </li>
              <li>
                <b className="text-slate-800">Webflow o HTML propio:</b> pegue el script en el código de la página, antes de cerrar el cuerpo.
              </li>
            </ol>
            <details className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-600">
              <summary className="cursor-pointer font-medium text-slate-700">Para un formulario de un proyecto concreto (y que lo llamen)</summary>
              <p className="mt-2">
                Si el formulario es de un solo proyecto, dígale a Machea cuál es. Con <code className="rounded bg-white px-1">data-llamar=&quot;si&quot;</code> la persona es llamada al enviarlo, siempre dentro de
                lo que permita la ley. El nombre debe ser idéntico al de su catálogo.
              </p>
              <div className="mt-2">
                <Copiable texto={scriptProyecto} etiqueta="El script" />
              </div>
            </details>
            <p className="flex items-start gap-2 rounded-lg bg-emerald-50 px-3.5 py-2.5 text-[13px] text-emerald-900">
              <Icono nombre="ShieldCheck" className="mt-0.5 size-4 shrink-0" />
              <span>
                Si su formulario no tiene una casilla de autorización de datos, el script agrega una obligatoria y sin marcar. Sin autorización no se guarda ni se llama a nadie.
              </span>
            </p>
          </>
        ) : (
          <>
            <Copiable texto={webhook} etiqueta="La dirección" />
            {!clave ? <p className="text-sm text-amber-700">La clave solo la ve un administrador de su cuenta.</p> : null}
            <ol className="space-y-1.5 text-sm text-slate-600">
              <li>
                <b className="text-slate-800">Método:</b> POST. <b className="text-slate-800">Formato:</b> JSON o formulario (<code className="rounded bg-slate-100 px-1">x-www-form-urlencoded</code>).
              </li>
              <li>
                <b className="text-slate-800">Campos:</b> <code className="rounded bg-slate-100 px-1">nombre</code>, <code className="rounded bg-slate-100 px-1">telefono</code>, <code className="rounded bg-slate-100 px-1">correo</code>,{" "}
                <code className="rounded bg-slate-100 px-1">mensaje</code>, <code className="rounded bg-slate-100 px-1">interes</code> y <code className="rounded bg-slate-100 px-1">autoriza</code> (obligatorio: «si» o «on»). También entiende
                «Teléfono», «Celular», «Email», «Acepto»…
              </li>
              <li>
                <b className="text-slate-800">Zapier o Make:</b> acción «Webhooks → POST», pegue la dirección y asigne cada campo. <b className="text-slate-800">Elementor Pro:</b> Acciones después del envío → Webhook.
              </li>
              <li>
                <b className="text-slate-800">Respuesta:</b> <code className="rounded bg-slate-100 px-1">{`{"ok": true}`}</code> si entró; un 400 con el motivo si faltó algo.
              </li>
            </ol>
            <p className="flex items-start gap-2 rounded-lg bg-amber-50 px-3.5 py-2.5 text-[13px] text-amber-900">
              <Icono nombre="Info" className="mt-0.5 size-4 shrink-0" />
              <span>La dirección lleva la clave de su empresa: trátela como una contraseña y no la publique en su sitio.</span>
            </p>
          </>
        )}
      </div>
    </div>
  );
}

/** Una empresa que aún no subió proyectos no tiene dirección: un clic la crea. */
export function ActivarConexion() {
  const router = useRouter();
  const [pendiente, iniciar] = useTransition();
  return (
    <div className="flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between">
      <p className="text-sm text-slate-600">Para conectar el formulario de su sitio primero se crea la dirección de su empresa en Machea. Es un clic y no publica nada.</p>
      <Boton
        variante="primario"
        icono="Plug"
        cargando={pendiente}
        onClick={() =>
          iniciar(async () => {
            const r = await activarCaptacion();
            if (r.ok) router.refresh();
            else avisar(r.mensaje ?? "No se pudo activar. Intente de nuevo.");
          })
        }
      >
        Activar la conexión
      </Boton>
    </div>
  );
}
