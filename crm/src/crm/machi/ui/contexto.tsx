"use client";

import { usePathname, useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { confirmarPropuesta, pedirAtajo } from "../acciones";
import { charlaVacia, guardarActual, guardarCharla, historialDe, leerActual, leerCharlas, nuevoId, quitarCharla, type Charla, type EstadoPropuesta, type Mensaje, type PropuestaVista } from "../charlas";
import { EVENTO_MACHI } from "../evento";
import { Cosa, fichaDeCosa } from "../privacidad";
import type { Boveda, Evento, Respuesta, Vista } from "../tipos";
import type { Gesto } from "./cara";
import { enMarco } from "./marco";

interface Machi {
  nombre: string;
  rol: string;
  conIa: boolean;
  charla: Charla;
  charlas: Charla[];
  /** Lo que está consultando; null si no está trabajando. */
  paso: string | null;
  desde: number;
  gesto: Gesto;
  vista: Vista | null;
  verVista: (v: Vista | null) => void;
  enviar: (texto: string, o?: { atajo?: string; boveda?: Boveda }) => Promise<void>;
  parar: () => void;
  confirmar: (mensajeId: string, propuestas: PropuestaVista[], acepto?: boolean) => Promise<void>;
  descartar: (mensajeId: string, propuestaId: string) => void;
  nueva: () => void;
  abrir: (c: Charla) => void;
  borrar: (id: string) => void;
  panel: boolean;
  cerrarPanel: () => void;
}
const Contexto = createContext<Machi | null>(null);
export function useMachi(): Machi {
  const m = useContext(Contexto);
  if (!m) throw new Error("Falta ProveedorMachi");
  return m;
}

/** Una sola charla para todo el CRM: la misma en el panel de al lado y en la pestaña de Machi, y sigue aunque se cambie de pantalla. */
export function ProveedorMachi({ usuarioId, nombre, rol, conIa, children }: { usuarioId: string; nombre: string; rol: string; conIa: boolean; children: ReactNode }) {
  const ruta = usePathname();
  const router = useRouter();
  const [charla, setCharla] = useState<Charla>(charlaVacia);
  const [charlas, setCharlas] = useState<Charla[]>([]);
  const [paso, setPaso] = useState<string | null>(null);
  const [desde, setDesde] = useState(0);
  const [gesto, setGesto] = useState<Gesto>("saluda");
  const [vista, setVista] = useState<Vista | null>(null);
  const [panel, setPanel] = useState(false);
  const corte = useRef<AbortController | null>(null);
  const antes = useRef<Element | null>(null);
  const trabajando = useRef(false);
  const enPagina = ruta === "/machi";
  const leadAbierto = ruta.match(/^\/ventas\/o\/candidatos\/([0-9a-f-]{36})$/i)?.[1] ?? null;

  // Dentro de la ventana de Machi no hay otro Machi: esa pantalla no lee ni guarda la charla de afuera.
  useEffect(() => {
    if (enMarco()) return;
    setCharlas(leerCharlas(usuarioId));
    const g = leerActual(usuarioId);
    if (!g) return;
    setCharla(g.charla);
    if (g.abierto && window.innerWidth >= 1280) setPanel(true);
  }, [usuarioId]);
  useEffect(() => {
    if (enMarco() || (!charla.mensajes.length && !panel)) return;
    guardarActual(usuarioId, charla, panel);
    if (charla.mensajes.length) setCharlas(guardarCharla(usuarioId, charla));
  }, [charla, panel, usuarioId]);

  useEffect(() => {
    if (enMarco()) return;
    const alternar = () => {
      // En su pestaña ya está a pantalla completa: solo se vuelve a la caja de texto.
      if (enPagina) return document.getElementById("machi-caja")?.focus();
      setPanel((a) => {
        if (!a) antes.current = document.activeElement;
        return !a;
      });
    };
    const tecla = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "j") {
        e.preventDefault();
        alternar();
      }
    };
    window.addEventListener(EVENTO_MACHI, alternar);
    window.addEventListener("keydown", tecla);
    return () => {
      window.removeEventListener(EVENTO_MACHI, alternar);
      window.removeEventListener("keydown", tecla);
    };
  }, [enPagina]);
  // Al tocar un lead desde el celular, el panel se quita para dejar ver la ficha.
  useEffect(() => {
    if (window.innerWidth < 1280 || enPagina) setPanel(false);
  }, [ruta, enPagina]);
  useEffect(() => () => corte.current?.abort(), []);

  const cerrarPanel = useCallback(() => {
    setPanel(false);
    if (antes.current instanceof HTMLElement) antes.current.focus();
  }, []);

  const valor = useMemo<Machi>(() => {
    const animar = (g: Gesto, ms = 2600) => {
      setGesto(g);
      window.setTimeout(() => setGesto((x) => (x === g ? "quieto" : x)), ms);
    };
    // Si mientras tanto se abrió otra charla, lo que llegue tarde no cae en ella.
    const enEsta = (cambio: (x: Charla) => Charla) => setCharla((x) => (x.id === charla.id ? cambio(x) : x));
    const agregar = (m: Omit<Mensaje, "id">, boveda?: Boveda) =>
      enEsta((x) => ({ ...x, actualizada: Date.now(), boveda: boveda ?? x.boveda, mensajes: [...x.mensajes, { ...m, id: nuevoId() }] }));
    const marcar = (mensajeId: string, propuestaId: string, estado: EstadoPropuesta) =>
      enEsta((x) => ({ ...x, actualizada: Date.now(), mensajes: x.mensajes.map((m) => (m.id === mensajeId ? { ...m, propuestas: m.propuestas?.map((p) => (p.id === propuestaId ? { ...p, estado } : p)) } : m)) }));
    const fallar = (texto: string) => {
      agregar({ de: "machi", texto, fallo: true });
      setGesto("quieto");
    };

    async function preguntar(pregunta: string, boveda: Boveda, alPaso: (t: string) => void, recibir: (r: Respuesta) => void) {
      const control = new AbortController();
      corte.current = control;
      const r = await fetch(`${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/api/machi`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ pregunta, historial: historialDe(charla.mensajes), boveda, leadAbierto }),
        signal: control.signal,
      });
      if (!r.body) throw new Error("sin cuerpo");
      const lector = r.body.pipeThrough(new TextDecoderStream()).getReader();
      let resto = "";
      let contesto = false;
      const atender = (linea: string) => {
        if (!linea.trim()) return;
        const e = JSON.parse(linea) as Evento;
        if (e.t === "paso") return alPaso(e.texto);
        contesto = true;
        if (e.t === "respuesta") recibir(e);
        else fallar(e.texto);
      };
      for (;;) {
        const { value, done } = await lector.read();
        resto += value ?? "";
        const lineas = resto.split("\n");
        resto = lineas.pop() ?? "";
        lineas.forEach(atender);
        if (done) break;
      }
      atender(resto);
      if (!contesto) throw new Error("sin respuesta");
    }

    async function enviar(texto: string, o: { atajo?: string; boveda?: Boveda } = {}) {
      const pregunta = texto.trim();
      if (!pregunta || trabajando.current) return;
      trabajando.current = true;
      const boveda = o.boveda ?? charla.boveda;
      const inicio = Date.now();
      const pasos: string[] = [];
      agregar({ de: "persona", texto: pregunta }, boveda);
      setPaso("");
      setDesde(inicio);
      setGesto("piensa");
      const recibir = (r: Respuesta) => {
        const conVista = r.vista ?? r.propuestas?.find((p) => p.vista)?.vista;
        agregar(
          {
            de: "machi",
            texto: r.texto,
            enlaces: r.enlaces,
            propuestas: r.propuestas?.map((p) => ({ ...p, estado: "pendiente" })),
            vista: r.vista,
            ...(o.atajo ? {} : { pasos: [...new Set(pasos)], segundos: Math.max(1, Math.round((Date.now() - inicio) / 1000)) }),
          },
          r.boveda,
        );
        // En pantallas grandes se ve al lado de una vez; en el celular taparía la charla, salvo que sea lo que se pidió con un botón.
        if (conVista ? window.innerWidth >= 1024 || (o.atajo && r.vista) : r.propuestas) setVista(conVista ?? null);
        // En el panel de al lado no cabe: lo que se pidió con un botón se abre en la pestaña de Machi, con la misma charla.
        if (o.atajo && r.vista && !enPagina) router.push("/machi");
        animar("habla");
      };
      try {
        if (o.atajo) {
          const r = await pedirAtajo(o.atajo, boveda);
          if (r.ok) recibir(r.respuesta);
          else fallar(r.mensaje);
        } else
          await preguntar(
            pregunta,
            boveda,
            (t) => {
              pasos.push(t);
              setPaso(t);
            },
            recibir,
          );
      } catch (e) {
        if (e instanceof DOMException && e.name === "AbortError") fallar("Lo dejé ahí.");
        else fallar("No pude conectarme. Revisa tu internet e intenta de nuevo.");
      } finally {
        corte.current = null;
        trabajando.current = false;
        setPaso(null);
      }
    }

    async function confirmar(mensajeId: string, propuestas: PropuestaVista[], acepto?: boolean) {
      if (propuestas.some((p) => p.estado !== "pendiente")) return;
      for (const p of propuestas) marcar(mensajeId, p.id, "guardando");
      // Una por una y en orden: la segunda puede necesitar lo que hizo la primera.
      for (const p of propuestas) {
        try {
          const r = await confirmarPropuesta({ id: p.id, herramienta: p.herramienta, args: p.args, ...(acepto ? { acepto } : {}) });
          marcar(mensajeId, p.id, r.ok ? "hecha" : "pendiente");
          if (!r.ok) {
            fallar(r.mensaje);
            continue;
          }
          const { nuevo, enlace } = r;
          enEsta((x) => {
            const b = structuredClone(x.boveda);
            // Lo recién creado queda con ficha: así se puede seguir hablando de eso («ahora publícalo»).
            const ficha = nuevo ? fichaDeCosa(new Cosa(nuevo.letra, nuevo.id, nuevo.nombre), b) : null;
            const texto = ficha ? `${r.mensaje} [${ficha}]` : r.mensaje;
            return { ...x, boveda: b, actualizada: Date.now(), mensajes: [...x.mensajes, { id: nuevoId(), de: "machi", texto, enlaces: enlace ? [enlace] : undefined, copiar: r.copiar }] };
          });
          animar("feliz");
        } catch {
          marcar(mensajeId, p.id, "pendiente");
          fallar("No pude guardarlo. Revisa tu internet e intenta de nuevo.");
        }
      }
      router.refresh();
    }

    const cambiarA = (c: Charla) => {
      corte.current?.abort();
      setCharla(c);
      setVista(null);
      // También la vacía: si no, al recargar volvería la anterior.
      guardarActual(usuarioId, c, panel);
    };
    return {
      nombre,
      rol,
      conIa,
      charla,
      charlas,
      paso,
      desde,
      gesto,
      vista,
      verVista: setVista,
      enviar,
      parar: () => corte.current?.abort(),
      confirmar,
      descartar: (m, p) => marcar(m, p, "descartada"),
      nueva: () => {
        cambiarA(charlaVacia());
        animar("saluda", 3400);
        document.getElementById("machi-caja")?.focus();
      },
      abrir: (c) => {
        cambiarA(c);
        setGesto("quieto");
      },
      borrar: (id) => {
        setCharlas(quitarCharla(usuarioId, id));
        if (id === charla.id) cambiarA(charlaVacia());
      },
      panel,
      cerrarPanel,
    };
  }, [charla, charlas, paso, desde, gesto, vista, panel, nombre, rol, conIa, usuarioId, leadAbierto, enPagina, router, cerrarPanel]);

  return <Contexto.Provider value={valor}>{children}</Contexto.Provider>;
}
