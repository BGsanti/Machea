/**
 * Ayuda para elegir los colores de la marca cuando los que trajo el sitio no incluyen el correcto: sacar los colores
 * del propio logo. Función pura (sin DOM): la usa el panel.
 */

const aHex = (r: number, g: number, b: number) => `#${[r, g, b].map((c) => Math.round(c).toString(16).padStart(2, "0")).join("")}`;

/**
 * Los colores más característicos de una imagen (RGBA, 4 bytes por píxel): ignora lo transparente y lo casi blanco
 * (fondos), prefiere los colores vivos sobre los grises, y no repite tonos casi iguales. Devuelve #rrggbb, el más
 * representativo primero.
 */
export function coloresDominantes(pixeles: ArrayLike<number>, cuantos = 6): string[] {
  const cubos = new Map<number, { n: number; r: number; g: number; b: number }>();
  for (let i = 0; i + 3 < pixeles.length; i += 4) {
    const [r, g, b, a] = [pixeles[i]!, pixeles[i + 1]!, pixeles[i + 2]!, pixeles[i + 3]!];
    if (a < 128 || Math.min(r, g, b) > 235) continue;
    const llave = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
    const c = cubos.get(llave) ?? { n: 0, r: 0, g: 0, b: 0 };
    c.n += 1;
    c.r += r;
    c.g += g;
    c.b += b;
    cubos.set(llave, c);
  }
  const candidatos = [...cubos.values()]
    .map((c) => {
      const [r, g, b] = [c.r / c.n, c.g / c.n, c.b / c.n];
      const viveza = (Math.max(r, g, b) - Math.min(r, g, b)) / 255;
      return { hex: aHex(r, g, b), r, g, b, peso: c.n * (1 + viveza * 2) };
    })
    .sort((x, y) => y.peso - x.peso);
  const elegidos: typeof candidatos = [];
  for (const c of candidatos) {
    if (elegidos.every((e) => Math.hypot(e.r - c.r, e.g - c.g, e.b - c.b) > 60)) elegidos.push(c);
    if (elegidos.length >= cuantos) break;
  }
  return elegidos.map((e) => e.hex);
}
