import { EnlaceBoton } from "@/ui/boton";
import { Icono } from "@/ui/icono";
import { empresaEsInterna } from "../../servidor/consultas";
import { contratoFirmado } from "../datos";
import { estadoContrato, VERSION } from "../texto";

const fecha = new Intl.DateTimeFormat("es-CO", { timeZone: "America/Bogota", day: "numeric", month: "long", year: "numeric" });

/** El contrato en Inicio (solo mientras falte firmarlo) y en Configuración (`siempre`). Si el texto no está aprobado, el cliente no ve nada. */
export async function TarjetaContrato({ siempre = false }: { siempre?: boolean }) {
  const machea = await empresaEsInterna();
  if (machea ? !siempre : estadoContrato() === "apagado") return null;
  const c = machea ? null : await contratoFirmado();
  const alDia = c?.version === VERSION;
  if (alDia && !siempre) return null;
  return (
    <section className="animate-subir flex flex-wrap items-center gap-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm" aria-labelledby="contrato-titulo">
      <span className={`inline-flex size-10 shrink-0 items-center justify-center rounded-full ${alDia ? "bg-emerald-100 text-emerald-700" : "bg-marca-50 text-marca-700"}`}>
        <Icono nombre={alDia ? "Check" : "FileText"} className="size-5" />
      </span>
      <div className="min-w-56 flex-1">
        <h2 id="contrato-titulo" className="text-base font-semibold text-slate-800">
          {machea ? "Contratos de los clientes" : alDia ? "Contrato firmado" : "Firma el contrato de datos"}
        </h2>
        <p className="mt-0.5 text-sm text-slate-500">
          {machea ? "El texto que firman y quiénes ya firmaron." : alDia ? `Lo firmó ${c.firmante} el ${fecha.format(c.firmadoEn)}.` : "Protege los datos de tus leads. Se firma aquí mismo, sin imprimir nada."}
        </p>
      </div>
      <EnlaceBoton href={alDia ? `/contrato/${c.id}` : "/contrato"} variante={machea || alDia ? "secundario" : "primario"}>
        {machea ? "Ver" : alDia ? "Ver contrato" : "Leer y firmar"}
      </EnlaceBoton>
    </section>
  );
}
