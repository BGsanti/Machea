"""El enganche del CRM con la creación de agentes: cuando una empresa termina su bienvenida, el CRM le avisa
a este endpoint y aquí se crean sus agentes de voz y de texto en Dapta (api/agentes.py), ya con el nombre real de la
empresa y su sitio (el registro solo guarda el usuario).

  POST /api/agentes/aprovisionar      cabecera `X-Machea-Secreto`, cuerpo {cuentaId, nombre, sitio?, ciudad?}

Solo lo llama el servidor del CRM (nunca el navegador): el secreto es AGENTES_CRM_SECRET (24+ caracteres) y debe ser el
mismo en Render y en el CRM. Sin él el endpoint responde 503. La creación en sí sigue apagada salvo AGENTES_AUTO=true
(api/agentes.py), y es idempotente: repetir la llamada no crea un agente de más.
"""

import hashlib
import hmac
import json
import logging
import os
import re
import time
import urllib.error
import urllib.request
from typing import Any, Dict, Optional, Tuple

from fastapi import APIRouter, BackgroundTasks, Header, HTTPException
from pydantic import BaseModel, Field

from api import agentes
from api.metricas import metricas

logger = logging.getLogger("uvicorn.error")
router = APIRouter()

_UUID = re.compile(r"^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$")
_cuentas: Optional[Any] = None


def configurar_cuentas(almacen: Optional[Any]) -> None:
    """El almacén de cuentas de acceso (api/almacen_acceso.py): de aquí sale el tipo de la empresa."""
    global _cuentas
    _cuentas = almacen


class Entrada(BaseModel):
    cuentaId: str = Field(min_length=36, max_length=36)
    nombre: str = Field(min_length=1, max_length=80)
    sitio: str = Field(default="", max_length=120)
    ciudad: str = Field(default="", max_length=40)


def _secreto() -> str:
    s = (os.environ.get("AGENTES_CRM_SECRET") or "").strip()
    return s if len(s) >= 24 else ""


def _iguales(a: str, b: str) -> bool:
    return hmac.compare_digest(hashlib.sha256(a.encode()).digest(), hashlib.sha256(b.encode()).digest())


_BIEN = ("creado", "ya_existia")


def _crm_url() -> str:
    return (os.environ.get("CRM_URL") or "https://www.machea.co/crm").rstrip("/")


def _veredicto(resultados: Dict[str, Dict[str, Any]]) -> Tuple[str, str]:
    """('listo', '') si la voz y el texto quedaron; ('error', motivo) si alguno falló. Sin datos internos en el motivo."""
    mal = [canal for canal, res in resultados.items() if (res or {}).get("estado") not in _BIEN]
    if not mal:
        return "listo", ""
    return "error", "No se pudo crear el agente de " + " y ".join(mal) + ". Machea lo revisa."


ESPERAS_AVISO = (2, 10, 30)          # segundos entre intentos: el CRM puede estar desplegándose


def _avisar_al_crm(cuenta_id: str, estado: str, nota: str = "", abrir=urllib.request.urlopen, dormir=time.sleep) -> bool:
    """Le dice al CRM cómo terminó el alta (paso «agentes» del estado de alta de la empresa). Reintenta si el CRM no
    responde o falla (5xx, 429); un 4xx no se arregla repitiendo. Corre en una tarea de fondo. Nunca lanza."""
    secreto = _secreto()
    if not secreto:
        return False
    cuerpo = {"empresaId": cuenta_id, "paso": "agentes", "estado": estado}
    if nota:
        cuerpo["nota"] = nota
    pedido = urllib.request.Request(_crm_url() + "/api/alta", data=json.dumps(cuerpo).encode(), method="POST",
                                    headers={"content-type": "application/json", "x-machea-secreto": secreto})
    motivo = ""
    for espera in (*ESPERAS_AVISO, None):
        try:
            with abrir(pedido, timeout=8) as r:
                if 200 <= getattr(r, "status", 200) < 300:
                    return True
                motivo = f"respondió {r.status}"
        except urllib.error.HTTPError as exc:
            motivo = f"respondió {exc.code}"
            if exc.code < 500 and exc.code != 429:
                break
        except Exception as exc:
            motivo = type(exc).__name__
        if espera is not None:
            dormir(espera)
    logger.error("agentes: no se pudo avisar al CRM del alta de %s: %s", cuenta_id[:8], motivo)
    metricas.registrar("agente_empresa", f"El CRM no recibió el aviso del alta de {cuenta_id[:8]} ({motivo})", "error")
    return False


def _crear(perfil: agentes.PerfilEmpresa) -> None:
    try:
        resultados = agentes.aprovisionar_todo(perfil)
    except Exception as exc:                          # nunca debe quedar una tarea de fondo sin avisar
        logger.error("agentes: falló el alta de %s: %s", perfil.cuenta_id[:8], type(exc).__name__)
        resultados = {}
    if not resultados:
        _avisar_al_crm(perfil.cuenta_id, "error", "No se pudieron crear los agentes. Machea lo revisa.")
        return
    estado, nota = _veredicto(resultados)
    _avisar_al_crm(perfil.cuenta_id, estado, nota)


@router.post("/api/agentes/aprovisionar", status_code=202)
def aprovisionar(datos: Entrada, tareas: BackgroundTasks,
                 x_machea_secreto: Optional[str] = Header(default=None)) -> Dict[str, Any]:
    esperado = _secreto()
    if not esperado:
        raise HTTPException(503, {"codigo": "no_configurado", "mensaje": "El alta de agentes desde el CRM no está configurada."})
    if not x_machea_secreto or not _iguales(x_machea_secreto, esperado):
        raise HTTPException(401, {"codigo": "no_autorizado", "mensaje": "No autorizado."})
    if not _UUID.match(datos.cuentaId):
        raise HTTPException(422, {"codigo": "datos_invalidos", "mensaje": "La cuenta no es válida."})
    if not agentes.activo():
        return {"estado": "apagado"}                   # los agentes automáticos están apagados: nada que hacer
    if _cuentas is None:
        raise HTTPException(503, {"codigo": "sin_base", "mensaje": "Todavía no hay conexión con las cuentas."})
    try:
        cuenta = _cuentas.por_id(datos.cuentaId)
    except Exception as exc:
        logger.error("agentes: no se pudo leer la cuenta: %s", type(exc).__name__)
        raise HTTPException(503, {"codigo": "sin_base", "mensaje": "No se pudo leer la cuenta."})
    # Solo una empresa aprobada (dueña, sin empresa_id) puede tener agentes.
    if not cuenta or cuenta.get("estado") != "aprobada" or cuenta.get("empresa_id"):
        raise HTTPException(404, {"codigo": "no_existe", "mensaje": "Esa empresa no existe o todavía no está aprobada."})
    perfil = agentes.PerfilEmpresa(cuenta_id=str(cuenta["id"]), nombre=datos.nombre.strip(),
                                   tipo=str(cuenta.get("tipo") or "inmobiliaria"), sitio=datos.sitio.strip(),
                                   ciudad=datos.ciudad.strip() or "Bogotá")
    metricas.registrar("agente_empresa", f"Alta de agentes pedida por el CRM: {agentes.limpiar(perfil.nombre, 40)}", "info")
    tareas.add_task(_crear, perfil)
    return {"estado": "en_curso"}
