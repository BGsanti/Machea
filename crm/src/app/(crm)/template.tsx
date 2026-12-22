/** Cada cambio de pestaña monta una página nueva: entra con el ascenso suave de la landing en vez de aparecer de golpe. */
export default function Plantilla({ children }: { children: React.ReactNode }) {
  return <div className="pagina-entra flex min-h-0 flex-1 flex-col">{children}</div>;
}
