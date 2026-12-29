import { bloques } from "../texto";

/** El texto del contrato, igual en pantalla, en la copia firmada y al imprimir. */
export function Documento({ texto, nivel = 2 }: { texto: string; nivel?: 1 | 2 }) {
  const Titulo = nivel === 1 ? "h1" : "h2";
  const Clausula = nivel === 1 ? "h2" : "h3";
  return (
    <div className="text-[0.95rem] leading-relaxed text-slate-700">
      {bloques(texto).map((b, i) =>
        b.tipo === "titulo" ? (
          <Titulo key={i} className="mb-4 text-xl font-semibold tracking-tight text-balance text-slate-900">
            {b.texto}
          </Titulo>
        ) : b.tipo === "clausula" ? (
          <Clausula key={i} className="mt-6 mb-1.5 break-after-avoid font-semibold text-slate-900">
            {b.texto}
          </Clausula>
        ) : b.tipo === "lista" ? (
          <ul key={i} className="mt-1.5 list-disc space-y-1 pl-5">
            {b.items.map((t, j) => (
              <li key={j}>{t}</li>
            ))}
          </ul>
        ) : (
          <p key={i} className="mt-1.5 [overflow-wrap:anywhere]">
            {b.texto}
          </p>
        ),
      )}
    </div>
  );
}
