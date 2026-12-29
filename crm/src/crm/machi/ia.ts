/**
 * La conexión con el modelo. Groq con GROQ_API_KEY (la misma cuenta de Machi en la página): su contrato le prohíbe entrenar con lo
 * que recibe y no guarda las consultas por defecto (console.groq.com/docs/your-data). Gemini gratis NO se usa aquí: Google puede leer
 * y aprovechar lo que recibe, y esto habla de los leads de los clientes.
 *
 * Sin la clave Machi sigue abriendo, con sus botones y la ayuda, que no necesitan IA.
 */
const DIRECCION = "https://api.groq.com/openai/v1/chat/completions";
const PLAZO_MS = 20_000;
const MAX_FICHAS = 1200;

/** Dólares por millón de fichas: entrada, entrada repetida y salida (console.groq.com/docs/models, 29-dic-2026). */
const PRECIOS: Record<string, [number, number, number]> = {
  "openai/gpt-oss-120b": [0.33, 0.17, 0.71],
  "openai/gpt-oss-20b": [0.17, 0.17, 0.36],
};
/** Un modelo que no está en la tabla se cobra como el más caro, para no quedarnos cortos. */
const PRECIO_DEFECTO = PRECIOS["openai/gpt-oss-120b"]!;

export type Mensaje =
  | { role: "system" | "user"; content: string }
  | { role: "assistant"; content: string | null; tool_calls?: Llamada[] }
  | { role: "tool"; tool_call_id: string; content: string };
export interface Llamada {
  id: string;
  type: "function";
  function: { name: string; arguments: string };
}
export interface Funcion {
  type: "function";
  function: { name: string; description: string; parameters: unknown };
}
export interface Salida {
  texto: string;
  llamadas: Llamada[];
  usd: number;
}

const clave = () => (process.env.GROQ_API_KEY ?? "").trim();
export const iaEncendida = () => clave().length > 0;

/** El modelo principal y, si se agota o falla, el pequeño: en Groq cada uno tiene su propio tope. */
const modelos = () => [...new Set([(process.env.GROQ_MODELO ?? "").trim() || "openai/gpt-oss-120b", "openai/gpt-oss-20b"])];

export class ErrorIA extends Error {
  constructor(readonly motivo: "tope" | "fallo") {
    super(`IA: ${motivo}`);
    this.name = "ErrorIA";
  }
}

interface Uso {
  prompt_tokens?: number;
  completion_tokens?: number;
  prompt_tokens_details?: { cached_tokens?: number } | null;
}
export function costoUsd(modelo: string, u: Uso): number {
  const [entrada, repetida, salida] = PRECIOS[modelo] ?? PRECIO_DEFECTO;
  const cache = Math.min(u.prompt_tokens_details?.cached_tokens ?? 0, u.prompt_tokens ?? 0);
  return (((u.prompt_tokens ?? 0) - cache) * entrada + cache * repetida + (u.completion_tokens ?? 0) * salida) / 1e6;
}

/** Una vuelta con el modelo. En los registros solo queda el motivo del fallo, nunca el texto. */
export async function pedirIA(mensajes: Mensaje[], funciones: Funcion[], llamar: typeof fetch = fetch): Promise<Salida> {
  let tope = false;
  for (const modelo of modelos()) {
    // El segundo intento es para cuando el modelo escribe mal el pedido de una herramienta: Groq contesta 400.
    for (let intento = 0; intento < 2; intento++) {
      let estado = 0;
      try {
        const r = await llamar(DIRECCION, {
          method: "POST",
          headers: { "content-type": "application/json", authorization: `Bearer ${clave()}` },
          body: JSON.stringify({
            model: modelo,
            messages: mensajes,
            ...(funciones.length ? { tools: funciones, tool_choice: "auto" } : {}),
            max_completion_tokens: MAX_FICHAS,
            ...(modelo.includes("gpt-oss") ? { reasoning_effort: "low", include_reasoning: false } : {}),
          }),
          signal: AbortSignal.timeout(PLAZO_MS),
          cache: "no-store",
        });
        estado = r.status;
        if (r.ok) {
          const j = (await r.json()) as { choices?: { finish_reason?: string; message?: { content?: string | null; tool_calls?: Llamada[] } }[]; usage?: Uso };
          const m = j.choices?.[0]?.message;
          const llamadas = (m?.tool_calls ?? []).filter((x) => x?.function?.name);
          const texto = (m?.content ?? "").trim();
          if (texto || llamadas.length) return { texto, llamadas, usd: costoUsd(modelo, j.usage ?? {}) };
        }
      } catch (e) {
        console.warn("[machi] sin respuesta del modelo:", modelo, e instanceof Error ? e.name : "");
        break;
      }
      console.warn("[machi] el modelo respondió", estado, modelo);
      if (estado === 429) tope = true;
      if (estado !== 400 && estado !== 200) break;
    }
  }
  throw new ErrorIA(tope ? "tope" : "fallo");
}
