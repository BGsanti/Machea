/**
 * La tipografía de la marca de una empresa. Solo se aceptan fuentes de esta lista, que se cargan desde Google Fonts:
 * así un sitio ajeno nunca nos hace cargar un archivo cualquiera, y la política de seguridad de las páginas públicas
 * solo se abre para fonts.googleapis.com y fonts.gstatic.com. Una fuente propia o de pago (que Google no tiene) no
 * entra: la empresa usa la de Machea o elige la más parecida de la lista.
 *
 * Todas existen en Google Fonts con los pesos 400 y 700, que son los que se piden.
 */
export const TIPOGRAFIAS = [
  "Archivo",
  "Barlow",
  "Cabin",
  "Cormorant Garamond",
  "DM Sans",
  "Figtree",
  "Fira Sans",
  "Inter",
  "Josefin Sans",
  "Karla",
  "Lato",
  "Lexend",
  "Libre Baskerville",
  "Lora",
  "Manrope",
  "Merriweather",
  "Montserrat",
  "Mulish",
  "Nunito",
  "Nunito Sans",
  "Open Sans",
  "Oswald",
  "Outfit",
  "Playfair Display",
  "Plus Jakarta Sans",
  "Poppins",
  "PT Sans",
  "Quicksand",
  "Raleway",
  "Roboto",
  "Rubik",
  "Sora",
  "Source Sans 3",
  "Ubuntu",
  "Work Sans",
] as const;

const POR_MINUSCULAS = new Map<string, string>(TIPOGRAFIAS.map((t) => [t.toLowerCase(), t]));

/** El nombre exacto de la lista si `nombre` es una fuente permitida (sin importar mayúsculas), o null. */
export function tipografiaPermitida(nombre: unknown): string | null {
  if (typeof nombre !== "string") return null;
  return POR_MINUSCULAS.get(nombre.trim().replace(/^["']|["']$/g, "").toLowerCase()) ?? null;
}

/** La hoja de estilos de Google Fonts de una fuente permitida (400 y 700). */
export function urlGoogleFonts(familia: string): string {
  return `https://fonts.googleapis.com/css2?family=${encodeURIComponent(familia).replace(/%20/g, "+")}:wght@400;700&display=swap`;
}

/** El valor de `font-family` para esa fuente, con respaldo del sistema. */
export const familiaCss = (familia: string) => `"${familia}", system-ui, -apple-system, "Segoe UI", sans-serif`;
