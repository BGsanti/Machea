"""Receptor del webhook de los agentes de texto de Dapta (Manuela Texto y Camila Texto).

Dapta manda un POST cuando se cierra cada conversación, con el análisis (docs.dapta.ai, «Post-Conversation
Analysis»): `conversation_id`, `success`, `success_score`, `success_reason` y `variable_snapshots`. No trae
teléfono por sí solo: el agente lo entrega si se declara como variable (`telefono`) en su análisis.

  * Se protege con un secreto en la URL (TEXTO_WEBHOOK_SECRET, 24+ caracteres), como el de Camila:
    `https://<api>/webhooks/dapta/texto?k=<secreto>&agente=manuela` (o `agente=camila`).
  * Sin secreto configurado responde 404; con secreto malo, 401.
  * El cuerpo se lee sin suponer su forma (puede venir anidado en `data` o `analysis`), y no se registra
    la conversación ni nada fuera de lo mínimo.
  * Por ahora el resultado vive en memoria (se pierde al reiniciar): se guarda en la base cuando se vea un
    envío real y se sepa qué trae. Mientras tanto queda en el registro del servidor y en las métricas.
"""

import hmac
import json
import logging
import os
import threading
from collections import OrderedDict
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, Optional

from fastapi import APIRouter, HTTPException, Request

from api import captacion
from api import exclusiones
from api import grabaciones
from api import seguimiento
from api.metricas import enmascarar_telefono, metricas

logger = logging.getLogger("machea.texto")
router = APIRouter()

TZ_BOGOTA = timezone(timedelta(hours=-5))
AGENTES = ("manuela", "camila")
TOPE = 500

_CERROJO = threading.Lock()
RESULTADOS_TEXTO: "OrderedDict[str, Dict[str, Any]]" = OrderedDict()


def _dict(valor: Any) -> Dict[str, Any]:
    """Un dict, venga como objeto o como texto JSON; cualquier otra cosa, vacío."""
    if isinstance(valor, str):
        try:
            valor = json.loads(valor)
        except ValueError:
            return {}
    return valor if isinstance(valor, dict) else {}


def _bool(v: Any) -> Optional[bool]:
    if isinstance(v, bool):
        return v
    if isinstance(v, str) and v.strip().lower() in ("true", "false"):
        return v.strip().lower() == "true"
    return None


def _num(v: Any) -> Optional[float]:
    try:
        return None if v is None or isinstance(v, bool) else float(v)
    except (TypeError, ValueError):
        return None


def _primero(*fuentes: Dict[str, Any], claves: tuple) -> Any:
    for d in fuentes:
        for c in claves:
            if d.get(c) not in (None, ""):
                return d[c]
    return None


def interpretar(body: Any, agente: str) -> Optional[Dict[str, Any]]:
    """Del cuerpo que mande Dapta saca el registro que guardamos. None si no trae una conversación."""
    raiz = _dict(body)
    capas = [raiz]
    for clave in ("data", "analysis", "conversation"):
        sub = _dict(raiz.get(clave))
        if sub:
            capas.append(sub)
    conversacion = _primero(*capas, claves=("conversation_id", "conversationId"))
    if not conversacion:
        return None
    variables: Dict[str, Any] = {}
    for capa in capas:
        variables.update(_dict(capa.get("variable_snapshots") or capa.get("variables")))
    # El primero que sirva: `telefono` puede venir a medias, y `phone_number` trae un código («CO.148…») si WhatsApp oculta el número.
    crudos = [d.get(c) for c in ("telefono", "phone_number", "phone", "contact_phone") for d in (variables, *capas)]
    telefono = next((t for t in (captacion.e164_co(str(x)) for x in crudos if x) if t), None)
    return {
        "agente": agente,
        "conversation_id": str(conversacion)[:120],
        "recibido_en": datetime.now(TZ_BOGOTA).isoformat(),
        "telefono": telefono,
        "exito": _bool(_primero(*capas, claves=("success",))),
        "puntaje": _num(_primero(*capas, claves=("success_score",))),
        "motivo": str(_primero(*capas, claves=("success_reason",)) or "")[:500] or None,
        "cierre": str(_primero(*capas, claves=("close_reason",)) or "")[:60] or None,
        "variables": {str(k)[:60]: (v if isinstance(v, (bool, int, float)) else str(v)[:500])
                      for k, v in variables.items() if v not in (None, "")},
    }


def guardar(registro: Dict[str, Any]) -> None:
    """Un segundo envío de la misma conversación completa el primero, no lo borra."""
    with _CERROJO:
        previo = RESULTADOS_TEXTO.pop(registro["conversation_id"], {})
        nuevo = {**previo, **{k: v for k, v in registro.items() if v not in (None, "", {})}}
        nuevo["variables"] = {**previo.get("variables", {}), **registro.get("variables", {})}
        RESULTADOS_TEXTO[registro["conversation_id"]] = nuevo
        while len(RESULTADOS_TEXTO) > TOPE:
            RESULTADOS_TEXTO.popitem(last=False)


_ESTADOS_QUE_AVANZAN = ("nuevo", "en_cola", "llamando", "contactado", "sin_respuesta", "calificado")


def _misma_hora(a: Any, b: Any) -> bool:
    """La base devuelve las horas en UTC y aquí van en hora de Colombia: se comparan como instantes, no como texto."""
    if not a or not b:
        return (a or None) == (b or None)
    try:
        return datetime.fromisoformat(str(a).replace("Z", "+00:00")) == datetime.fromisoformat(str(b).replace("Z", "+00:00"))
    except (ValueError, TypeError):
        return a == b


def _prospecto_nuevo(registro: Dict[str, Any], v: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    """Quien escribe primero al WhatsApp de Machea no está en la lista de Camila. Si es una inmobiliaria o constructora (o dejó
    una demo acordada) se crea, para que llegue al CRM. Lo demás (curiosos, compradores de vivienda) no se guarda."""
    tipo = str(v.get("tipo_empresa") or "").lower()
    if tipo not in ("inmobiliaria", "constructora") and not (_bool(v.get("demo_agendada")) is True and tipo != "otro"):
        return None
    nombre, empresa = str(v.get("nombre_contacto") or "").strip()[:120], str(v.get("empresa") or "").strip()[:200]
    fila = {"telefono": captacion._digitos(registro["telefono"]), "origen": "manual", "estado": "contactado",
            "empresa": empresa if len(empresa) > 1 else (f"{nombre} (WhatsApp)" if nombre else "Escribió por WhatsApp"),
            "calificacion": {"canal_entrada": "whatsapp"},
            "notas": "\n".join(t for t in ("Escribió al WhatsApp de Machea.", str(v.get("resumen") or "").strip()[:900]) if t)}
    return captacion.almacen().crear_o_traer(fila)[0]


def aplicar_a_prospecto(registro: Dict[str, Any]) -> Optional[str]:
    """Lo que se habló por WhatsApp con Camila Texto pasa al prospecto (y de ahí al CRM de Machea).

    Solo para `agente=camila` y solo si la conversación trae un teléfono colombiano. Si ese teléfono no era un prospecto y es de
    una empresa del sector, lo crea. Devuelve lo que hizo («no_contactar», «demo_agendada», «calificado», «no_interesado») o None
    si no hizo nada."""
    if registro.get("agente") != "camila" or not registro.get("telefono"):
        return None
    a = captacion.almacen()
    if "unanswered" in (registro.get("cierre"), registro.get("motivo")):       # plantilla sin respuesta: nadie dijo nada
        return None
    v = registro.get("variables") or {}
    p = a.por_telefono(captacion._digitos(registro["telefono"]))
    if p is None and _bool(v.get("no_contactar")) is True:                     # pidió la baja sin ser prospecto: igual se respeta
        exclusiones.excluir(registro["telefono"], "whatsapp", "no_contactar")
        return "no_contactar"
    if p is None:
        p = _prospecto_nuevo(registro, v)
    if p is None:
        return None
    calif = {**(p.get("calificacion") or {})}
    for k in ("leads_mes", "crm_actual", "fuente_leads"):
        if v.get(k) not in (None, ""):
            calif[k] = v[k]
    if str(v.get("es_decisor") or "").lower() in ("si", "influye", "no", "no_sabe"):
        calif["es_decisor"] = str(v["es_decisor"]).lower()
    if str(v.get("interes") or "").lower() in ("alto", "medio", "bajo"):
        calif["interes"] = str(v["interes"]).lower()
    if v.get("tiempo_respuesta") not in (None, ""):
        calif["tiempo_respuesta_texto"] = str(v["tiempo_respuesta"])[:200]
    if v.get("motivo_no_demo") not in (None, ""):
        calif["motivo_no_demo"] = str(v["motivo_no_demo"])[:80]
    demo = _bool(v.get("demo_agendada")) is True
    no_contactar = _bool(v.get("no_contactar")) is True
    cambios: Dict[str, Any] = {"calificacion": calif}
    if str(v.get("tipo_empresa") or "").lower() in captacion.TIPOS_EMPRESA:
        cambios["tipo_empresa"] = str(v["tipo_empresa"]).lower()
    if v.get("nombre_contacto"):
        cambios["contacto_nombre"] = str(v["nombre_contacto"])[:120]
    if v.get("cargo_contacto"):
        cambios["contacto_cargo"] = str(v["cargo_contacto"])[:120]

    if no_contactar:
        wa = {k: x for k, x in (calif.get("whatsapp") or {}).items() if k != "pendiente"}
        cambios.update(estado="no_contactar", score="X", puntos=0, calificacion={**calif, "whatsapp": wa})
        exclusiones.excluir(registro["telefono"], "whatsapp", "no_contactar")       # lista de exclusión (Ley 2300 / Habeas Data)
        resultado = "no_contactar"
    else:
        puntos, letra = captacion.puntuar({**calif, "demo_agendada": demo, "no_contactar": False})
        if demo:
            cambios.update(estado="demo_agendada", score=letra, puntos=puntos)
            inicio = captacion._inicio_cita(v.get("fecha_hora_demo"))
            if not any(c.get("prospecto_id") == p["id"] and _misma_hora(c.get("inicio"), inicio) and c.get("tipo") == "demo" for c in a.listar_citas()):
                a.crear_cita({"prospecto_id": p["id"], "tipo": "demo", "inicio": inicio,
                              "texto_acordado": str(v.get("fecha_hora_demo") or "")[:160] or None,
                              "canal": "whatsapp", "estado": "confirmada", "origen": "agente_camila",
                              "notas": str(v.get("resumen") or "")[:500] or None})
            resultado = "demo_agendada"
            if inicio and seguimiento.b2b_activo():          # la cita se agendó (o se cambió) por WhatsApp: recordatorios nuevos
                wa = {**(calif.get("whatsapp") or {})}
                ya_enviados = [r for r in wa.get("recordatorios") or [] if r.get("enviado")]
                nuevos = seguimiento.calcular_recordatorios(datetime.now(TZ_BOGOTA), datetime.fromisoformat(inicio), captacion.proxima_ventana)
                cambios["calificacion"] = {**calif, "whatsapp": {**wa, "demo_inicio": inicio, "recordatorios": ya_enviados + nuevos}}
        elif calif.get("interes") == "bajo" or str(calif.get("motivo_no_demo") or "").lower() in ("no_interesado", "ya_tiene_solucion"):
            cambios.update(estado="no_interesado", score=letra, puntos=puntos)
            resultado = "no_interesado"
        elif p.get("estado") in _ESTADOS_QUE_AVANZAN:
            cambios.update(estado="calificado", score=letra, puntos=puntos)
            resultado = "calificado"
        else:
            resultado = "sin_cambio"
    a.actualizar(p["id"], **cambios)
    return resultado


@router.post("/webhooks/dapta/texto")
async def webhook_texto(request: Request):
    secreto = os.environ.get("TEXTO_WEBHOOK_SECRET", "")
    if len(secreto) < 24:
        raise HTTPException(404, "No disponible")
    if not hmac.compare_digest(request.query_params.get("k", ""), secreto):
        raise HTTPException(401, "No autorizado")
    agente = request.query_params.get("agente", "").lower()
    if agente not in AGENTES:
        agente = "desconocido"
    try:
        body = await request.json()
    except ValueError:
        raise HTTPException(400, "El cuerpo debe ser JSON")
    logger.info("webhook texto (%s): %s", agente,
                json.dumps(grabaciones.para_registro(body), ensure_ascii=False)[:3000])
    registro = interpretar(body, agente)
    if registro is None:
        logger.warning("webhook texto sin conversation_id reconocible: %s",
                       list(body.keys()) if isinstance(body, dict) else type(body).__name__)
        return {"status": "ignorado", "detalle": "sin conversation_id"}
    guardar(registro)
    donde = enmascarar_telefono(registro["telefono"]) if registro["telefono"] else "sin teléfono"
    resultado = {True: "exitosa", False: "sin éxito", None: "sin evaluar"}[registro["exito"]]
    metricas.registrar("texto_recibido", f"Conversación de texto {resultado} ({agente}) · {donde}", "ok")
    aplicado = None
    try:                                           # el resultado pasa al prospecto, sin que un fallo rompa el webhook
        aplicado = aplicar_a_prospecto(registro)
        if aplicado:
            metricas.registrar("texto_aplicado", f"WhatsApp de Camila: {aplicado} · {donde}", "ok")
    except Exception:
        logger.exception("webhook texto: no se pudo pasar el resultado al prospecto")
    return {"status": "ok", **({"prospecto": aplicado} if aplicado else {})}
