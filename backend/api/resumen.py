"""El correo del resumen diario del CRM (crm/src/crm/automatizaciones/diario.ts).

  POST /api/resumen/correo      cabecera `X-Machea-Secreto` (AGENTES_CRM_SECRET, el mismo de los correos del contrato)
      {correo, empresa, equipo, sinContactar, citas, paraHoy, atrasadas, documentos}

Solo lo llama el servidor del CRM. Viajan números y el nombre de la empresa: el texto es fijo y el enlace lo arma este lado,
así que con el secreto no se puede mandar un correo cualquiera. No lleva datos de ningún lead.
"""

import html
import re
from typing import Any, Dict, Optional

from fastapi import APIRouter, Header, HTTPException
from pydantic import BaseModel, Field

from api import agentes_crm
from api import correo as correo_mod
from api.limites import HORA, Rechazo, limites

router = APIRouter()

_CORREO = re.compile(r"^[^@\s]{1,64}@[^@\s]{1,190}\.[^@\s]{2,}$")
_RENGLONES = (
    ("sinContactar", "lead sin contactar", "leads sin contactar"),
    ("citas", "cita hoy", "citas hoy"),
    ("paraHoy", "tarea para hoy", "tareas para hoy"),
    ("atrasadas", "tarea atrasada", "tareas atrasadas"),
    ("documentos", "crédito con documentos pendientes", "créditos con documentos pendientes"),
)


class Entrada(BaseModel):
    correo: str = Field(max_length=260)
    empresa: str = Field(min_length=1, max_length=120)
    equipo: bool = False
    sinContactar: int = Field(default=0, ge=0, le=100_000)
    citas: int = Field(default=0, ge=0, le=100_000)
    paraHoy: int = Field(default=0, ge=0, le=100_000)
    atrasadas: int = Field(default=0, ge=0, le=100_000)
    documentos: int = Field(default=0, ge=0, le=100_000)


def _lineas(d: Entrada) -> list:
    return [f"{n} {uno if n == 1 else varios}" for campo, uno, varios in _RENGLONES if (n := getattr(d, campo))]


def armar(d: Entrada) -> Dict[str, Any]:
    empresa = re.sub(r"\s+", " ", d.empresa).strip()
    titulo = "Resumen del equipo" if d.equipo else "Tu día de hoy"
    lineas = _lineas(d)
    enlace = f"{agentes_crm._crm_url()}/inicio"
    return {
        "to": d.correo,
        "subject": titulo,
        "html": (
            '<div style="font-family:Inter,Arial,sans-serif;color:#1f2e42;max-width:520px;margin:0 auto;padding:24px">'
            f'<p style="font-size:22px;font-weight:800;margin:0 0 4px">{titulo}</p>'
            f'<p style="font-size:13px;color:#5d6876;margin:0 0 16px">{html.escape(empresa)}</p>'
            f'<ul style="font-size:15px;line-height:1.8;margin:0 0 20px;padding-left:20px">{"".join(f"<li>{x}</li>" for x in lineas)}</ul>'
            f'<p><a href="{enlace}" style="display:inline-block;background:#c9322a;color:#fff;font-weight:700;text-decoration:none;'
            'padding:12px 22px;border-radius:999px">Abrir el CRM</a></p>'
            '<p style="font-size:13px;color:#5d6876;margin:20px 0 0">Puedes apagar este correo en Configuración → Automatizaciones.</p></div>'
        ),
        "text": f"{titulo} · {empresa}\n" + "\n".join(f"- {x}" for x in lineas) + f"\nAbrir el CRM: {enlace}",
    }


@router.post("/api/resumen/correo")
def enviar(datos: Entrada, x_machea_secreto: Optional[str] = Header(default=None)) -> Dict[str, Any]:
    esperado = agentes_crm._secreto()
    if not esperado:
        raise HTTPException(503, {"codigo": "no_configurado", "mensaje": "El resumen por correo no está configurado."})
    if not x_machea_secreto or not agentes_crm._iguales(x_machea_secreto, esperado):
        raise HTTPException(401, {"codigo": "no_autorizado", "mensaje": "No autorizado."})
    if not _CORREO.match(datos.correo) or not _lineas(datos):
        raise HTTPException(422, {"codigo": "datos_invalidos", "mensaje": "Datos inválidos."})
    try:
        limites.tope_simple(llave=f"resumen:{datos.correo.lower()}", tope=6, segundos=HORA, mensaje="Demasiados correos seguidos.")
    except Rechazo:
        raise HTTPException(429, {"codigo": "demasiados", "mensaje": "Demasiados correos seguidos."})
    if not correo_mod.enviar(armar(datos)):
        raise HTTPException(502, {"codigo": "correo_no_salio", "mensaje": "El correo no salió."})
    return {"ok": True}
