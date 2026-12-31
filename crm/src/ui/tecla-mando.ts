/** La tecla de los atajos en este computador: ⌘ en Mac, Ctrl en lo demás. Solo se puede saber en el navegador. */
export const teclaMando = (plataforma: string = typeof navigator === "undefined" ? "" : navigator.platform): "Ctrl" | "⌘" =>
  /Mac|iPhone|iPad/.test(plataforma) ? "⌘" : "Ctrl";
