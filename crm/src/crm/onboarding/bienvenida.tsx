"use client";

import clsx from "clsx";
import { ArrowLeft, ArrowRight, Check, ChartNoAxesCombined, Clock, Globe, Loader2, Sparkles, Target, Users } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { completarBienvenida, omitirBienvenida } from "../servidor/onboarding";
import { ASESORES, BUSINESS_MANAGER, COLORES_SUGERIDOS, DOLORES, MAX_DOLORES, PAUTA, PORTALES, SISTEMAS, matiz, normalizarSitio, type Sistema } from "./datos";
import { RUTAS_MARCA } from "./rutas-marca";

const ICONOS_DOLOR: Record<string, typeof Clock> = { Clock, Target, Users, ChartNoAxesCombined };
const PASOS = ["marca", "sistema", "pauta", "dolor"] as const;

interface MarcaLeida {
  nombre: string;
  primario: string;
  acento: string | null;
  host: string;
  detectado: boolean;
}

/** Logo de un sistema: el ícono oficial si lo tenemos y, si no, su inicial sobre su color. */
function LogoSistema({ s }: { s: Sistema }) {
  const ruta = s.marca ? RUTAS_MARCA[s.marca] : undefined;
  if (ruta) {
    return (
      <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-white/95 shadow-sm">
        <svg viewBox="0 0 24 24" className="size-6" fill={s.color} aria-hidden>
          <path d={ruta} />
        </svg>
      </span>
    );
  }
  if (s.id === "ninguno") {
    return (
      <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-white/10 text-white">
        <Sparkles className="size-5" aria-hidden />
      </span>
    );
  }
  return (
    <span className="grid size-10 shrink-0 place-items-center rounded-xl text-base font-bold text-white shadow-sm" style={{ background: s.color }} aria-hidden>
      {s.etiqueta[0]}
    </span>
  );
}

export function Bienvenida({ nombreInicial, persona, dias, leads }: { nombreInicial: string; persona: string; dias: number; leads: number }) {
  const router = useRouter();
  const [paso, setPaso] = useState(0);
  const [terminado, setTerminado] = useState(false);
  const [pendiente, iniciar] = useTransition();
  const [error, setError] = useState("");

  const [sitio, setSitio] = useState("");
  const [nombre, setNombre] = useState(nombreInicial);
  const [ciudad, setCiudad] = useState("");
  const [primario, setPrimario] = useState(COLORES_SUGERIDOS[0]!);
  const [acento, setAcento] = useState<string | null>(null);
  const [leyendo, setLeyendo] = useState(false);
  const [marca, setMarca] = useState<MarcaLeida | null>(null);
  const [sinSitio, setSinSitio] = useState(false);
  /** Si el sitio no se pudo leer, se escribe el nombre a mano sin perder el link. */
  const [manual, setManual] = useState(false);
  const [aviso, setAviso] = useState("");

  const [sistema, setSistema] = useState("");
  const [sistemaOtro, setSistemaOtro] = useState("");
  const [dolores, setDolores] = useState<string[]>([]);
  const [pauta, setPauta] = useState("");
  const [businessManager, setBusinessManager] = useState("");
  const [portales, setPortales] = useState<string[]>([]);
  const [asesores, setAsesores] = useState("");

  const color = marca?.primario ?? primario;
  const sitioValido = normalizarSitio(sitio);

  async function leerMarca() {
    if (!sitioValido) {
      setAviso("Escribe la dirección de tu sitio, por ejemplo tuempresa.co");
      return;
    }
    setLeyendo(true);
    setAviso("");
    try {
      const r = await fetch("/api/marca/leer", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ sitio: sitioValido }) });
      const j = (await r.json().catch(() => ({}))) as { marca?: MarcaLeida | null; detail?: string };
      if (!r.ok || !j.marca) throw new Error(j.detail || "No pudimos leer ese sitio.");
      setMarca(j.marca);
      setNombre((n) => n || j.marca!.nombre);
      setPrimario(j.marca.primario);
      setAcento(j.marca.acento);
      if (!j.marca.detectado) setAviso("No pudimos leer los colores de tu sitio. Elige el de tu marca abajo.");
    } catch (e) {
      setAviso((e instanceof Error ? e.message : "No pudimos leer ese sitio.") + " Escribe tu nombre y elige tu color.");
      setManual(true);
    } finally {
      setLeyendo(false);
    }
  }

  const puedeSeguir = paso === 0 ? nombre.trim().length >= 2 && (marca !== null || sinSitio || manual) : paso === 1 ? sistema !== "" : paso === 2 ? pauta !== "" && businessManager !== "" : dolores.length > 0;

  function terminar() {
    setError("");
    iniciar(async () => {
      const r = await completarBienvenida({ nombre, sitio: sinSitio ? undefined : sitio, ciudad, primario: color, acento, sistema, sistemaOtro, dolores, pauta, businessManager, portales, asesores });
      if (!r.ok) {
        setError(r.error ?? "No pudimos guardar tus respuestas. Inténtalo de nuevo.");
        return;
      }
      if (r.nombre) setNombre(r.nombre);
      setTerminado(true);
    });
  }

  function siguiente() {
    if (paso < PASOS.length - 1) setPaso(paso + 1);
    else terminar();
  }

  const fondo = {
    background: `radial-gradient(900px 520px at 50% -10%, ${color}24, transparent 62%), radial-gradient(700px 420px at 100% 100%, ${matiz(color, -0.4)}22, transparent 60%), linear-gradient(180deg, #121213 0%, #0a0a0b 100%)`,
  };

  if (terminado) return <PantallaFinal nombre={nombre} color={color} dias={dias} leads={leads} />;

  return (
    <main className="relative min-h-screen overflow-clip text-white" style={fondo}>
      <div className="mx-auto flex min-h-screen max-w-xl flex-col px-5 pt-6 pb-0">
        <header className="flex items-center justify-between">
          <button
            type="button"
            onClick={() => setPaso(Math.max(0, paso - 1))}
            disabled={paso === 0}
            aria-label="Volver al paso anterior"
            className="grid size-10 place-items-center rounded-full border border-white/20 transition hover:bg-white/10 disabled:opacity-0"
          >
            <ArrowLeft className="size-4" aria-hidden />
          </button>
          <div className="flex items-center gap-1.5" role="progressbar" aria-valuemin={1} aria-valuemax={PASOS.length} aria-valuenow={paso + 1} aria-label={`Paso ${paso + 1} de ${PASOS.length}`}>
            {PASOS.map((p, i) => (
              <span key={p} className={clsx("h-1.5 rounded-full transition-all duration-300", i === paso ? "w-8" : "w-3", i <= paso ? "" : "bg-white/20")} style={i <= paso ? { background: color } : undefined} />
            ))}
          </div>
          <button
            type="button"
            onClick={() => iniciar(async () => { await omitirBienvenida(); router.replace("/inicio"); })}
            className="text-sm text-white/60 transition hover:text-white"
          >
            Hacerlo después
          </button>
        </header>

        <div key={paso} className="animate-subir flex flex-1 flex-col justify-center py-8">
          {paso === 0 ? (
            <section aria-labelledby="t0">
              <p className="mb-2 text-sm font-medium tracking-wide text-white/60 uppercase">{persona ? `Hola, ${persona}` : "Bienvenido"}</p>
              <h1 id="t0" className="text-[2rem] leading-tight font-semibold">
                {sinSitio ? "¿Cómo se llama tu empresa?" : "¿Cuál es el sitio web de tu empresa?"}
              </h1>
              <p className="mt-2 text-white/65">{sinSitio ? "Elige el color que mejor te representa. El logo lo puedes subir después." : "Con tu link tomamos tu nombre y tus colores. Así tu CRM y tus agentes salen con tu marca."}</p>

              {!sinSitio ? (
                <div className="mt-6">
                  <div className="flex gap-2">
                    <label className="relative flex-1">
                      <Globe className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-white/50" aria-hidden />
                      <span className="sr-only">Sitio web</span>
                      <input
                        value={sitio}
                        onChange={(e) => { setSitio(e.target.value); setMarca(null); setManual(false); setAviso(""); }}
                        onKeyDown={(e) => { if (e.key === "Enter") void leerMarca(); }}
                        inputMode="url"
                        autoComplete="url"
                        placeholder="tuempresa.co"
                        className="h-12 w-full rounded-xl border border-white/15 bg-white/8 pr-3 pl-10 text-base text-white placeholder:text-white/35 focus:border-white/40 focus:outline-none"
                      />
                    </label>
                    <button type="button" onClick={() => void leerMarca()} disabled={leyendo || !sitioValido} className="h-12 rounded-xl px-5 text-sm font-semibold text-white transition disabled:opacity-40" style={{ background: color }}>
                      {leyendo ? <Loader2 className="size-4 animate-spin" aria-label="Leyendo" /> : "Leer mi marca"}
                    </button>
                  </div>
                  {aviso ? <p role="status" className="mt-3 text-sm text-amber-300">{aviso}</p> : null}
                  <button type="button" onClick={() => { setSinSitio(true); setMarca(null); setAviso(""); }} className="mt-4 text-sm text-white/60 underline underline-offset-4 transition hover:text-white">
                    No tengo sitio web
                  </button>
                </div>
              ) : null}

              {marca || sinSitio || manual ? (
                <div className="animate-subir mt-6 rounded-2xl border border-white/12 bg-white/6 p-5 backdrop-blur">
                  <div className="flex items-center gap-4">
                    <span className="grid size-14 shrink-0 place-items-center rounded-2xl text-2xl font-bold text-white shadow-lg" style={{ background: `linear-gradient(135deg, ${color}, ${matiz(color, -0.35)})` }} aria-hidden>
                      {(nombre.trim()[0] ?? "M").toUpperCase()}
                    </span>
                    <label className="min-w-0 flex-1">
                      <span className="text-xs text-white/55">Nombre de tu empresa</span>
                      <input value={nombre} onChange={(e) => setNombre(e.target.value)} maxLength={80} className="mt-0.5 h-10 w-full rounded-lg border border-white/15 bg-white/8 px-3 text-base font-medium text-white focus:border-white/40 focus:outline-none" />
                    </label>
                  </div>
                  <label className="mt-4 block">
                    <span className="text-xs text-white/55">¿En qué ciudad vendes? (opcional)</span>
                    <input value={ciudad} onChange={(e) => setCiudad(e.target.value)} maxLength={40} autoComplete="address-level2" placeholder="Bogotá" className="mt-0.5 h-10 w-full rounded-lg border border-white/15 bg-white/8 px-3 text-base text-white placeholder:text-white/35 focus:border-white/40 focus:outline-none" />
                  </label>
                  <div className="mt-4">
                    <p className="text-xs text-white/55">{marca?.detectado ? "Color de tu marca (puedes cambiarlo)" : "Color de tu marca"}</p>
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      {[...new Set([marca?.primario, marca?.acento, ...COLORES_SUGERIDOS].filter(Boolean) as string[])].map((c) => (
                        <button key={c} type="button" onClick={() => setPrimario(c)} aria-label={`Color ${c}`} aria-pressed={color === c} className={clsx("grid size-8 place-items-center rounded-full ring-offset-2 ring-offset-[#0d1420] transition", color === c ? "ring-2 ring-white" : "hover:scale-110")} style={{ background: c }}>
                          {color === c ? <Check className="size-4 text-white drop-shadow" aria-hidden /> : null}
                        </button>
                      ))}
                      <label className="ml-1 text-xs text-white/55">
                        <span className="sr-only">Otro color</span>
                        <input type="color" value={color} onChange={(e) => setPrimario(e.target.value)} className="h-8 w-10 cursor-pointer rounded-md border border-white/20 bg-transparent" />
                      </label>
                    </div>
                  </div>
                  {sinSitio ? (
                    <button type="button" onClick={() => setSinSitio(false)} className="mt-4 text-sm text-white/60 underline underline-offset-4 hover:text-white">Mejor pongo mi sitio web</button>
                  ) : null}
                </div>
              ) : null}
            </section>
          ) : null}

          {paso === 1 ? (
            <section aria-labelledby="t1">
              <h1 id="t1" className="text-[2rem] leading-tight font-semibold">¿Dónde llevas tus leads hoy?</h1>
              <p className="mt-2 text-white/65">Así sabemos por dónde empezar contigo y cómo conectarlo después.</p>
              <div role="radiogroup" aria-labelledby="t1" className="mt-6 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                {SISTEMAS.map((s) => (
                  <button key={s.id} type="button" role="radio" aria-checked={sistema === s.id} onClick={() => setSistema(s.id)} className={clsx("flex flex-col items-start gap-2.5 rounded-2xl border p-3.5 text-left transition", sistema === s.id ? "bg-white/14" : "border-white/12 bg-white/5 hover:bg-white/10")} style={sistema === s.id ? { borderColor: color, boxShadow: `0 0 0 1px ${color}` } : undefined}>
                    <LogoSistema s={s} />
                    <span className="text-sm leading-snug font-medium">{s.etiqueta}</span>
                  </button>
                ))}
              </div>
              {sistema === "otro" ? (
                <input value={sistemaOtro} onChange={(e) => setSistemaOtro(e.target.value)} maxLength={60} placeholder="¿Cuál usas?" aria-label="Nombre del sistema que usas" className="animate-subir mt-3 h-11 w-full rounded-xl border border-white/15 bg-white/8 px-3.5 text-white placeholder:text-white/35 focus:border-white/40 focus:outline-none" />
              ) : null}
            </section>
          ) : null}

          {paso === 2 ? (
            <section aria-labelledby="tp">
              <h1 id="tp" className="text-[2rem] leading-tight font-semibold">¿De dónde llegan tus leads?</h1>
              <p className="mt-2 text-white/65">Con esto dejamos lista la conexión con tus campañas y tu WhatsApp.</p>
              <div className="mt-7 space-y-7">
                <Pregunta id="pauta" titulo="¿Inviertes en Facebook o Instagram?" opciones={PAUTA} valor={[pauta]} alElegir={setPauta} color={color} />
                <Pregunta
                  id="bm"
                  titulo="¿Tienes Business Manager de Meta?"
                  ayuda="Es la cuenta de negocio donde viven tu página, tus anuncios y tu WhatsApp. Si no la tienes, te ayudamos a crearla."
                  opciones={BUSINESS_MANAGER}
                  valor={[businessManager]}
                  alElegir={setBusinessManager}
                  color={color}
                />
                <Pregunta id="portales" titulo="¿En qué portales publicas?" opcional varias opciones={PORTALES} valor={portales} alElegir={(v) => setPortales((a) => (a.includes(v) ? a.filter((x) => x !== v) : [...a, v]))} color={color} />
                <Pregunta id="asesores" titulo="¿Cuántas personas atienden leads?" opcional opciones={ASESORES} valor={[asesores]} alElegir={(v) => setAsesores((a) => (a === v ? "" : v))} color={color} />
              </div>
            </section>
          ) : null}

          {paso === 3 ? (
            <section aria-labelledby="t2">
              <h1 id="t2" className="text-[2rem] leading-tight font-semibold">¿Qué es lo que más te complica hoy?</h1>
              <p className="mt-2 text-white/65">Elige hasta {MAX_DOLORES}. Con esto afinamos a tu agente desde el primer día.</p>
              <div className="mt-6 space-y-2.5">
                {DOLORES.map((d) => {
                  const activo = dolores.includes(d.id);
                  const I = ICONOS_DOLOR[d.icono] ?? Clock;
                  return (
                    <button key={d.id} type="button" aria-pressed={activo} onClick={() => setDolores((a) => (a.includes(d.id) ? a.filter((x) => x !== d.id) : a.length >= MAX_DOLORES ? [...a.slice(1), d.id] : [...a, d.id]))} className={clsx("flex w-full items-center gap-3.5 rounded-2xl border p-4 text-left transition", activo ? "bg-white/14" : "border-white/12 bg-white/5 hover:bg-white/10")} style={activo ? { borderColor: color, boxShadow: `0 0 0 1px ${color}` } : undefined}>
                      <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-white/10"><I className="size-5" aria-hidden /></span>
                      <span className="flex-1 text-[0.95rem] leading-snug font-medium">{d.etiqueta}</span>
                      <span className={clsx("grid size-6 place-items-center rounded-full border transition", activo ? "border-transparent" : "border-white/30")} style={activo ? { background: color } : undefined}>{activo ? <Check className="size-3.5" aria-hidden /> : null}</span>
                    </button>
                  );
                })}
              </div>
            </section>
          ) : null}
        </div>

        {/* Pegado al borde de abajo (con `overflow-hidden` en <main> no se pega; por eso es `overflow-clip`): en pantallas bajas (laptops) la lista de sistemas es larga y el botón quedaba fuera de la vista. */}
        <div className="sticky bottom-0 -mx-5 px-5 pt-6 pb-4" style={{ background: "linear-gradient(180deg, transparent 0%, #0a0a0b 55%)" }}>
          {error ? <p role="alert" className="mb-3 text-sm text-rose-300">{error}</p> : null}
          <button type="button" onClick={siguiente} disabled={!puedeSeguir || pendiente} className="flex h-13 w-full items-center justify-center gap-2 rounded-full text-base font-semibold text-white shadow-lg transition hover:brightness-110 active:scale-[0.985] disabled:opacity-40" style={{ background: `linear-gradient(180deg, ${matiz(color, 0.12)}, ${matiz(color, -0.18)})`, boxShadow: `0 14px 34px -12px ${color}` }}>
            {pendiente ? <Loader2 className="size-5 animate-spin" aria-label="Guardando" /> : paso === PASOS.length - 1 ? "Terminar" : "Continuar"}
            {!pendiente && paso < PASOS.length - 1 ? <ArrowRight className="size-4" aria-hidden /> : null}
          </button>
        </div>
      </div>
    </main>
  );
}

/** Una pregunta corta con sus respuestas a un toque. `varias` permite marcar más de una. */
function Pregunta({
  id,
  titulo,
  ayuda,
  opciones,
  valor,
  alElegir,
  color,
  varias = false,
  opcional = false,
}: {
  id: string;
  titulo: string;
  ayuda?: string;
  opciones: readonly { id: string; etiqueta: string }[];
  valor: string[];
  alElegir: (id: string) => void;
  color: string;
  varias?: boolean;
  opcional?: boolean;
}) {
  return (
    <div role="group" aria-labelledby={`p-${id}`} aria-describedby={ayuda ? `a-${id}` : undefined}>
      <p id={`p-${id}`} className="font-medium">
        {titulo} {opcional ? <span className="text-sm font-normal text-white/55">(opcional)</span> : null}
      </p>
      {ayuda ? <p id={`a-${id}`} className="mt-1 text-sm text-white/60">{ayuda}</p> : null}
      <div className="mt-3 flex flex-wrap gap-2">
        {opciones.map((o) => {
          const activa = valor.includes(o.id);
          return (
            <button key={o.id} type="button" aria-pressed={activa} onClick={() => alElegir(o.id)} className={clsx("inline-flex min-h-11 items-center gap-2 rounded-full border px-4 text-sm font-medium transition", activa ? "bg-white/14" : "border-white/15 bg-white/5 hover:bg-white/10")} style={activa ? { borderColor: color, boxShadow: `0 0 0 1px ${color}` } : undefined}>
              {varias && activa ? <Check className="size-3.5" aria-hidden /> : null}
              {o.etiqueta}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** Lo último que ve: un lugar reservado en el piloto. Se arma con el nombre y el color de su marca. */
function PantallaFinal({ nombre, color, dias, leads }: { nombre: string; color: string; dias: number; leads: number }) {
  const [paso, setPaso] = useState(0);
  // Estados reales: la marca y el CRM ya quedaron guardados; el agente de voz lo activa el equipo de Machea con la empresa.
  const preparando = ["Tu marca quedó guardada", "Tu CRM está listo", "Activaremos tu agente de voz contigo"];
  useEffect(() => {
    if (paso >= preparando.length) return;
    const t = setTimeout(() => setPaso((p) => p + 1), 450);
    return () => clearTimeout(t);
  }, [paso, preparando.length]);
  const listo = paso >= preparando.length;
  return (
    <main className="relative min-h-screen overflow-hidden text-white" style={{ background: `radial-gradient(1000px 600px at 50% 8%, ${color}3d, transparent 60%), radial-gradient(700px 500px at 0% 100%, ${matiz(color, -0.45)}77, transparent 60%), linear-gradient(180deg, #121213 0%, #080f16 100%)` }}>
      <div aria-hidden className="pointer-events-none absolute inset-0 opacity-40" style={{ backgroundImage: "radial-gradient(rgba(255,255,255,.55) 1px, transparent 1px)", backgroundSize: "46px 46px", maskImage: "radial-gradient(60% 50% at 50% 20%, #000, transparent)" }} />
      <div className="relative mx-auto flex min-h-screen max-w-lg flex-col items-center justify-center px-6 py-12 text-center">
        <span className="animate-escalar grid size-20 place-items-center rounded-3xl text-4xl font-bold shadow-2xl" style={{ background: `linear-gradient(135deg, ${matiz(color, 0.15)}, ${matiz(color, -0.4)})`, boxShadow: `0 20px 60px -10px ${color}` }} aria-hidden>
          {(nombre.trim()[0] ?? "M").toUpperCase()}
        </span>
        <p className="animate-subir mt-7 rounded-full border border-white/20 bg-white/8 px-4 py-1.5 text-xs font-semibold tracking-[0.14em] uppercase backdrop-blur">Piloto de lanzamiento · cupos limitados</p>
        <h1 className="animate-subir mt-5 text-[2.1rem] leading-tight font-semibold">
          <span style={{ color: matiz(color, 0.55) }}>{nombre}</span> ya tiene su lugar
        </h1>
        <p className="animate-subir mt-3 max-w-sm text-white/70">Solo abrimos el piloto a unas pocas inmobiliarias y constructoras. Tu equipo entra con acompañamiento de Machea.</p>

        <div className="animate-subir mt-8 w-full rounded-3xl border border-white/15 bg-white/8 p-5 text-left backdrop-blur-md">
          <div className="grid grid-cols-2 divide-x divide-white/15">
            <div className="pr-5"><p className="text-4xl font-semibold">{dias}</p><p className="mt-0.5 text-sm text-white/65">días de piloto</p></div>
            <div className="pl-5"><p className="text-4xl font-semibold">{leads}</p><p className="mt-0.5 text-sm text-white/65">leads atendidos por tu agente</p></div>
          </div>
          <p className="mt-4 border-t border-white/12 pt-3 text-sm text-white/60">Sin tarjeta y sin compromiso. Si te sirve, pasas a un plan; si no, no pasa nada.</p>
        </div>

        <ul className="mt-6 w-full space-y-2 text-left" aria-live="polite">
          {preparando.map((t, i) => (
            <li key={t} className={clsx("flex items-center gap-3 text-sm transition-opacity duration-500", i <= paso ? "opacity-100" : "opacity-30")}>
              <span className="grid size-5 place-items-center rounded-full" style={i < paso ? { background: color } : { border: "1px solid rgba(255,255,255,.3)" }}>
                {i < paso ? <Check className="size-3" aria-hidden /> : i === paso ? <Loader2 className="size-3 animate-spin" aria-hidden /> : null}
              </span>
              {t}
            </li>
          ))}
        </ul>

        <Link href="/inicio" aria-disabled={!listo} tabIndex={listo ? 0 : -1} className={clsx("mt-8 inline-flex h-13 w-full items-center justify-center gap-2 rounded-full bg-white text-base font-semibold text-slate-900 shadow-xl transition hover:scale-[1.01]", listo ? "" : "pointer-events-none opacity-40")}>
          Entrar a mi CRM <ArrowRight className="size-4" aria-hidden />
        </Link>
        <p className="mt-3 text-xs text-white/45">Te escribiremos pronto para dejar listo tu agente de voz.</p>
      </div>
    </main>
  );
}
