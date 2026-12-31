/**
 * La conexión con el modelo, con respaldo: si un proveedor llegó a su tope o falla, sigue el siguiente. Se enciende el que tenga su
 * clave en Vercel; con uno basta.
 *
 * Solo entran proveedores que no entrenan con lo que reciben, porque esto habla de los leads de los clientes: Groq
 * (console.groq.com/docs/your-data), Vercel AI Gateway con `disallowPromptTraining`, Cloudflare (Workers AI, data usage) y Cerebras
 * (terms of service). Por eso no están Gemini gratis ni Mistral gratis. NVIDIA tampoco: lo gratis es para prototipos.
 *
 * Una sola clave por proveedor: los topes son por organización y Groq prohíbe abrir varias cuentas para sumarlos.
 *
 * Sin ninguna clave Machi sigue abriendo, con sus botones y la ayuda, que no necesitan IA.
 */
const PLAZO_MS = 20_000;
/** Lo que se aparta para la respuesta también cuenta para el tope. Solo los formularios y los encargos de agente son largos. */
const fichasDe = (f: Funcion[]) => (f.some((x) => ["preparar_agente", "crear_formulario"].includes(x.function.name)) ? 1200 : 700);
/** Si todos están al tope pero uno vuelve ya, se espera en vez de fallar. */
const ESPERA_MAX_MS = 8_000;
/** Pasado esto no se prueba otro: la función de Vercel dura 60 segundos. */
const TODO_MS = 30_000;

type Precio = [entrada: number, repetida: number, salida: number];
/** Dólares por millón de fichas (páginas de precios de cada proveedor, 31-dic-2026). */
const PRECIOS: Record<string, Precio> = {
  "openai/gpt-oss-120b": [0.33, 0.17, 0.71],
  "openai/gpt-oss-20b": [0.17, 0.17, 0.36],
  "qwen/qwen3.8-27b": [0.8, 0.8, 4],
  "@cf/openai/gpt-oss-120b": [0.35, 0.35, 0.75],
};
const PRECIO_DEFECTO: Precio = [0.35, 0.35, 0.75];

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

interface Ruta {
  proveedor: string;
  url: string;
  clave: string;
  modelo: string;
  extra?: Record<string, unknown>;
}
const env = (k: string) => (process.env[k] ?? "").trim();
const GPT_OSS = { reasoning_effort: "low" };

/** A quién se le pregunta, en orden. Primero el modelo bueno en cada proveedor; los más flojos, al final. */
function rutas(): Ruta[] {
  const groq = (modelo: string, extra?: Ruta["extra"]): Ruta => ({ proveedor: "groq", url: "https://api.groq.com/openai/v1/chat/completions", clave: env("GROQ_API_KEY"), modelo, extra: extra ?? (modelo.includes("gpt-oss") ? { ...GPT_OSS, include_reasoning: false } : {}) });
  const principal = env("GROQ_MODELO") || "openai/gpt-oss-120b";
  const cuenta = env("CLOUDFLARE_ACCOUNT_ID");
  const todas: Ruta[] = [
    groq(principal),
    { proveedor: "vercel", url: "https://ai-gateway.vercel.sh/v1/chat/completions", clave: env("AI_GATEWAY_API_KEY"), modelo: "openai/gpt-oss-120b", extra: { ...GPT_OSS, providerOptions: { gateway: { disallowPromptTraining: true } } } },
    { proveedor: "cloudflare", url: `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(cuenta)}/ai/v1/chat/completions`, clave: cuenta && env("CLOUDFLARE_AI_TOKEN"), modelo: "@cf/openai/gpt-oss-120b", extra: GPT_OSS },
    { proveedor: "cerebras", url: "https://api.cerebras.ai/v1/chat/completions", clave: env("CEREBRAS_API_KEY"), modelo: "gpt-oss-120b", extra: GPT_OSS },
    // En Groq cada modelo tiene su propio tope.
    ...(principal === "openai/gpt-oss-20b" ? [] : [groq("openai/gpt-oss-20b")]),
    ...(principal === "qwen/qwen3.8-27b" ? [] : [groq("qwen/qwen3.8-27b", { reasoning_effort: "none" })]),
  ];
  return todas.filter((r) => r.clave);
}
export const iaEncendida = () => rutas().length > 0;

export class ErrorIA extends Error {
  constructor(
    readonly motivo: "tope" | "fallo",
    /** En cuánto vuelve a haber cupo. */
    readonly esperaMs = 0,
  ) {
    super(`IA: ${motivo}`);
    this.name = "ErrorIA";
  }
}

interface Uso {
  prompt_tokens?: number;
  completion_tokens?: number;
  prompt_tokens_details?: { cached_tokens?: number } | null;
}
const repetidas = (u: Uso) => Math.min(u.prompt_tokens_details?.cached_tokens ?? 0, u.prompt_tokens ?? 0);
export function costoUsd(modelo: string, u: Uso): number {
  const [entrada, repetida, salida] = PRECIOS[modelo] ?? PRECIO_DEFECTO;
  return (((u.prompt_tokens ?? 0) - repetidas(u)) * entrada + repetidas(u) * repetida + (u.completion_tokens ?? 0) * salida) / 1e6;
}

/** Hasta cuándo no vale la pena insistirle a cada uno. Vive lo que viva esta copia del servidor. */
const descansan = new Map<string, number>();
const idDe = (r: Ruta) => `${r.proveedor} ${r.modelo}`;
const faltaMs = (r: Ruta) => (descansan.get(idDe(r)) ?? 0) - Date.now();
export const olvidarDescansos = () => descansan.clear();
/** Lo que pide esperar, entre 1 segundo y 1 hora: el tope del día también llega como 429. */
function descanso(r: Response): number {
  const s = Number(r.headers.get("retry-after"));
  return Math.min(3600, Math.max(1, Number.isFinite(s) && s > 0 ? s : 30)) * 1000;
}

/** Una vuelta con el modelo. En los registros solo queda quién contestó y cuánto gastó, nunca el texto. */
export async function pedirIA(mensajes: Mensaje[], funciones: Funcion[], llamar: typeof fetch = fetch): Promise<Salida> {
  const empezo = Date.now();
  const lista = rutas();
  for (let ronda = 0; ronda < 2; ronda++) {
    for (const ruta of lista) {
      if (faltaMs(ruta) > 0) continue;
      if (Date.now() - empezo > TODO_MS) break;
      const s = await preguntar(ruta, mensajes, funciones, llamar);
      if (s) return s;
    }
    const espera = Math.min(...lista.map(faltaMs).filter((ms) => ms > 0));
    if (ronda > 0 || espera > ESPERA_MAX_MS || Date.now() - empezo > TODO_MS) break;
    await new Promise((ok) => setTimeout(ok, espera + 100));
  }
  const esperas = lista.map(faltaMs).filter((ms) => ms > 0);
  throw esperas.length ? new ErrorIA("tope", Math.min(...esperas)) : new ErrorIA("fallo");
}

async function preguntar(ruta: Ruta, mensajes: Mensaje[], funciones: Funcion[], llamar: typeof fetch): Promise<Salida | null> {
  // El segundo intento es para cuando el modelo escribe mal el pedido de una herramienta: contestan 400.
  for (let intento = 0; intento < 2; intento++) {
    let estado = 0;
    try {
      const r = await llamar(ruta.url, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${ruta.clave}` },
        body: JSON.stringify({ model: ruta.modelo, messages: mensajes, ...(funciones.length ? { tools: funciones, tool_choice: "auto" } : {}), max_completion_tokens: fichasDe(funciones), ...ruta.extra }),
        signal: AbortSignal.timeout(PLAZO_MS),
        cache: "no-store",
      });
      estado = r.status;
      if (r.ok) {
        const j = (await r.json()) as { choices?: { message?: { content?: string | null; tool_calls?: Llamada[] } }[]; usage?: Uso };
        const m = j.choices?.[0]?.message;
        const llamadas = (m?.tool_calls ?? []).filter((x) => x?.function?.name);
        const texto = (m?.content ?? "").trim();
        const u = j.usage ?? {};
        console.info(`[machi] ${idDe(ruta)}: ${u.prompt_tokens ?? 0} fichas (${repetidas(u)} repetidas), ${u.completion_tokens ?? 0} de respuesta`);
        if (texto || llamadas.length) return { texto, llamadas, usd: costoUsd(ruta.modelo, u) };
      } else if (estado === 429) descansan.set(idDe(ruta), Date.now() + descanso(r));
      // Sin saldo o con la clave mala no se arregla en un minuto.
      else if ([401, 402, 403].includes(estado)) descansan.set(idDe(ruta), Date.now() + 600_000);
    } catch (e) {
      console.warn("[machi] sin respuesta de", idDe(ruta), e instanceof Error ? e.name : "");
      return null;
    }
    console.warn("[machi]", idDe(ruta), "respondió", estado);
    if (estado !== 400 && estado !== 200) return null;
  }
  return null;
}
