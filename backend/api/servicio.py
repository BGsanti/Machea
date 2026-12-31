"""
api/servicio.py
===============
El backend de Machea como SERVICIO del CRM (crm/src/crm/catalogo/). El CRM es el dueño de los datos de cada
empresa (proyectos, fotos, marca, leads); aquí solo se calcula el match con el modelo real y se pide la llamada
de Manuela. Decisión de Santiago (2026-12-01).

  * POST /api/servicio/recomendar -- {empresa, catalogo, usuario}: el catálogo de la empresa (solo los
    proyectos que el CRM marcó como "entra al match") y las respuestas del quiz. Devuelve el mismo contrato que
    /api/recomendar, con `id_proyecto` = id del proyecto en el CRM.
  * POST /api/servicio/llamar -- la llamada de Manuela para un lead del CRM, con los mismos topes, horario
    (Ley 2300) y modo mock que /api/llamar: se reutiliza `api_llamar` tal cual.

SERVIDOR A SERVIDOR. El navegador nunca llama aquí: lo hace el CRM con `MACHEA_SERVICIO_SECRETO` en la cabecera
`x-machea-servicio`. Sin ese secreto (o con uno de menos de 32 caracteres) el servicio queda apagado (503).
Como quien llama es el servidor del CRM, la IP de la persona viaja en el cuerpo (`ip_visitante`): solo se le
cree porque el pedido trae el secreto.

CACHÉ. Preparar un catálogo (`prep.preparar`) cuesta; el resultado se guarda por el hash del catálogo en
`MACHEA_SERVICIO_CACHE` (por defecto, una carpeta en el temporal del sistema). El mismo catálogo no se vuelve a
preparar; uno distinto (se subió de nuevo el archivo) produce otro archivo.
"""

from __future__ import annotations

import hashlib
import hmac
import ipaddress
import json
import os
import tempfile
from types import SimpleNamespace
from typing import Any, Dict, List, Literal, Optional, Tuple

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request
from pydantic import BaseModel, Field, ValidationError, field_validator

from api import agentes, captacion
from Model import prep
from Model.catalogos import indice_localidad
from Model.pipeline import recomendar, respuesta_json

CABECERA_SECRETO = "x-machea-servicio"
LARGO_MINIMO_SECRETO = 32
MAX_PROYECTOS = 1000
MAX_ARCHIVOS_EN_CACHE = 40

# El modelo conoce VIS y No VIS (`codigo_tipo_vivienda`); la VIP es una VIS más barata.
SEGMENTO_A_TIPO = {"vis": "VIS", "vip": "VIS", "no_vis": "No VIS"}


def _autorizar(request: Request) -> None:
    secreto = os.environ.get("MACHEA_SERVICIO_SECRETO", "")
    if len(secreto) < LARGO_MINIMO_SECRETO:
        raise HTTPException(status_code=503, detail="El servicio para el CRM no está configurado.")
    recibido = request.headers.get(CABECERA_SECRETO, "")
    if not hmac.compare_digest(recibido.encode(), secreto.encode()):
        raise HTTPException(status_code=401, detail="No autorizado.")


# Como dependencia del router: el secreto se revisa ANTES de validar el cuerpo, así que sin él no se aprende ni
# la forma del contrato.
router = APIRouter(prefix="/api/servicio", tags=["servicio"], dependencies=[Depends(_autorizar)])


# ---------------------------------------------------------------------------
# Recomendar
# ---------------------------------------------------------------------------
class ProyectoCatalogo(BaseModel):
    id: str = Field(min_length=1, max_length=64)
    nombre: str = Field(min_length=1, max_length=200)
    localidad: str = Field(min_length=1, max_length=80)
    segmento: Literal["vis", "vip", "no_vis"]
    precio_desde: float = Field(gt=0)
    habitaciones: List[int] = Field(default_factory=list, max_length=10)
    area_desde: Optional[float] = Field(default=None, ge=0)
    amenidades: List[str] = Field(default_factory=list, max_length=40)
    direccion: Optional[str] = Field(default=None, max_length=200)

    @field_validator("habitaciones")
    @classmethod
    def _habitaciones_razonables(cls, valor: List[int]) -> List[int]:
        if any(h < 0 or h > 10 for h in valor):
            raise ValueError("habitaciones fuera de rango")
        return valor


class PedidoRecomendar(BaseModel):
    empresa: str = Field(default="", max_length=200)
    catalogo: List[ProyectoCatalogo] = Field(min_length=1, max_length=MAX_PROYECTOS)
    # Se valida con `FormularioUsuario` de api/app.py (el mismo de /api/recomendar) dentro del handler.
    usuario: Dict[str, Any]


def semilla_del_catalogo(
    catalogo: List[ProyectoCatalogo], empresa: str
) -> Tuple[List[Dict[str, Any]], List[Dict[str, str]], Dict[int, str]]:
    """(seed para `prep.preparar`, descartados con su motivo, id del modelo -> id del CRM).

    El modelo trabaja con ids enteros propios (1..N): el id del CRM es un uuid. Lo que no tiene una localidad de
    Bogotá reconocida se descarta: el filtro duro del modelo lo desecharía sin explicación.
    """
    listos: List[Dict[str, Any]] = []
    fuera: List[Dict[str, str]] = []
    ids: Dict[int, str] = {}
    for p in catalogo:
        if indice_localidad(p.localidad) is None:
            fuera.append({"id": p.id, "proyecto": p.nombre, "motivo": f"localidad no reconocida ({p.localidad})"})
            continue
        id_modelo = len(listos) + 1
        ids[id_modelo] = p.id
        listos.append({
            "id_proyecto": id_modelo,
            "nombre_proyecto": p.nombre,
            "direccion": p.direccion,
            "localidad": p.localidad,
            "tipo_vivienda": SEGMENTO_A_TIPO[p.segmento],
            "aplica_subsidio_caja": p.segmento in ("vis", "vip"),
            "habitaciones_ofrecidas": sorted(set(p.habitaciones)),
            "area_construida_m2": p.area_desde or 0,
            "precio_desde_cop": p.precio_desde,
            "amenidades_entorno": list(p.amenidades),
            "constructoras": [empresa] if empresa else [],
        })
    return listos, fuera, ids


def _carpeta_cache() -> str:
    carpeta = os.environ.get("MACHEA_SERVICIO_CACHE") or os.path.join(tempfile.gettempdir(), "machea_servicio")
    os.makedirs(carpeta, exist_ok=True)
    return carpeta


def _podar_cache(carpeta: str) -> None:
    """Deja solo los catálogos usados más recientemente: cada subida nueva de un archivo produce uno."""
    archivos = sorted(
        (os.path.join(carpeta, n) for n in os.listdir(carpeta) if n.startswith("modelo_") and n.endswith(".json")),
        key=os.path.getmtime, reverse=True,
    )
    for viejo in archivos[MAX_ARCHIVOS_EN_CACHE:]:
        try:
            os.remove(viejo)
        except OSError:
            pass  # otro proceso lo borró o lo está leyendo: se intenta en la próxima poda


def modelo_del_catalogo(semilla: List[Dict[str, Any]]) -> str:
    """Ruta del `proyectos_model.json` de este catálogo; lo prepara solo si no está en caché."""
    canonico = json.dumps(semilla, ensure_ascii=False, sort_keys=True).encode("utf-8")
    huella = hashlib.sha256(canonico).hexdigest()[:32]
    carpeta = _carpeta_cache()
    ruta = os.path.join(carpeta, f"modelo_{huella}.json")
    if os.path.exists(ruta):
        return ruta
    # Se escribe en temporales y se mueve al final: dos pedidos a la vez nunca leen un archivo a medias.
    with tempfile.TemporaryDirectory(dir=carpeta) as trabajo:
        ruta_seed = os.path.join(trabajo, "seed.json")
        with open(ruta_seed, "w", encoding="utf-8") as salida:
            json.dump({"proyectos": semilla}, salida, ensure_ascii=False)
        ruta_tmp = os.path.join(trabajo, "modelo.json")
        prep.preparar(ruta_seed=ruta_seed, ruta_salida=ruta_tmp, verbose=False)
        os.replace(ruta_tmp, ruta)
    _podar_cache(carpeta)
    return ruta


@router.post("/recomendar")
def servicio_recomendar(pedido: PedidoRecomendar):
    from api.app import FormularioUsuario  # aquí y no arriba: app.py importa este módulo

    try:
        usuario = FormularioUsuario.model_validate(pedido.usuario).model_dump(exclude_none=True)
    except ValidationError as exc:
        raise HTTPException(status_code=422, detail="Las respuestas del formulario no son válidas.") from exc

    semilla, descartados, ids = semilla_del_catalogo(pedido.catalogo, pedido.empresa)
    if not semilla:
        raise HTTPException(status_code=422, detail="Ningún proyecto del catálogo se puede situar en Bogotá.")

    ruta_modelo = modelo_del_catalogo(semilla)
    try:
        # Sin historial: el simulado es del catálogo de Machea y sus ids chocarían con los 1..N de esta empresa.
        resultado = recomendar(usuario, ruta_modelo=ruta_modelo, ruta_historial=None, ruta_salida=None,
                               verbose=False)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    respuesta = respuesta_json(resultado, ruta_salida=None)
    for apto in respuesta.get("apartamentos", []):
        apto["id_proyecto"] = ids.get(apto.get("id_proyecto"))
        apto["imagenes"] = []  # las fotos viven en el CRM: las pone él
    respuesta["descartados"] = descartados
    return respuesta


# ---------------------------------------------------------------------------
# Llamar
# ---------------------------------------------------------------------------
class ProyectoLlamada(BaseModel):
    nombre: str = Field(min_length=1, max_length=200)
    localidad: Optional[str] = Field(default=None, max_length=80)
    segmento: Optional[Literal["vis", "vip", "no_vis"]] = None
    precio_desde: Optional[float] = Field(default=None, ge=0)
    cuota_mensual_estimada: Optional[float] = Field(default=None, ge=0)


class PedidoLlamada(BaseModel):
    # La empresa dueña del lead (id de su cuenta): si ya tiene su agente de voz, la llamada sale con él.
    empresa_id: Optional[str] = Field(default=None, max_length=36)
    nombre: str = Field(min_length=1, max_length=120)
    telefono: str = Field(min_length=7, max_length=20)
    ip_visitante: str = Field(min_length=3, max_length=45)
    proyecto: ProyectoLlamada
    # Lo que el quiz sí preguntó; un formulario corto de proyecto no lo trae y Manuela lo oye como "No informado".
    afiliado: Optional[bool] = None
    rango_ingreso: Optional[str] = Field(default=None, max_length=60)
    edad: Optional[int] = Field(default=None, ge=18, le=125)
    personas_a_cargo: Optional[int] = Field(default=None, ge=0, le=20)
    entorno_deseado: Optional[str] = Field(default=None, max_length=300)
    autoriza_compartir: Optional[bool] = None
    version_autorizacion: Optional[str] = Field(default=None, max_length=40)
    autoriza_llamada_inmediata: Optional[bool] = None
    version_autorizacion_llamada: Optional[str] = Field(default=None, max_length=40)
    texto_autorizacion_llamada: Optional[str] = Field(default=None, max_length=700)
    autorizacion_llamada_en: Optional[str] = Field(default=None, max_length=40)

    @field_validator("ip_visitante")
    @classmethod
    def _ip_valida(cls, valor: str) -> str:
        ipaddress.ip_address(valor.strip())
        return valor.strip()


@router.post("/llamar")
def servicio_llamar(pedido: PedidoLlamada, tareas: BackgroundTasks):
    from api import app as principal  # aquí y no arriba: app.py importa este módulo

    p = pedido.proyecto
    solicitud = principal.SolicitudLlamada(
        nombre=pedido.nombre,
        telefono=pedido.telefono,
        afiliado=bool(pedido.afiliado),
        rango_ingreso=pedido.rango_ingreso or "No informado",
        edad=pedido.edad,
        personas_a_cargo=pedido.personas_a_cargo,
        entorno_deseado=pedido.entorno_deseado or "",
        autoriza_compartir=pedido.autoriza_compartir,
        version_autorizacion=pedido.version_autorizacion,
        autoriza_llamada_inmediata=pedido.autoriza_llamada_inmediata,
        version_autorizacion_llamada=pedido.version_autorizacion_llamada,
        texto_autorizacion_llamada=pedido.texto_autorizacion_llamada,
        autorizacion_llamada_en=pedido.autorizacion_llamada_en,
        # Sin marca: si la empresa no tiene agente propio, Manuela se presenta como Machea, como en el formulario de siempre.
        apartamento=principal.ApartamentoLlamada(
            nombre_proyecto=p.nombre,
            # El id del CRM no es del catálogo de Machea: con él `api/llamadas.py` buscaría un dueño equivocado.
            id_proyecto=None,
            localidad=p.localidad or "Bogotá",
            tipo_vivienda=SEGMENTO_A_TIPO.get(p.segmento or "", "Sin dato"),
            precio_desde_cop=p.precio_desde or 0,
            cuota_mensual_estimada_cop=p.cuota_mensual_estimada,
            aplica_subsidio_caja=p.segmento in ("vis", "vip"),
        ),
    )
    # `api_llamar` solo usa la petición para saber la IP de la persona (topes por IP de api/limites.py).
    peticion_del_visitante = SimpleNamespace(headers={"cf-connecting-ip": pedido.ip_visitante}, client=None)
    return principal.api_llamar(solicitud, peticion_del_visitante, tareas, agente_id=agentes.agente_de_voz(pedido.empresa_id))

# ---------------------------------------------------------------------------
# Reactivar: leads fríos del CRM de Machea a la cola de Camila (api/captacion.py)
# ---------------------------------------------------------------------------
class LeadReactivar(BaseModel):
    ref: str = Field(min_length=1, max_length=64)          # id del lead en el CRM: vuelve igual en la respuesta
    telefono: str = Field(min_length=1, max_length=40)
    empresa: str = Field(min_length=1, max_length=200)
    nombre: Optional[str] = Field(default=None, max_length=120)
    tipo_empresa: Optional[str] = Field(default=None, max_length=20)
    ciudad: Optional[str] = Field(default=None, max_length=120)
    correo: Optional[str] = Field(default=None, max_length=254)
    pidio_demo: bool = False


class PedidoReactivar(BaseModel):
    leads: List[LeadReactivar] = Field(min_length=1, max_length=80)
    # Quién declaró en el CRM que estas personas autorizaron el contacto, y cuándo.
    autorizado_por: str = Field(min_length=1, max_length=120)
    autorizado_en: str = Field(min_length=1, max_length=40)
    # WhatsApp a quien la llamada no alcance, desde ese intento (1 a 3). Sin valor, no se escribe.
    whatsapp_tras_intento: Optional[int] = Field(default=None, ge=1, le=captacion.MAX_INTENTOS)


@router.post("/reactivar")
def servicio_reactivar(pedido: PedidoReactivar):
    """Encola; no llama. Con CAPTACION_REACTIVAR apagado no guarda nada y lo dice (`activo: false`)."""
    if not captacion.reactivacion_activa():
        return {"activo": False, "resultados": []}
    autorizacion = {"autorizado_por": pedido.autorizado_por, "autorizado_en": pedido.autorizado_en,
                    "whatsapp_tras_intento": pedido.whatsapp_tras_intento}
    return {"activo": True, "resultados": [
        {"ref": x.ref, "estado": captacion.reactivar_en_cola(x.model_dump(), autorizacion)} for x in pedido.leads]}
