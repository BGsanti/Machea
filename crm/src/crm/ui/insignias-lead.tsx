import clsx from "clsx";
import { Insignia } from "@/ui/basicos";
import { Icono } from "@/ui/icono";
import { iniciales } from "../formato";
import { estadosCandidato, valoraciones } from "../opciones";

/** El estado del lead: píldora con ícono. «Calificado» es la única llena. */
export function InsigniaEstado({ estado }: { estado: unknown }) {
  const o = estadosCandidato.find((x) => x.valor === estado);
  return o ? (
    <Insignia color={o.color} icono={o.icono}>
      {o.etiqueta}
    </Insignia>
  ) : null;
}

/** La temperatura: ícono y texto, sin píldora. */
export function InsigniaTemperatura({ valor }: { valor: unknown }) {
  const o = valoraciones.find((x) => x.valor === valor);
  return o ? (
    <Insignia color={o.color} icono={o.icono} simple>
      {o.etiqueta}
    </Insignia>
  ) : null;
}

const TAMANOS = {
  sm: { caja: "size-8 text-[11px]", sello: "size-4 -right-1 -bottom-1", icono: "size-3" },
  md: { caja: "size-11 text-sm", sello: "size-5 -right-1 -bottom-1", icono: "size-3.5" },
  lg: { caja: "size-14 text-lg", sello: "size-6 -right-1 -bottom-1", icono: "size-4" },
} as const;

/** Las iniciales del lead. Si calificó llevan el sello verde: se reconoce sin leer el estado. */
export function AvatarLead({ nombre, estado, tamano = "sm" }: { nombre: string; estado: unknown; tamano?: keyof typeof TAMANOS }) {
  const t = TAMANOS[tamano];
  const si = estado === "calificado";
  const no = estado === "no_calificado";
  return (
    <span aria-hidden className={clsx("relative inline-flex shrink-0 items-center justify-center rounded-full font-semibold", t.caja, si ? "bg-si-suave text-si-texto ring-2 ring-si" : no ? "bg-slate-100 text-slate-400" : "bg-slate-100 text-slate-600")}>
      {iniciales(nombre)}
      {si ? (
        <span className={clsx("animate-sello absolute inline-flex items-center justify-center rounded-full bg-si text-si-sobre ring-2 ring-white", t.sello)}>
          <Icono nombre="Check" className={t.icono} />
        </span>
      ) : null}
    </span>
  );
}
