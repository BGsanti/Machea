import clsx from "clsx";
import type { StaticImageData } from "next/image";
import bitrix24 from "./marcas/bitrix24.png";
import ciencuadras from "./marcas/ciencuadras.png";
import claude from "./marcas/claude.svg";
import domus from "./marcas/domus.png";
import facebook from "./marcas/facebook.svg";
import fincaraiz from "./marcas/fincaraiz.png";
import gohighlevel from "./marcas/gohighlevel.png";
import google from "./marcas/google.png";
import googleads from "./marcas/googleads.svg";
import hubspot from "./marcas/hubspot.svg";
import instagram from "./marcas/instagram.svg";
import kommo from "./marcas/kommo.png";
import linkedin from "./marcas/linkedin.png";
import mercadolibre from "./marcas/mercadolibre.png";
import meta from "./marcas/meta.svg";
import metrocuadrado from "./marcas/metrocuadrado.png";
import pipedrive from "./marcas/pipedrive.png";
import salesforce from "./marcas/salesforce.svg";
import sinco from "./marcas/sinco.png";
import smarthome from "./marcas/smarthome.png";
import tiktok from "./marcas/tiktok.svg";
import wasi from "./marcas/wasi.png";
import whatsapp from "./marcas/whatsapp.svg";
import youtube from "./marcas/youtube.svg";
import zoho from "./marcas/zoho.png";

/**
 * Los iconos reales de otras aplicaciones, sin cambiarles la forma ni el color. Salen del sitio de cada marca o de Simple
 * Icons (ver marcas/LEEME.md) y se sirven desde aquí: no se le pide nada a otro servidor.
 */
const MARCAS = { bitrix24, ciencuadras, claude, domus, facebook, fincaraiz, gohighlevel, google, googleads, hubspot, instagram, kommo, linkedin, mercadolibre, meta, metrocuadrado, pipedrive, salesforce, sinco, smarthome, tiktok, wasi, whatsapp, youtube, zoho } satisfies Record<string, StaticImageData>;
export type Marca = keyof typeof MARCAS;

/** Los que ya traen su propio fondo: llenan la ficha. Los demás van sobre blanco, también en modo oscuro. */
const CON_FONDO = new Set<string>(["bitrix24", "fincaraiz", "gohighlevel", "kommo", "linkedin", "mercadolibre"] satisfies Marca[]);

const CANALES: Record<string, Marca> = {
  meta_ads: "meta",
  google_ads: "googleads",
  tiktok_ads: "tiktok",
  marketplace: "facebook",
  facebook_instagram: "facebook",
};

export const esMarca = (v: string | null | undefined): v is Marca => Boolean(v) && Object.hasOwn(MARCAS, v!);
/** La marca de un canal conocido (`canales.clave`), o null si no es de ninguna: llamadas, referidos, sala de ventas. */
export const marcaDeCanal = (clave: string | null | undefined): Marca | null => (clave ? (CANALES[clave] ?? (esMarca(clave) ? clave : null)) : null);

const TAMANOS = {
  xs: ["size-5 rounded-[5px]", "size-3.5"],
  sm: ["size-7 rounded-[7px]", "size-4"],
  md: ["size-11 rounded-xl", "size-6.5"],
  lg: ["size-14 rounded-2xl", "size-8"],
} as const;

/** Solo el dibujo, para ir dentro de un botón o al lado de un título. El nombre siempre va escrito al lado. */
export function IconoMarca({ marca, className = "size-4" }: { marca: Marca; className?: string }) {
  // eslint-disable-next-line @next/next/no-img-element -- son de 1 a 9 KB: no hay nada que optimizar
  return <img src={MARCAS[marca].src} alt="" aria-hidden draggable={false} className={clsx("shrink-0 object-contain", className)} />;
}

/** El icono en su ficha, como en la pantalla del teléfono. */
export function FichaMarca({ marca, tamano = "md", className }: { marca: Marca; tamano?: keyof typeof TAMANOS; className?: string }) {
  const [caja, dibujo] = TAMANOS[tamano];
  const lleno = CON_FONDO.has(marca);
  return (
    <span className={clsx("inline-flex shrink-0 items-center justify-center overflow-hidden", caja, className)} style={lleno ? undefined : { backgroundColor: "#fff", boxShadow: "inset 0 0 0 1px rgb(15 23 42 / 0.1)" }}>
      <IconoMarca marca={marca} className={lleno ? "size-full" : dibujo} />
    </span>
  );
}
