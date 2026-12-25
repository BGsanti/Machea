/**
 * El catálogo de canales conocidos: por dónde le puede llegar un lead a una inmobiliaria o constructora. Puro, sirve en el
 * servidor y en el navegador. `fuentes` son los utm_source con que se anuncia cada uno y `sitios` los dominios desde donde
 * llega la persona: con ellos el CRM reconoce el canal solo (clasificar.ts).
 */
export type TipoCanal = "pauta" | "portal" | "redes" | "buscador" | "whatsapp" | "llamada" | "correo" | "web" | "referido" | "presencial" | "otro";

export const TIPOS_CANAL: Record<TipoCanal, { etiqueta: string; icono: string; ayuda: string }> = {
  pauta: { etiqueta: "Campañas pagas", icono: "Megaphone", ayuda: "Meta, Google, TikTok: se sabe la campaña, el conjunto y el anuncio." },
  portal: { etiqueta: "Portales inmobiliarios", icono: "Store", ayuda: "Metrocuadrado, Fincaraíz, Ciencuadras y otros." },
  redes: { etiqueta: "Redes sin pauta", icono: "Share2", ayuda: "La biografía, una publicación o un mensaje, sin campaña." },
  buscador: { etiqueta: "Buscadores", icono: "Search", ayuda: "Te encontró buscando en Google, sin anuncio." },
  whatsapp: { etiqueta: "WhatsApp", icono: "MessageCircle", ayuda: "Un enlace de WhatsApp con su propio código." },
  llamada: { etiqueta: "Llamadas", icono: "PhoneCall", ayuda: "Te llamó o lo llamaste." },
  correo: { etiqueta: "Correo", icono: "Mail", ayuda: "Correos masivos o de un asesor." },
  web: { etiqueta: "Tu sitio y otros sitios", icono: "Monitor", ayuda: "Venía navegando en una página web." },
  referido: { etiqueta: "Referidos", icono: "Users", ayuda: "Alguien lo recomendó." },
  presencial: { etiqueta: "En persona", icono: "MapPin", ayuda: "Sala de ventas, feria, valla o volante." },
  otro: { etiqueta: "Otros", icono: "Tag", ayuda: "Lo que no encaja en los demás." },
};
export const esTipoCanal = (v: unknown): v is TipoCanal => typeof v === "string" && Object.hasOwn(TIPOS_CANAL, v);

export interface CanalConocido {
  clave: string;
  nombre: string;
  tipo: TipoCanal;
  fuentes?: string[];
  sitios?: string[];
}

export const CANALES_CONOCIDOS: CanalConocido[] = [
  { clave: "meta_ads", nombre: "Meta Ads (Facebook e Instagram)", tipo: "pauta" },
  { clave: "google_ads", nombre: "Google Ads", tipo: "pauta" },
  { clave: "tiktok_ads", nombre: "TikTok Ads", tipo: "pauta" },
  { clave: "metrocuadrado", nombre: "Metrocuadrado", tipo: "portal", fuentes: ["metrocuadrado", "metro_cuadrado", "metro-cuadrado", "m2"], sitios: ["metrocuadrado.com"] },
  { clave: "fincaraiz", nombre: "Fincaraíz", tipo: "portal", fuentes: ["fincaraiz", "finca_raiz", "finca-raiz", "fincaraíz"], sitios: ["fincaraiz.com.co"] },
  { clave: "ciencuadras", nombre: "Ciencuadras", tipo: "portal", fuentes: ["ciencuadras", "cien_cuadras", "cien-cuadras"], sitios: ["ciencuadras.com"] },
  { clave: "properati", nombre: "Properati", tipo: "portal", fuentes: ["properati"], sitios: ["properati.com.co", "properati.com"] },
  { clave: "mercadolibre", nombre: "Mercado Libre Inmuebles", tipo: "portal", fuentes: ["mercadolibre", "mercado_libre", "meli"], sitios: ["mercadolibre.com.co"] },
  { clave: "marketplace", nombre: "Facebook Marketplace", tipo: "portal", fuentes: ["marketplace", "facebook_marketplace", "fb_marketplace"] },
  { clave: "facebook_instagram", nombre: "Facebook e Instagram (sin campaña)", tipo: "redes", fuentes: ["facebook", "instagram", "fb", "ig", "meta", "msg", "messenger", "threads"], sitios: ["facebook.com", "instagram.com", "messenger.com", "threads.net"] },
  { clave: "tiktok", nombre: "TikTok (sin campaña)", tipo: "redes", fuentes: ["tiktok"], sitios: ["tiktok.com"] },
  { clave: "youtube", nombre: "YouTube", tipo: "redes", fuentes: ["youtube"], sitios: ["youtube.com", "youtu.be"] },
  { clave: "linkedin", nombre: "LinkedIn", tipo: "redes", fuentes: ["linkedin"], sitios: ["linkedin.com", "lnkd.in"] },
  { clave: "google", nombre: "Google (búsqueda)", tipo: "buscador", fuentes: ["google", "gmb", "google_my_business"], sitios: ["google.com", "google.com.co"] },
  { clave: "otros_buscadores", nombre: "Otros buscadores", tipo: "buscador", fuentes: ["bing", "yahoo", "duckduckgo"], sitios: ["bing.com", "yahoo.com", "duckduckgo.com", "ecosia.org"] },
  { clave: "whatsapp", nombre: "WhatsApp", tipo: "whatsapp", fuentes: ["whatsapp", "wa", "wsp", "wpp"], sitios: ["whatsapp.com", "wa.me"] },
  { clave: "llamada", nombre: "Llamadas", tipo: "llamada", fuentes: ["llamada", "telefono", "call"] },
  { clave: "correo", nombre: "Correo", tipo: "correo", fuentes: ["email", "correo", "mail", "newsletter", "mailing"], sitios: ["mail.google.com", "outlook.live.com", "outlook.office.com"] },
  { clave: "otros_sitios", nombre: "Tu sitio y otras páginas", tipo: "web" },
  { clave: "referidos", nombre: "Referidos", tipo: "referido", fuentes: ["referido", "referidos"] },
  { clave: "sala_ventas", nombre: "Sala de ventas y ferias", tipo: "presencial", fuentes: ["sala", "sala_de_ventas", "feria", "valla", "volante", "qr"] },
];

export const canalConocido = (clave: string | null | undefined): CanalConocido | undefined => CANALES_CONOCIDOS.find((c) => c.clave === clave);

/** El código de un canal: 8 letras o números. Es lo que va en ?mc=… y en «(Ref. …)» del mensaje de WhatsApp. */
export const esCodigoCanal = (v: unknown): v is string => typeof v === "string" && /^[a-z0-9]{6,12}$/.test(v);

export const PERIODOS_CANALES = [7, 30, 90] as const;
export type PeriodoCanales = (typeof PERIODOS_CANALES)[number];
