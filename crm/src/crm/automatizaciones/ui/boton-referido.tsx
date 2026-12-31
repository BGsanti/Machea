import { IconoMarca } from "@/ui/marca-app";

/** Un clic: abre WhatsApp con quien compró y el mensaje de referidos ya escrito. La persona del equipo solo pulsa enviar. */
export function BotonReferido({ href }: { href: string }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-[10px] bg-marca-600 px-3 text-sm font-medium text-white transition-colors hover:bg-marca-700">
      <IconoMarca marca="whatsapp" className="size-3.5" /> Enviar por WhatsApp
    </a>
  );
}
