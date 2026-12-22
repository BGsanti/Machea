"""El enganche del CRM con la creación de agentes: cuando una empresa termina su bienvenida, el CRM le avisa
a este endpoint y aquí se crean sus agentes de voz y de texto en Dapta (api/agentes.py), ya con el nombre real de la
empresa y su sitio (el registro solo guarda el usuario).

  POST /api/agentes/aprovisionar      cabecera `X-Machea-Secreto`, cuerpo {cuentaId, nombre, sitio?}

Solo lo llama el servidor del CRM (nunca el navegador): el secreto es AGENTES_CRM_SECRET (24+ caracteres) y debe ser el
mismo en Render y en el CRM. Sin él el endpoint responde 503. La creación en sí sigue apagada salvo AGENTES_AUTO=true
(api/agentes.py), y es idempotente: repetir la llamada no crea un agente de más.
"""

import hashlib
import hmac
import logging
import os
import re
from typing import Any, Dict, Optional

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


def _secreto() -> str:
    s = (os.environ.get("AGENTES_CRM_SECRET") or "").strip()
    return s if len(s) >= 24 else ""


def _iguales(a: str, b: str) -> bool:
    return hmac.compare_digest(hashlib.sha256(a.encode()).digest(), hashlib.sha256(b.encode()).digest())


def _crear(perfil: agentes.PerfilEmpresa) -> None:
    try:
        agentes.aprovisionar_todo(perfil)
    except Exception as exc:                          # nunca debe quedar una tarea de fondo sin avisar
        logger.error("agentes: falló el alta de %s: %s", perfil.cuenta_id[:8], type(exc).__name__)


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
                                   tipo=str(cuenta.get("tipo") or "inmobiliaria"), sitio=datos.sitio.strip())
    metricas.registrar("agente_empresa", f"Alta de agentes pedida por el CRM: {agentes.limpiar(perfil.nombre, 40)}", "info")
    tareas.add_task(_crear, perfil)
    return {"estado": "en_curso"}
