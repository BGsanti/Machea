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
from api import grabaciones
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
    telefono_crudo = _primero(variables, *capas, claves=("telefono", "phone_number", "phone", "contact_phone"))
    telefono = captacion.e164_co(str(telefono_crudo)) if telefono_crudo else None
    return {
        "agente": agente,
        "conversation_id": str(conversacion)[:120],
        "recibido_en": datetime.now(TZ_BOGOTA).isoformat(),
        "telefono": telefono,
        "exito": _bool(_primero(*capas, claves=("success",))),
        "puntaje": _num(_primero(*capas, claves=("success_score",))),
        "motivo": str(_primero(*capas, claves=("success_reason",)) or "")[:500] or None,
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
    return {"status": "ok"}
