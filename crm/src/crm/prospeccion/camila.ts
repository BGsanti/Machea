import type { ProspectoVista } from "./datos";

/** Lo que empieza por =, +, - o @ Excel lo toma como fórmula: se le antepone un apóstrofo. */
const celda = (v: string | null) => {
  const t = (v ?? "").replace(/[\r\n]+/g, " ");
  return `"${(/^[=+\-@\t]/.test(t) ? `'${t}` : t).replace(/"/g, '""')}"`;
};
const TITULOS = ["Nombre de la empresa", "Teléfono / WhatsApp", "Tipo", "Ciudad", "Sitio"];

/** El archivo que lee `backend/scripts/importar_prospectos.py`. Solo teléfonos de la empresa: nunca el de una persona. */
export function listaParaCamila(elegidas: Pick<ProspectoVista, "id" | "nombre" | "telefonos" | "tipo" | "ciudad" | "sitioWeb" | "noContactar" | "estado">[]): { ids: string[]; csv: string } {
  const van = elegidas.filter((p) => p.telefonos.length && !p.noContactar && ["sin_empezar", "en_secuencia", "sin_respuesta"].includes(p.estado));
  const filas = van.map((p) => [p.nombre, p.telefonos.find((t) => t.startsWith("3")) ?? p.telefonos[0]!, p.tipo === "constructora" ? "Constructora" : "Inmobiliaria", p.ciudad, p.sitioWeb].map(celda).join(","));
  return { ids: van.map((p) => p.id), csv: `\uFEFF${[TITULOS.map(celda).join(","), ...filas].join("\r\n")}\r\n` };
}
