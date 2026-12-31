/** Los indicadores de la pauta. Aparte de pauta.ts para que la pantalla no cargue el lector de CSV. */

export interface BaseIndicadores {
  gasto: number | null;
  /** El gasto de las filas que traen impresiones: lo anotado a mano no las trae y no puede inflar el CPM. */
  gastoImpresiones: number;
  gastoClics: number;
  impresiones: number | null;
  clicsAnuncio: number | null;
  leads: number;
  calificados: number;
  citas: number;
  ventas: number;
  valorVentas: number;
}

/** «3,2×»: por cada peso invertido, cuántos entraron. */
export const veces = (valor: number | null) => (valor === null ? "—" : `${new Intl.NumberFormat("es-CO", { maximumFractionDigits: 1 }).format(valor)}×`);

const entre = (a: number | null, b: number | null) => (a === null || !b ? null : a / b);

/** `comision`: qué parte de cada venta gana la empresa (100 una constructora, ~3 una inmobiliaria). Sin ella no hay retorno. */
export function indicadores(f: BaseIndicadores, comision: number | null) {
  return {
    ctr: f.impresiones ? entre(f.clicsAnuncio, f.impresiones) : null,
    cpc: f.clicsAnuncio ? entre(f.gastoClics, f.clicsAnuncio) : null,
    cpm: f.impresiones ? (f.gastoImpresiones / f.impresiones) * 1000 : null,
    porLead: entre(f.gasto, f.leads),
    porCalificado: entre(f.gasto, f.calificados),
    porCita: entre(f.gasto, f.citas),
    porVenta: entre(f.gasto, f.ventas),
    /** Cuántos pesos ganados por cada peso invertido. */
    retorno: comision && f.gasto && f.valorVentas ? (f.valorVentas * (comision / 100)) / f.gasto : null,
  };
}
