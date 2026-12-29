"""Los correos del contrato que se firma en el CRM (crm/src/crm/contrato): el código para confirmar la firma y la copia firmada.

  POST /api/contrato/correo     cabecera `X-Machea-Secreto` (AGENTES_CRM_SECRET, el mismo del alta de agentes)
      {tipo: "codigo",  correo, empresa, codigo}
      {tipo: "firmado", correo, empresa, contratoId, huella}

Solo lo llama el servidor del CRM. El contenido es fijo: con el secreto no se puede mandar un correo cualquiera. Responde 200 solo
si el correo salió, porque sin el código la persona no puede firmar. El código nunca se escribe en los registros.
"""

import html
import re
from typing import Any, Dict, Literal, Optional

from fastapi import APIRouter, Header, HTTPException
from pydantic import BaseModel, Field

from api import agentes_crm
from api import correo as correo_mod
from api.limites import HORA, Rechazo, limites

router = APIRouter()

_CORREO = re.compile(r"^[^@\s]{1,64}@[^@\s]{1,190}\.[^@\s]{2,}$")
_UUID = re.compile(r"^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$", re.I)
_HUELLA = re.compile(r"^[0-9a-f]{64}$")


class Entrada(BaseModel):
    tipo: Literal["codigo", "firmado"]
    correo: str = Field(max_length=260)
    empresa: str = Field(min_length=1, max_length=120)
    codigo: str = Field(default="", max_length=6)
    contratoId: str = Field(default="", max_length=36)
    huella: str = Field(default="", max_length=64)


def _caja(titulo: str, cuerpo: str, pie: str) -> str:
    return (
        '<div style="font-family:Inter,Arial,sans-serif;color:#1f2e42;max-width:520px;margin:0 auto;padding:24px">'
        f'<p style="font-size:22px;font-weight:800;margin:0 0 12px">{titulo}</p>{cuerpo}'
        f'<p style="font-size:13px;color:#5d6876;line-height:1.5;margin:20px 0 0">{pie}</p></div>'
    )


def armar(d: Entrada) -> Dict[str, Any]:
    empresa = re.sub(r"\s+", " ", d.empresa).strip()
    seguro = html.escape(empresa)
    if d.tipo == "codigo":
        pie = "Vence en 10 minutos. No se lo des a nadie: Machea nunca te lo va a pedir. Si no estás firmando un contrato, ignora este correo."
        return {
            "to": d.correo,
            "subject": "Tu código para firmar con Machea",
            "html": _caja("Confirma tu firma",
                          f'<p style="font-size:15px;line-height:1.6;margin:0 0 16px">Escribe este código para firmar el contrato de {seguro}:</p>'
                          f'<p style="font-size:34px;font-weight:800;letter-spacing:8px;margin:0">{d.codigo}</p>', pie),
            "text": f"Tu código para firmar el contrato de {empresa}: {d.codigo}\n{pie}",
        }
    enlace = f"{agentes_crm._crm_url()}/contrato/{d.contratoId}"
    pie = f"Huella del documento (SHA-256): {d.huella}"
    return {
        "to": d.correo,
        "subject": "Tu contrato con Machea quedó firmado",
        "html": _caja("Contrato firmado",
                      f'<p style="font-size:15px;line-height:1.6;margin:0 0 20px">{seguro} firmó el contrato de tratamiento de datos y confidencialidad. '
                      'Puedes verlo, imprimirlo o guardarlo en PDF cuando quieras.</p>'
                      f'<p><a href="{enlace}" style="display:inline-block;background:#c9322a;color:#fff;font-weight:700;text-decoration:none;'
                      'padding:12px 22px;border-radius:999px">Ver mi contrato</a></p>', pie),
        "text": f"{empresa} firmó el contrato de tratamiento de datos y confidencialidad.\nVer o guardar: {enlace}\n{pie}",
    }


@router.post("/api/contrato/correo")
def enviar(datos: Entrada, x_machea_secreto: Optional[str] = Header(default=None)) -> Dict[str, Any]:
    esperado = agentes_crm._secreto()
    if not esperado:
        raise HTTPException(503, {"codigo": "no_configurado", "mensaje": "Los correos del contrato no están configurados."})
    if not x_machea_secreto or not agentes_crm._iguales(x_machea_secreto, esperado):
        raise HTTPException(401, {"codigo": "no_autorizado", "mensaje": "No autorizado."})
    bien = _CORREO.match(datos.correo) and (re.fullmatch(r"[0-9]{6}", datos.codigo) if datos.tipo == "codigo"
                                            else _UUID.match(datos.contratoId) and _HUELLA.match(datos.huella))
    if not bien:
        raise HTTPException(422, {"codigo": "datos_invalidos", "mensaje": "Datos inválidos."})
    try:
        limites.tope_simple(llave=f"contrato:{datos.correo.lower()}", tope=12, segundos=HORA, mensaje="Demasiados correos seguidos.")
    except Rechazo:
        raise HTTPException(429, {"codigo": "demasiados", "mensaje": "Demasiados correos seguidos."})
    if not correo_mod.enviar(armar(datos)):
        raise HTTPException(502, {"codigo": "correo_no_salio", "mensaje": "El correo no salió."})
    return {"ok": True}
