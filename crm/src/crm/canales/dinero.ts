import { formatoMoneda } from "../formato";

/** «$ 1,5 M» o «$ 38.200». Con un decimal: en el costo de un lead, 1,5 y 2 millones no son lo mismo. */
export function dinero(valor: number, moneda: string): string {
  if (Math.abs(valor) >= 1_000_000) return `$ ${new Intl.NumberFormat("es-CO", { maximumFractionDigits: 1 }).format(valor / 1_000_000)} M`;
  return formatoMoneda(Math.round(valor), moneda);
}
