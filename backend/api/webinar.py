"""
api/webinar.py
==============
Inscripción al webinar (frontend/public/webinar/) y sus correos: confirmación, recordatorios y cierre.

  POST /api/webinar/inscripcion   público (la página). Guarda y envía la confirmación.
  POST /api/webinar/cola          recordatorios que ya tocan. Lo mueve también el cron de /api/captacion/cola.
  GET  /api/webinar/resumen       cuántos inscritos hay, por sector (panel o clave de captación).

Fechas: las mismas de frontend/public/webinar/config.js (una prueba comprueba que coincidan).
WEBINAR_SALA_URL (Render): enlace de la videollamada. Sin él, los correos dicen que llega por correo.
Aquí NO se llama ni se escribe por WhatsApp a nadie: solo correos.
"""

from __future__ import annotations

import html
import logging
import os
import re
import threading
from datetime import datetime, timedelta
from typing import Any, Dict, List, Optional, Tuple

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request
from pydantic import BaseModel, Field

from api import captacion, correo
from api.horario import TZ
from api.limites import DIA, Rechazo, ip_del_cliente, limites
from api.metricas import metricas

logger = logging.getLogger("uvicorn.error")
router = APIRouter()

EDICION = "enero-2027"
DIAS = [datetime.fromisoformat("2027-01-20T10:00:00-05:00"), datetime.fromisoformat("2027-01-21T10:00:00-05:00")]
MINUTOS = 75
PAGINA = "https://www.machea.co/webinar/"
_CORREO = re.compile(r"^[^@\s,;<>\"]+@[^@\s,;<>\"]+\.[^@\s,;<>\"]+$")


class _Memoria:
    nombre = "memoria"

    def __init__(self) -> None:
        self.filas: Dict[Tuple[str, str], Dict[str, Any]] = {}
        self._l = threading.Lock()

    def guardar(self, fila: Dict[str, Any]) -> Tuple[Dict[str, Any], bool]:
        with self._l:
            k = (fila["edicion"], fila["correo"])
            nueva = k not in self.filas
            base = self.filas.setdefault(k, {"id": str(len(self.filas) + 1), "creado_en": datetime.now(TZ).isoformat(), "avisos": [], "baja": False})
            base.update(fila)
            return dict(base), nueva

    def traer(self, edicion: str, correo_: str) -> Optional[Dict[str, Any]]:
        return self.filas.get((edicion, correo_))

    def listar(self, edicion: str) -> List[Dict[str, Any]]:
        return [dict(f) for (e, _), f in self.filas.items() if e == edicion]

    def avisado(self, fila: Dict[str, Any], avisos: List[str]) -> bool:
        self.filas[(fila["edicion"], fila["correo"])]["avisos"] = avisos
        return True


class _Supabase:
    nombre = "supabase"
    RUTA = "/inscripciones_webinar"

    def __init__(self, base: Any) -> None:
        self._req = base._req

    def traer(self, edicion: str, correo_: str) -> Optional[Dict[str, Any]]:
        f = self._req("GET", self.RUTA, params={"edicion": f"eq.{edicion}", "correo": f"eq.{correo_}", "limit": "1"})
        return f[0] if f else None

    def guardar(self, fila: Dict[str, Any]) -> Tuple[Dict[str, Any], bool]:
        nueva = self.traer(fila["edicion"], fila["correo"]) is None
        f = self._req("POST", self.RUTA, params={"on_conflict": "edicion,correo"}, cuerpo=fila, prefer="resolution=merge-duplicates,return=representation")
        return f[0], nueva

    def listar(self, edicion: str) -> List[Dict[str, Any]]:
        filas: List[Dict[str, Any]] = []
        while True:                                            # PostgREST entrega máximo 1.000 por página
            p = self._req("GET", self.RUTA, params={"edicion": f"eq.{edicion}", "order": "creado_en.asc,id.asc", "limit": "1000", "offset": str(len(filas))})
            filas += p
            if len(p) < 1000:
                return filas

    def avisado(self, fila: Dict[str, Any], avisos: List[str]) -> bool:
        return bool(self._req("PATCH", self.RUTA, params={"id": f"eq.{fila['id']}"}, cuerpo={"avisos": avisos}))


_MEMORIA = _Memoria()


def almacen() -> Any:
    base = captacion.almacen()
    return _MEMORIA if base.nombre == "memoria" else _Supabase(base)


# ---------------------------------------------------------------------------
# Correos
# ---------------------------------------------------------------------------

_MESES = ("enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre")
_SEMANA = ("lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo")


def fecha_larga(d: datetime) -> str:
    d = d.astimezone(TZ)
    return f"{_SEMANA[d.weekday()]} {d.day} de {_MESES[d.month - 1]}, {d.hour % 12 or 12}:{d.minute:02d} {'a. m.' if d.hour < 12 else 'p. m.'}"


def _sala() -> str:
    s = (os.environ.get("WEBINAR_SALA_URL") or "").strip()
    return s if s.startswith("https://") else ""


def _armar(fila: Dict[str, Any], asunto: str, parrafos: List[str], boton: Tuple[str, str]) -> Dict[str, Any]:
    nombre = fila["nombre"].split()[0]
    texto = "\n\n".join([f"Hola, {nombre}.", *parrafos, f"{boton[0]}: {boton[1]}",
                         "Equipo Machea\nSi no quieres más correos del webinar, responde BAJA."])
    cuerpo = "".join(f'<p style="margin:0 0 16px">{html.escape(p)}</p>' for p in [f"Hola, {nombre}.", *parrafos])
    h = (f'<div style="background:#f5f6f8;padding:28px 12px;font-family:Arial,sans-serif;color:#1f2e42;font-size:16px;line-height:1.55">'
         f'<div style="max-width:560px;margin:auto;background:#fff;border-radius:18px;overflow:hidden">'
         f'<div style="background:#0d1830;color:#fff;padding:26px 30px;font-size:22px;font-weight:bold">machea <span style="color:#ff6259">·</span> Del lead al cierre</div>'
         f'<div style="padding:30px">{cuerpo}<p style="margin:26px 0"><a href="{html.escape(boton[1], quote=True)}" style="background:#d9382a;color:#fff;'
         f'text-decoration:none;padding:14px 24px;border-radius:12px;font-weight:bold;display:inline-block">{html.escape(boton[0])}</a></p>'
         f'<p style="font-size:13px;color:#5d6876;margin:0">Si no quieres más correos del webinar, responde BAJA.</p></div></div></div>')
    return {"to": fila["correo"], "subject": asunto, "html": h, "text": texto}


def _entrada() -> Tuple[str, str]:
    return ("Entrar a la sala", _sala()) if _sala() else ("Ver el programa", PAGINA)


def correo_confirmacion(fila: Dict[str, Any]) -> Dict[str, Any]:
    if fila["quiere"] == "piloto":
        return _armar(fila, "Recibimos tu pedido de piloto", [
            f"Ya tenemos los datos de {fila['empresa']} para el piloto: 25 días o hasta 30 leads tuyos, con el montaje incluido.",
            "Alguien del equipo te contacta en horario hábil para acordar el inicio. Ten a mano tu lista de proyectos o inmuebles."], ("Ver Machea", "https://www.machea.co/"))
    return _armar(fila, "Tu cupo en el webinar: Del lead al cierre", [
        f"Tu cupo está listo. Son dos sesiones en vivo de {MINUTOS} minutos (hora de Colombia):",
        f"Día 1, atraer y responder: {fecha_larga(DIAS[0])}", f"Día 2, confirmar, reactivar y automatizar: {fecha_larga(DIAS[1])}",
        "Este es el enlace para entrar los dos días." if _sala() else "Te enviaremos el enlace para entrar por este medio, antes de la primera sesión.",
        "Una tarea de dos minutos para llegar con ventaja: deja tus datos en tu propio anuncio y anota cuánto tardan en contactarte."], _entrada())


def _avisos() -> List[Tuple[str, datetime, datetime]]:
    """(clave, desde cuándo se envía, cuándo deja de tener sentido)."""
    fin = DIAS[1] + timedelta(minutes=MINUTOS)
    return [("dia1_24h", DIAS[0] - timedelta(hours=24), DIAS[0] - timedelta(hours=3)), ("dia1_1h", DIAS[0] - timedelta(hours=1), DIAS[0] + timedelta(minutes=20)),
            ("dia2_1h", DIAS[1] - timedelta(hours=1), DIAS[1] + timedelta(minutes=20)), ("cierre", fin + timedelta(hours=2), fin + timedelta(days=2))]


def correo_aviso(fila: Dict[str, Any], clave: str) -> Dict[str, Any]:
    if clave == "dia1_24h":
        return _armar(fila, "Mañana empezamos: Del lead al cierre", [f"Nos vemos el {fecha_larga(DIAS[0])}",
                      "¿Ya hiciste la prueba? Deja tus datos en tu propio anuncio y mide cuánto tardan en contactarte. Abrimos con eso."], _entrada())
    if clave == "dia1_1h":
        return _armar(fila, "Empezamos en una hora", [f"La primera sesión es a las {fecha_larga(DIAS[0]).split(', ')[1]} Ten a mano tus números del último mes: leads, visitas y ventas."], _entrada())
    if clave == "dia2_1h":
        return _armar(fila, "Hoy: demostración en vivo", [f"La segunda sesión es a las {fecha_larga(DIAS[1]).split(', ')[1]}",
                      "Veremos cómo confirmar citas, reactivar leads olvidados y una demostración en vivo."], _entrada())
    return _armar(fila, "Tu siguiente paso: 25 días con tus leads", ["Gracias por acompañarnos.",
                  "Si quieres comprobarlo en tu empresa, el piloto dura 25 días o hasta 30 leads tuyos, con el montaje incluido."], ("Pedir mi piloto", PAGINA + "?quiero=piloto"))


def procesar(ahora: Optional[datetime] = None) -> Dict[str, Any]:
    """Envía los recordatorios que ya tocan. Se puede llamar las veces que sea: cada aviso sale una sola vez."""
    ahora = ahora or datetime.now(TZ)
    tocan = [(c, d) for c, d, h in _avisos() if d <= ahora < h]
    if not tocan or not correo.configurado():
        return {"enviados": 0}
    a, enviados = almacen(), 0
    for f in a.listar(EDICION):
        if f.get("baja"):
            continue
        for clave, desde in tocan:
            ya = list(f.get("avisos") or [])
            if clave in ya or (clave != "cierre" and f["quiere"] == "piloto"):
                continue
            if clave == "cierre" and (not f.get("acepta_contacto") or f["quiere"] == "piloto"):   # es comercial: solo con esa autorización
                continue
            if clave == "dia1_24h" and datetime.fromisoformat(str(f["creado_en"]).replace("Z", "+00:00")) > desde:
                continue                                       # se inscribió hace nada: ya tiene la confirmación
            f["avisos"] = [*ya, clave]
            if a.avisado(f, f["avisos"]):                       # se marca ANTES: mejor uno perdido que uno repetido
                correo.enviar(correo_aviso(f, clave))
                enviados += 1
    return {"enviados": enviados}


# ---------------------------------------------------------------------------
# Rutas
# ---------------------------------------------------------------------------

class Inscripcion(BaseModel):
    nombre: str = Field(min_length=2, max_length=120)
    empresa: str = Field(min_length=2, max_length=200)
    sector: str = Field(max_length=20)
    correo: str = Field(min_length=5, max_length=254)
    telefono: str = Field(min_length=7, max_length=20)
    quiere: str = Field(default="webinar", max_length=10)
    acepto: bool = False
    acepta_contacto: bool = False
    origen: Dict[str, str] = Field(default_factory=dict)
    website: Optional[str] = None                              # trampa para bots


def _una_linea(t: str) -> str:
    return re.sub(r"\s+", " ", re.sub(r"[\x00-\x1f<>]", " ", t)).strip()


@router.post("/api/webinar/inscripcion")
def inscribir(e: Inscripcion, request: Request, tareas: BackgroundTasks):
    if e.website:
        return {"status": "inscrito", "correo": False}
    if not e.acepto:
        raise HTTPException(400, "Falta tu autorización para inscribirte.")
    correo_ = e.correo.strip().lower()
    if not _CORREO.match(correo_):
        raise HTTPException(400, "Revisa tu correo.")
    tel = captacion.e164_co(e.telefono)
    if not tel or not tel.startswith("+573"):
        raise HTTPException(400, "Escribe un celular colombiano de 10 dígitos que empiece por 3.")
    nombre, empresa = _una_linea(e.nombre), _una_linea(e.empresa)
    if len(nombre) < 2 or len(empresa) < 2:
        raise HTTPException(400, "Escribe tu nombre y el de tu empresa.")
    try:
        limites.tope_simple(llave=f"webinar-ip:{ip_del_cliente(request)}", tope=20, segundos=3600, mensaje="Demasiados intentos. Prueba en {m} minutos.")
        limites.tope_simple(llave=f"webinar:{correo_}", tope=4, segundos=DIA, mensaje="Ya te inscribiste con este correo.")
    except Rechazo as r:
        raise HTTPException(429, str(r)) from r
    a = almacen()
    if a.nombre == "memoria" and os.environ.get("RENDER_SERVICE_NAME"):
        raise HTTPException(503, "No hay dónde guardar la inscripción.")     # la página usa entonces su otro camino
    fila = {"edicion": EDICION, "nombre": nombre, "empresa": empresa, "sector": e.sector if e.sector in ("inmobiliaria", "constructora") else "otro",
            "correo": correo_, "telefono": tel[3:], "quiere": "piloto" if e.quiere == "piloto" else "webinar", "autorizo_en": datetime.now(TZ).isoformat(),
            "acepta_contacto": e.acepta_contacto, "origen": {str(k)[:30]: str(v)[:80] for k, v in list(e.origen.items())[:8]}}
    try:
        f, nueva = a.guardar(fila)
    except Exception as exc:
        logger.warning("webinar: no se pudo guardar: %s", type(exc).__name__)
        raise HTTPException(503, "No pudimos guardar tu inscripción.") from exc
    metricas.registrar("webinar_inscrito", f"Webinar: {fila['quiere']} · {fila['sector']}", "info")
    tareas.add_task(correo.enviar, correo_confirmacion(f))
    if fila["quiere"] == "piloto":
        tareas.add_task(correo.enviar, {"to": correo.CORREO_RESPUESTA_DEFECTO, "subject": f"Piloto pedido: {empresa}"[:150],
                                        "text": f"{nombre}, de {empresa} ({fila['sector']}), pidió el piloto desde el webinar.\nCorreo: {correo_}\nCelular: {fila['telefono']}"})
    return {"status": "inscrito" if nueva else "actualizado", "correo": correo.configurado()}


@router.post("/api/webinar/cola")
def cola(_s=Depends(captacion.exigir_acceso)):
    return procesar()


@router.get("/api/webinar/resumen")
def resumen(_s=Depends(captacion.exigir_acceso)):
    filas = almacen().listar(EDICION)
    cuenta = lambda k: {v: sum(1 for f in filas if f[k] == v) for v in sorted({f[k] for f in filas})}   # noqa: E731
    return {"edicion": EDICION, "total": len(filas), "por_sector": cuenta("sector"), "por_pedido": cuenta("quiere")}
