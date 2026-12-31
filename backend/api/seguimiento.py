"""
api/seguimiento.py
==================
Qué hacer cuando Manuela termina una llamada: si la persona no contestó, colgó antes
de calificar, o la llamada salió completa, se le escribe por WhatsApp.

CÓMO FUNCIONA. El receptor del webhook post-llamada (`/webhooks/dapta/resultado`) llama a
`seguimiento_de(...)` con la llamada que Dapta reporta. Si hay que escribir, se dispara
un flow de Dapta (`DAPTA_WHATSAPP_FLOW_URL`) que envía una PLANTILLA aprobada de WhatsApp.
Sin esa variable no pasa nada: se puede desplegar ya y encender cuando exista la línea.

REGLAS DE META que condicionan esto (por eso es una plantilla y no un texto libre):
  * El primer mensaje a alguien que no ha escrito en 24 h tiene que ser una plantilla
    aprobada.
  * La persona tiene que haber dado su permiso para que la contacten por WhatsApp. El
    formulario lo pide en su texto de consentimiento.

TRES CASOS:
  no_contesto  buzón, ocupado, sin respuesta, no se pudo marcar, o colgó casi al instante.
  colgo        contestó pero colgó (o dejó de hablar) sin llegar a calificar.
  completa     la llamada salió bien: se le deja por escrito el resumen y la ficha.

Un solo envío por llamada (`call_id`) y como máximo 2 al día por teléfono.
"""

from __future__ import annotations

import json
import logging
import os
from collections import OrderedDict
from typing import Any, Callable, Dict, List, Optional

from api import exclusiones, horario, programados
from api.limites import DIA, Rechazo, limites

logger = logging.getLogger("uvicorn.error")

# Razones de desconexión de Dapta que significan "nadie habló con Manuela".
SIN_CONTACTO = {
    "voicemail_reached", "dial_no_answer", "dial_busy", "dial_failed", "no_answer", "busy",
    "failed", "machine_detected", "invalid_destination", "telephony_provider_permission_denied",
    "error_no_audio_received",
}
COLGO = {"user_hangup", "inactivity", "max_duration_reached"}
DURACION_MINIMA_MS = 8_000          # menos que esto no hubo conversación, aunque la razón sea otra

_ENVIADAS: "OrderedDict[str, bool]" = OrderedDict()

# Quién se entera de cada envío que salió bien (app.py registra llamadas.marcar_whatsapp para contar el consumo).
AL_ENVIAR: List[Callable[[Dict[str, Any]], None]] = []
_MAX_ENVIADAS = 2000


def _analisis(llamada: Dict[str, Any]) -> Dict[str, Any]:
    a = llamada.get("call_analysis")
    if isinstance(a, str):
        try:
            a = json.loads(a)
        except ValueError:
            a = {}
    return a if isinstance(a, dict) else {}


def clasificar(llamada: Dict[str, Any]) -> Optional[str]:
    """'no_contesto' | 'colgo' | 'completa' | None (no escribir)."""
    razon = str(llamada.get("disconnection_reason") or "").lower()
    try:
        duracion = int(llamada.get("duration_ms") or 0)
    except (TypeError, ValueError):
        duracion = 0
    analisis = _analisis(llamada)
    datos = analisis.get("custom_analysis_data") or {}
    if isinstance(datos, str):
        try:
            datos = json.loads(datos)
        except ValueError:
            datos = {}

    if razon in SIN_CONTACTO or (razon and razon not in COLGO and duracion < DURACION_MINIMA_MS):
        return "no_contesto"
    if analisis.get("in_voicemail"):
        return "no_contesto"
    if duracion < DURACION_MINIMA_MS:
        return "no_contesto"
    if (analisis.get("call_successful") is True or datos.get("estado_del_lead") == "qualified"
            or str(datos.get("cita_agendada")).lower() == "true"):
        return "completa"
    if razon in COLGO or analisis.get("call_successful") is False:
        return "colgo"
    return None


def _plantilla(caso: str) -> str:
    if caso == "completa":
        return os.environ.get("WHATSAPP_PLANTILLA_RESUMEN", "resumen_y_ficha")
    return os.environ.get("WHATSAPP_PLANTILLA_NO_LOGRADO", "contacto_no_logrado")


def preparar(llamada: Dict[str, Any], telefono_e164: str) -> Optional[Dict[str, Any]]:
    """El pedido para el flow de WhatsApp, o None si no hay que escribir (o ya se escribió)."""
    caso = clasificar(llamada)
    if not caso:
        return None
    call_id = str(llamada.get("call_id") or llamada.get("id") or "")
    if call_id:
        if call_id in _ENVIADAS:
            return None
        _ENVIADAS[call_id] = True
        while len(_ENVIADAS) > _MAX_ENVIADAS:
            _ENVIADAS.popitem(last=False)
    try:
        limites.tope_simple(llave=f"wa:{telefono_e164[-10:]}", tope=2, segundos=DIA, mensaje="")
    except Rechazo:
        logger.warning("seguimiento: tope diario de WhatsApp para ...%s", telefono_e164[-4:])
        return None

    v = llamada.get("dynamic_variables") or llamada.get("llm_dynamic_variables") or {}
    if isinstance(v, str):
        try:
            v = json.loads(v)
        except ValueError:
            v = {}
    resumen = (_analisis(llamada).get("call_summary") or "")[:300]
    datos = _analisis(llamada).get("custom_analysis_data") or {}
    if isinstance(datos, str):
        try:
            datos = json.loads(datos)
        except ValueError:
            datos = {}
    return {
        "call_id": call_id or None,
        "telefono": telefono_e164,
        "plantilla": _plantilla(caso),
        "caso": caso,
        "motivo": str(llamada.get("disconnection_reason") or ""),
        "nombre": v.get("contact_name") or "",
        "proyecto": v.get("proyecto_recomendado") or "",
        "nombre_marca": v.get("nombre_marca") or "Machea",
        "modo_demo": str(v.get("modo_demo") or "false").lower() == "true",
        "resumen": resumen,
        # Si Manuela dejó una cita, el mensaje puede recordarla ("quedamos el martes 21, 4:00 p. m.").
        "cita_confirmada": str(datos.get("cita_agendada")).lower() == "true",
        "cita": str(datos.get("fecha_de_seguimiento") or "")[:80],
        "fecha_hora_cita": str(datos.get("fecha_hora_cita") or "")[:32],
    }


def enviar(pedido: Dict[str, Any]) -> None:
    """Dispara el flow de Dapta que manda la plantilla. Best-effort: nunca rompe el webhook."""
    url = os.environ.get("DAPTA_WHATSAPP_FLOW_URL")
    if not url:
        return
    try:
        import httpx
        with httpx.Client(timeout=15.0) as c:
            c.post(url, json=pedido).raise_for_status()
        logger.info("seguimiento WhatsApp enviado: caso=%s tel=...%s", pedido["caso"], pedido["telefono"][-4:])
    except Exception as exc:
        logger.warning("seguimiento WhatsApp falló: %s", exc)
        return
    _avisar_envio(pedido)


def _avisar_envio(pedido: Dict[str, Any]) -> None:
    for f in AL_ENVIAR:
        try:
            f(pedido)
        except Exception as exc:  # noqa: BLE001
            logger.warning("seguimiento: aviso de envío falló: %s", exc)


def despachar(pedido: Dict[str, Any], ahora: Optional[Any] = None) -> str:
    """Lo que usa el webhook: no escribe a quien pidió no ser contactado y aplaza lo que cae fuera del horario de la
    Ley 2300 (api/horario.py) para el siguiente horario permitido (api/programados.py)."""
    if exclusiones.excluido(pedido.get("telefono")):
        logger.info("seguimiento: ...%s está en la lista de exclusión, no se escribe", str(pedido.get("telefono"))[-4:])
        return "excluido"
    ok, _ = horario.ventana_permitida(ahora)
    if not ok:
        cuando = horario.proxima_ventana(ahora)
        programados.programar("whatsapp", pedido["telefono"], pedido, cuando)
        return "programado"
    enviar(pedido)
    return "enviado"


def _enviar_programado(pedido: Dict[str, Any]) -> None:
    """Desde la cola: aquí sí tiene que fallar en voz alta, para que la cola lo reintente."""
    url = os.environ.get("DAPTA_WHATSAPP_FLOW_URL")
    if not url:
        raise RuntimeError("DAPTA_WHATSAPP_FLOW_URL no está configurado")
    import httpx
    with httpx.Client(timeout=15.0) as c:
        c.post(url, json=pedido).raise_for_status()
    logger.info("seguimiento WhatsApp programado enviado: caso=%s tel=...%s", pedido.get("caso"), str(pedido.get("telefono"))[-4:])
    _avisar_envio(pedido)


programados.EJECUTORES["whatsapp"] = _enviar_programado



# ---------------------------------------------------------------------------
# Camila (B2B): WhatsApp para calificar y confirmar demos a quien pidió una demostración
# ---------------------------------------------------------------------------
#
# Cuando Camila cuelga, a la persona se le escribe por WhatsApp para seguir calificando o para dejar la demo
# confirmada. Las respuestas las atiende «Camila Texto» (el agente de texto asignado a esa línea).
#
#   plantilla                     cuándo                                               categoría Meta
#   machea_demo_confirmada        quedó la demo con día y hora exactos                 UTILIDAD
#   machea_demo_pendiente         pidió la demo y no quedó agendada (no contestó,      UTILIDAD
#                                 colgó, o quedó solo una franja)
#   machea_reactivacion           lead frío del CRM al que Camila no alcanzó a llamar       MARKETING
#                                 (solo si en el CRM se marcó «escribirle por WhatsApp»)
#   machea_captacion_inicial      lista fría (no pidió nada). APAGADA: exige visto     MARKETING
#                                 bueno de Diego (Ley 2300 y datos) y CAPTACION_WHATSAPP_FRIO=true
#
# Interruptores (todo apagado por defecto, se puede desplegar ya):
#   CAPTACION_WHATSAPP=true            enciende el envío (además requiere DAPTA_WHATSAPP_CAMILA_FLOW_URL)
#   DAPTA_WHATSAPP_CAMILA_FLOW_URL     el flow de Dapta que envía la plantilla (distinto del de Manuela)
#   CAPTACION_WHATSAPP_FRIO=true       permite escribir también a la lista fría
#
# Reglas que no se saltan: nunca a quien pidió no ser contactado, número equivocado, no le interesa o su interés fue
# bajo; una sola vez cada plantilla por prospecto; máximo 2 mensajes al día por teléfono; y solo dentro del horario
# (fuera de él queda pendiente y lo envía la cola).

import threading
from datetime import datetime

B2B_DEMO_CONFIRMADA = "machea_demo_confirmada"
B2B_DEMO_PENDIENTE = "machea_demo_pendiente"
B2B_CAPTACION_INICIAL = "machea_captacion_inicial"
B2B_REACTIVACION = "machea_reactivacion"                          # lead frío al que la llamada no alcanzó
B2B_RECORDATORIO_FECHA = "machea_demo_recordatorio_fecha"      # «tu demostración es el martes 24 a las 4:00 p. m.»
B2B_RECORDATORIO_HOY = "machea_demo_recordatorio"              # «hoy a las 4:00 p. m. es tu demostración»

_NO_ESCRIBIR = {"numero_equivocado", "no_interesado", "ya_tiene_solucion", "pidio_no_ser_contactado"}
_ESTADOS_BLOQUEADOS = {"no_contactar", "numero_invalido", "no_interesado"}
_DIAS = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"]
_MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"]


def b2b_activo() -> bool:
    return os.environ.get("CAPTACION_WHATSAPP", "").lower() == "true" and bool(os.environ.get("DAPTA_WHATSAPP_CAMILA_FLOW_URL"))


def fecha_y_hora(inicio_iso: Optional[str]) -> tuple:
    """'2026-11-24T16:00:00-05:00' -> ('martes 24 de noviembre', '4:00 p. m.'); (None, None) si no es una hora exacta."""
    try:
        d = datetime.fromisoformat(str(inicio_iso))
    except ValueError:
        return None, None
    return (f"{_DIAS[d.weekday()]} {d.day} de {_MESES[d.month - 1]}",
            f"{d.hour % 12 or 12}:{d.minute:02d} {'a. m.' if d.hour < 12 else 'p. m.'}")


def plantilla_b2b(p: Dict[str, Any], datos: Dict[str, Any], *, demo: bool, no_contactar: bool, inicio_iso: Optional[str],
                  sin_contacto: bool = False) -> Optional[str]:
    """Qué plantilla corresponde (o None si no hay que escribir). No mira horarios ni topes: eso es de preparar_b2b."""
    if no_contactar or p.get("estado") in _ESTADOS_BLOQUEADOS:
        return None
    if str(datos.get("motivo_no_demo") or "").lower() in _NO_ESCRIBIR or str(datos.get("interes") or "").lower() == "bajo":
        return None
    reactivacion = (p.get("calificacion") or {}).get("reactivacion")
    if reactivacion:
        # La regla de las secuencias: a quien la llamada no alcanzó, desde el intento que se eligió; a quien sí habló, no
        # (salvo para confirmarle la demo que acaba de agendar). Sin elegirlo en el CRM, no se escribe.
        desde = reactivacion.get("whatsapp_tras_intento")
        if not desde:
            return None
        if demo:
            return B2B_DEMO_CONFIRMADA if fecha_y_hora(inicio_iso)[0] else None
        return B2B_REACTIVACION if sin_contacto and int(p.get("intentos") or 0) >= int(desde) else None
    if p.get("origen") != "demo_web":
        return B2B_CAPTACION_INICIAL if os.environ.get("CAPTACION_WHATSAPP_FRIO", "").lower() == "true" and not demo else None
    if demo and fecha_y_hora(inicio_iso)[0]:
        return B2B_DEMO_CONFIRMADA
    return B2B_DEMO_PENDIENTE


def preparar_b2b(p: Dict[str, Any], telefono_e164: str, call_id: str, datos: Dict[str, Any], *, demo: bool, no_contactar: bool,
                 inicio_iso: Optional[str], resumen: str = "", sin_contacto: bool = False) -> Optional[Dict[str, Any]]:
    """El pedido para el flow de WhatsApp de Camila, o None si no se debe escribir (o ya se escribió)."""
    plantilla = plantilla_b2b(p, datos, demo=demo, no_contactar=no_contactar, inicio_iso=inicio_iso, sin_contacto=sin_contacto)
    if not plantilla:
        return None
    if exclusiones.excluido(telefono_e164):          # pidió no ser contactado (Manuela, Camila o WhatsApp): nunca se escribe
        return None
    enviadas = ((p.get("calificacion") or {}).get("whatsapp") or {}).get("enviadas") or []
    if plantilla in enviadas:
        return None
    if call_id:
        if "b2b:" + call_id in _ENVIADAS:
            return None
        _ENVIADAS["b2b:" + call_id] = True
        while len(_ENVIADAS) > _MAX_ENVIADAS:
            _ENVIADAS.popitem(last=False)
    try:
        limites.tope_simple(llave=f"wa:{telefono_e164[-10:]}", tope=2, segundos=DIA, mensaje="")
    except Rechazo:
        logger.warning("seguimiento B2B: tope diario de WhatsApp para ...%s", telefono_e164[-4:])
        return None
    fecha, hora = fecha_y_hora(inicio_iso) if plantilla == B2B_DEMO_CONFIRMADA else (None, None)
    nombre = str(p.get("contacto_nombre") or "").strip().split(" ")[0]
    return {
        "agente": "camila",
        "telefono": telefono_e164,
        "plantilla": plantilla,
        "prospecto_id": p.get("id"),
        "origen": p.get("origen"),
        # Variables de la plantilla (en Dapta se llaman igual). Nunca vacías: Meta rechaza una variable sin valor.
        "nombre": nombre or "equipo",
        "empresa": str(p.get("empresa") or "tu empresa")[:60],
        "fecha": fecha or "",
        "hora": hora or "",
        # Contexto para «Camila Texto» (variables de la conversación): cuando la persona responde, ya sabe qué se habló.
        "nombre_contacto": str(p.get("contacto_nombre") or "")[:80],
        "demo_agendada": "true" if demo else "false",
        "fecha_hora_demo": f"{fecha} a las {hora}" if fecha else "",
        "resumen": str(resumen or "")[:300],
    }


def enviar_b2b(pedido: Dict[str, Any]) -> bool:
    """Dispara el flow de Dapta de Camila. Best-effort: nunca rompe el webhook. True si Dapta lo aceptó."""
    url = os.environ.get("DAPTA_WHATSAPP_CAMILA_FLOW_URL")
    if not url:
        return False
    try:
        import httpx
        with httpx.Client(timeout=15.0) as c:
            c.post(url, json=pedido).raise_for_status()
        logger.info("seguimiento B2B WhatsApp enviado: plantilla=%s tel=...%s", pedido["plantilla"], pedido["telefono"][-4:])
        return True
    except Exception as exc:
        logger.warning("seguimiento B2B WhatsApp falló: %s", exc)
        return False


def enviar_b2b_en_segundo_plano(pedido: Dict[str, Any]) -> None:
    threading.Thread(target=enviar_b2b, args=(pedido,), daemon=True).start()


# ---------------------------------------------------------------------------
# Recordatorios de la cita (los envía la cola, cada ~10 min)
# ---------------------------------------------------------------------------
#
# Cadencia según qué tan lejos esté la demostración (todo a las 10:00 a. m., dentro del horario):
#   · a más de 10 días: un recordatorio cada 10 días
#   · desde 5 días antes: uno a los 5 días
#   · siempre: el día antes y el mismo día (3 horas antes, nunca antes de las 8:00)
# Un recordatorio no se manda si queda a menos de 2 horas de ahora, a menos de 1 hora del anterior, ni después de la cita.

from datetime import timedelta
from typing import Callable, List

HORA_RECORDATORIO = 10
MARGEN_MINIMO = timedelta(hours=2)
SEPARACION_MINIMA = timedelta(hours=1)
TOLERANCIA_RETRASO = timedelta(hours=3)      # un recordatorio que se atrasó más que esto (cron caído) ya no se manda


def calcular_recordatorios(ahora: datetime, inicio: datetime, ajustar: Callable[[datetime], datetime]) -> List[Dict[str, Any]]:
    """[{cuando, plantilla, enviado}] en orden. `ajustar` mueve una hora al primer instante dentro del horario."""
    if inicio <= ahora + MARGEN_MINIMO:
        return []
    tz = inicio.tzinfo
    dias = (inicio.date() - ahora.date()).days

    def a_las(dia, hora=HORA_RECORDATORIO):
        return datetime(dia.year, dia.month, dia.day, hora, 0, tzinfo=tz)

    candidatos = []
    if dias > 10:
        k = 1
        while (inicio.date() - (ahora.date() + timedelta(days=10 * k))).days >= 5:
            candidatos.append((a_las(ahora.date() + timedelta(days=10 * k)), B2B_RECORDATORIO_FECHA))
            k += 1
    if dias >= 5:
        candidatos.append((a_las(inicio.date() - timedelta(days=5)), B2B_RECORDATORIO_FECHA))
    if dias >= 2:
        candidatos.append((a_las(inicio.date() - timedelta(days=1)), B2B_RECORDATORIO_FECHA))
    candidatos.append((max(a_las(inicio.date(), 8), inicio - timedelta(hours=3)), B2B_RECORDATORIO_HOY))

    salida: List[Dict[str, Any]] = []
    for t, plantilla in sorted(candidatos, key=lambda c: c[0]):
        t = ajustar(t)
        if t < ahora + MARGEN_MINIMO or t >= inicio - timedelta(minutes=30):
            continue
        if salida and t - datetime.fromisoformat(salida[-1]["cuando"]) < SEPARACION_MINIMA:
            continue
        salida.append({"cuando": t.isoformat(), "plantilla": plantilla, "enviado": False})
    return salida


def pedido_recordatorio(p: Dict[str, Any], plantilla: str, inicio_iso: str, telefono_e164: str) -> Optional[Dict[str, Any]]:
    """El pedido para el flow de un recordatorio, o None si ya hay demasiados mensajes hoy a ese teléfono."""
    if exclusiones.excluido(telefono_e164):
        return None
    try:
        limites.tope_simple(llave=f"wr:{telefono_e164[-10:]}", tope=2, segundos=DIA, mensaje="")
    except Rechazo:
        return None
    fecha, hora = fecha_y_hora(inicio_iso)
    if not fecha:
        return None
    return {
        "agente": "camila", "telefono": telefono_e164, "plantilla": plantilla, "prospecto_id": p.get("id"), "origen": p.get("origen"),
        "nombre": (str(p.get("contacto_nombre") or "").strip().split(" ")[0] or "equipo"),
        "empresa": str(p.get("empresa") or "tu empresa")[:60], "fecha": fecha, "hora": hora,
        "nombre_contacto": str(p.get("contacto_nombre") or "")[:80], "demo_agendada": "true", "fecha_hora_demo": f"{fecha} a las {hora}",
    }
