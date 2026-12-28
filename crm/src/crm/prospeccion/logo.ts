import sharp from "sharp";
import { exigirUrlPublica } from "../servidor/red";

/**
 * El icono de la página de una empresa, reducido a un WebP de unos pocos KB. Lo pide el servidor (nunca el navegador) y solo a
 * direcciones públicas: cada salto de una redirección se vuelve a revisar.
 */
const MAX = 2_000_000;

async function pedir(url: string, saltos = 4): Promise<{ datos: Buffer; url: string; tipo: string } | null> {
  const u = await exigirUrlPublica(url);
  const r = await fetch(u, { redirect: "manual", signal: AbortSignal.timeout(6000), headers: { "User-Agent": "Mozilla/5.0 (compatible; Machea-CRM/1.0)", Accept: "text/html,image/*" } });
  const destino = r.headers.get("location");
  if (r.status >= 300 && r.status < 400 && destino) {
    await r.body?.cancel();
    return saltos > 0 ? pedir(new URL(destino, u).href.replace(/^http:/, "https:"), saltos - 1) : null;
  }
  if (!r.ok || !r.body || Number(r.headers.get("content-length") ?? 0) > MAX) return null;
  const partes: Uint8Array[] = [];
  let total = 0;
  for await (const p of r.body as unknown as AsyncIterable<Uint8Array>) {
    total += p.byteLength;
    if (total > MAX) return null;
    partes.push(p);
  }
  return { datos: Buffer.concat(partes), url: u.href, tipo: r.headers.get("content-type") ?? "" };
}

/** Los iconos que declara la página, del más grande al más pequeño. */
export function iconosDe(html: string, base: string): string[] {
  const lista: { url: string; lado: number }[] = [];
  for (const [etiqueta] of html.matchAll(/<link\b[^>]*>/gi)) {
    const atributo = (n: string) => new RegExp(`\\b${n}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i").exec(etiqueta)?.slice(1).find(Boolean) ?? "";
    const rel = atributo("rel").toLowerCase();
    if (!/\bicon\b|apple-touch-icon/.test(rel) || /mask-icon/.test(rel)) continue;
    try {
      const url = new URL(atributo("href").replace(/&amp;/g, "&"), base);
      if (url.protocol === "http:") url.protocol = "https:";
      if (url.protocol === "https:") lista.push({ url: url.href, lado: rel.includes("apple") ? 180 : Number(/(\d+)x/.exec(atributo("sizes"))?.[1] ?? 32) });
    } catch {
      // un href que no es una dirección: se ignora
    }
  }
  return [...new Set(lista.sort((a, b) => b.lado - a.lado).map((x) => x.url))].slice(0, 4);
}

export async function buscarLogo(sitio: string): Promise<string | null> {
  const pagina = await pedir(sitio).catch(() => null);
  const base = pagina?.url ?? sitio;
  const opciones = [...(pagina ? iconosDe(pagina.datos.toString("utf8"), base) : []), new URL("/apple-touch-icon.png", base).href];
  for (const o of opciones) {
    try {
      const img = await pedir(o);
      if (!img || !/^image\//i.test(img.tipo) || /svg/i.test(img.tipo)) continue;
      const png = await sharp(img.datos, { limitInputPixels: 16_000_000 }).resize(96, 96, { fit: "contain", background: { r: 255, g: 255, b: 255, alpha: 0 } }).png().toBuffer();
      // Un logo blanco no se vería sobre la ficha blanca: ese va sobre fondo oscuro.
      const { channels } = await sharp(await sharp(png).flatten({ background: "#fff" }).toBuffer()).stats();
      const blanco = channels.every((c) => c.mean > 246 && c.stdev < 14);
      const webp = await (blanco ? sharp(png).flatten({ background: "#111c26" }) : sharp(png)).webp({ quality: 82 }).toBuffer();
      return webp.toString("base64");
    } catch {
      // un formato que no se puede leer: se intenta con el siguiente
    }
  }
  return null;
}
