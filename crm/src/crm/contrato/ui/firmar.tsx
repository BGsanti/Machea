"use client";

import clsx from "clsx";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, useTransition } from "react";
import { claseInput, Etiqueta } from "@/ui/basicos";
import { Boton, EnlaceBoton } from "@/ui/boton";
import { Icono } from "@/ui/icono";
import { confirmarFirma, pedirCodigo } from "../acciones";
import { DOCUMENTOS, textoContrato, validarDatos, VERSION, type DatosFirmante } from "../texto";
import { Documento } from "./documento";
import { Lienzo } from "./lienzo";

const PASOS = ["Tus datos", "Lee y firma", "Confirma"];
type Errores = Partial<Record<keyof DatosFirmante, string>>;

/** El recorrido de la firma: datos → leer y firmar → código del correo. */
export function Firmar({ correo, empresa }: { correo: string; empresa: string }) {
  const router = useRouter();
  const [paso, setPaso] = useState(0);
  const [d, setD] = useState<DatosFirmante>({ razonSocial: empresa, nit: "", direccion: "", representante: "", tipoDocumento: "CC", documento: "", cargo: "" });
  const [errores, setErrores] = useState<Errores>({});
  const [acepta, setAcepta] = useState(false);
  const [firma, setFirma] = useState<string | null>(null);
  const [id, setId] = useState("");
  const [codigo, setCodigo] = useState("");
  const [espera, setEspera] = useState(0);
  const [error, setError] = useState("");
  const [firmado, setFirmado] = useState("");
  const [ocupado, empezar] = useTransition();
  const texto = useMemo(() => textoContrato(d, correo), [d, correo]);

  useEffect(() => {
    if (espera <= 0) return;
    const t = setTimeout(() => setEspera((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [espera]);

  const ir = (n: number) => {
    setError("");
    setPaso(n);
    document.getElementById("contrato-inicio")?.scrollIntoView({ block: "start" });
  };
  const continuar = () => {
    const v = validarDatos(d);
    if (!v.ok) {
      setErrores(v.errores);
      document.getElementById(`c-${Object.keys(v.errores)[0]}`)?.focus();
      return;
    }
    setErrores({});
    setD(v.datos);
    ir(1);
  };
  const enviar = () =>
    empezar(async () => {
      setError("");
      const r = await pedirCodigo({ datos: d, firma: firma ?? "", version: VERSION, acepta }).catch(() => null);
      if (r?.ok && r.id) {
        setId(r.id);
        setCodigo("");
        setEspera(60);
        ir(2);
        return;
      }
      if (r?.errores) {
        ir(0);
        setErrores(r.errores);
      }
      setError(r?.mensaje ?? "No se pudo enviar. Revisa tu conexión e inténtalo otra vez.");
    });
  const confirmar = () =>
    empezar(async () => {
      setError("");
      const r = await confirmarFirma(id, codigo).catch(() => null);
      if (r?.ok && r.id) setFirmado(r.id);
      else setError(r?.mensaje ?? "No se pudo confirmar. Revisa tu conexión e inténtalo otra vez.");
    });

  if (firmado)
    return (
      <div className="animate-subir rounded-xl border border-slate-200 bg-white px-6 py-14 text-center shadow-sm">
        <span className="mx-auto grid size-14 place-items-center rounded-full bg-emerald-100 text-emerald-700">
          <Icono nombre="Check" className="size-7" />
        </span>
        <h1 className="mt-5 text-2xl font-semibold tracking-tight text-slate-900">Contrato firmado</h1>
        <p className="mx-auto mt-2 max-w-sm text-slate-600">Te enviamos el enlace a {correo}. Puedes verlo o guardarlo en PDF cuando quieras.</p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <EnlaceBoton href={`/contrato/${firmado}`}>Ver contrato</EnlaceBoton>
          <Boton variante="primario" onClick={() => router.push("/inicio")}>
            Ir a Inicio
          </Boton>
        </div>
      </div>
    );

  const campo = (k: keyof DatosFirmante, etiqueta: string, extra: React.InputHTMLAttributes<HTMLInputElement> = {}, clase = "") => (
    <div className={clase}>
      <Etiqueta htmlFor={`c-${k}`}>{etiqueta}</Etiqueta>
      <input id={`c-${k}`} value={d[k]} onChange={(e) => setD({ ...d, [k]: e.target.value })} aria-invalid={errores[k] ? true : undefined} aria-describedby={errores[k] ? `e-${k}` : undefined} className={clsx(claseInput, "h-11", errores[k] && "border-rose-400")} {...extra} />
      {errores[k] ? (
        <p id={`e-${k}`} className="mt-1 text-xs text-rose-700">
          {errores[k]}
        </p>
      ) : null}
    </div>
  );

  return (
    <div id="contrato-inicio" className="scroll-mt-4 rounded-xl border border-slate-200 bg-white shadow-sm">
      <ol className="flex gap-2 px-5 pt-5 sm:px-8" aria-label="Pasos">
        {PASOS.map((p, i) => (
          <li key={p} className="flex-1" aria-current={i === paso ? "step" : undefined}>
            <span className={clsx("block h-1 rounded-full transition-colors", i <= paso ? "bg-marca-500" : "bg-slate-200")} />
            <span className={clsx("mt-1.5 block text-xs", i === paso ? "font-semibold text-slate-800" : "text-slate-500")}>{p}</span>
          </li>
        ))}
      </ol>

      <div key={paso} className="animate-subir px-5 py-7 sm:px-8">
        {paso === 0 ? (
          <form
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              continuar();
            }}
          >
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900">¿Quién firma por la empresa?</h1>
            <p className="mt-1.5 text-slate-600">Con estos datos armamos el contrato. Lo lees completo antes de firmar.</p>
            <div className="mt-6 grid gap-4 sm:grid-cols-2">
              {campo("razonSocial", "Razón social", { autoComplete: "organization", maxLength: 120 }, "sm:col-span-2")}
              {campo("nit", "NIT (o cédula, si eres persona natural)", { inputMode: "text", placeholder: "900123456-7", maxLength: 20 })}
              {campo("direccion", "Dirección y ciudad", { autoComplete: "street-address", maxLength: 160 })}
              {campo("representante", "Nombre de quien firma", { autoComplete: "name", maxLength: 100 })}
              {campo("cargo", "Cargo", { autoComplete: "organization-title", placeholder: "Gerente", maxLength: 60 })}
              <div>
                <Etiqueta htmlFor="c-tipoDocumento">Tipo de documento</Etiqueta>
                <select id="c-tipoDocumento" value={d.tipoDocumento} onChange={(e) => setD({ ...d, tipoDocumento: e.target.value })} className={clsx(claseInput, "h-11")}>
                  {DOCUMENTOS.map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.etiqueta}
                    </option>
                  ))}
                </select>
              </div>
              {campo("documento", "Número de documento", { inputMode: d.tipoDocumento === "PA" ? "text" : "numeric", autoComplete: "off", maxLength: 20 })}
            </div>
            {error ? <Aviso texto={error} /> : null}
            <Boton type="submit" variante="primario" className="mt-7">
              Leer el contrato
            </Boton>
          </form>
        ) : null}

        {paso === 1 ? (
          <>
            <Documento texto={texto} />
            <div className="mt-9 border-t border-slate-200 pt-7">
              <h2 className="text-lg font-semibold text-slate-900">Tu firma</h2>
              <p className="mt-1 mb-3 text-sm text-slate-600">Dibújala con el dedo o el mouse.</p>
              <Lienzo nombre={d.representante} alCambiar={setFirma} />
              <label className="mt-5 flex items-start gap-3 text-sm text-slate-700">
                <input type="checkbox" checked={acepta} onChange={(e) => setAcepta(e.target.checked)} className="mt-0.5 size-5 shrink-0 accent-marca-600" />
                Leí el contrato, lo acepto y puedo firmar en nombre de {d.razonSocial}.
              </label>
              {error ? <Aviso texto={error} /> : null}
              <div className="mt-6 flex flex-wrap gap-2">
                <Boton variante="primario" cargando={ocupado} disabled={!acepta || !firma} onClick={enviar}>
                  Firmar y recibir el código
                </Boton>
                <Boton onClick={() => ir(0)} disabled={ocupado}>
                  Corregir mis datos
                </Boton>
              </div>
              <p className="mt-3 text-xs text-slate-500">El código llega a {correo}.</p>
            </div>
          </>
        ) : null}

        {paso === 2 ? (
          <form
            className="mx-auto max-w-sm py-4 text-center"
            onSubmit={(e) => {
              e.preventDefault();
              confirmar();
            }}
          >
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Revisa tu correo</h1>
            <p className="mt-1.5 text-slate-600">
              Enviamos un código de 6 números a <span className="font-medium text-slate-800">{correo}</span>. Vence en 10 minutos.
            </p>
            <label htmlFor="c-codigo" className="sr-only">
              Código de 6 números
            </label>
            <input id="c-codigo" autoFocus inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={codigo} onChange={(e) => setCodigo(e.target.value.replace(/\D/g, ""))} placeholder="000000" className="mt-6 h-16 w-full rounded-xl border border-slate-300 text-center text-3xl font-semibold tracking-[0.35em] text-slate-900 tabular-nums placeholder:text-slate-300 focus:border-marca-600 focus:ring-2 focus:ring-marca-600/20 focus:outline-none" />
            {error ? <Aviso texto={error} /> : null}
            <Boton type="submit" variante="primario" className="mt-5 w-full justify-center" cargando={ocupado} disabled={codigo.length !== 6}>
              Confirmar y firmar
            </Boton>
            <div className="mt-4 flex justify-center gap-4 text-sm">
              <button type="button" onClick={enviar} disabled={espera > 0 || ocupado} className="font-medium text-marca-700 hover:underline disabled:text-slate-500 disabled:no-underline">
                {espera > 0 ? `Enviar otro en ${espera} s` : "Enviar otro código"}
              </button>
              <button type="button" onClick={() => ir(1)} disabled={ocupado} className="text-slate-600 hover:underline">
                Volver al contrato
              </button>
            </div>
          </form>
        ) : null}
      </div>
    </div>
  );
}

function Aviso({ texto }: { texto: string }) {
  return (
    <p role="alert" className="mt-4 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">
      {texto}
    </p>
  );
}
