"""
api/agentes.py
==============
Creación AUTOMÁTICA del agente de voz de cada empresa cliente en Dapta, cuando se aprueba su cuenta.

    cuenta aprobada ──► al_aprobar() ──► perfil de la empresa ──► plantilla llenada ──► Dapta (create_voice_agent)
                                                                                        └► registro y métrica

POR QUÉ AL APROBAR Y NO AL REGISTRARSE: registrarse es público. Cada agente es un recurso facturable en Dapta y no hay
idempotencia de su lado, así que crearlo antes de que alguien revise la cuenta deja que cualquiera cree agentes. La
aprobación (api/cuentas.py → `al_decidir`) es el primer momento en que Machea sabe que la empresa es real.

APAGADO POR DEFECTO: sin AGENTES_AUTO=true no crea nada. Además necesita DAPTA_API_KEY y AGENTES_WEBHOOK_URL (el
webhook post-llamada de Render): sin él, Dapta extraería las variables de cada llamada y las entregaría a ningún lado.

IDEMPOTENTE: el nombre del agente lleva el id de la cuenta. Antes de crear, busca ese nombre en Dapta; si ya existe no
crea otro. Aprobar dos veces la misma cuenta, o reiniciar Render, no duplica agentes.

NUNCA TUMBA LA APROBACIÓN: cualquier fallo se anota en la actividad del panel y se devuelve en el resultado.

Fase 1 (esto): agente de VOZ. Fase 2: agente de texto/WhatsApp (dos pasos preview→commit, y la línea de WhatsApp y las
plantillas de Meta siguen siendo manuales), tabla `agentes_cliente` en Supabase y reintentos desde /admin.

El cliente de Dapta habla con su servidor MCP (https://mcp.dapta.ai/mcp, cabecera x-api-key), que es la forma documentada
de usar la API desde un script. NO se ha probado contra el Dapta real: las pruebas usan un cliente falso y un transporte
simulado. Probarlo en vivo con AGENTES_AUTO=true en una cuenta de prueba es el paso previo a encenderlo.
"""

from __future__ import annotations

import json
import logging
import os
import re
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Dict, List, Optional, Protocol

import httpx

from api.metricas import metricas

logger = logging.getLogger("uvicorn.error")

RUTA_PLANTILLA = Path(__file__).resolve().parent.parent / "dapta" / "plantilla-manuela-empresa.md"
VERSION_PLANTILLA = "manuela-empresa-1"
URL_MCP = "https://mcp.dapta.ai/mcp"
VOZ_MANUELA = "custom_voice_0586aed08dfec4bef4c9f8b25d"        # «Andrea vendedora paisa», la voz de Manuela hoy
HORARIO_ASESORES = "de lunes a viernes de 8:00 a. m. a 6:00 p. m. y los sábados de 9:00 a. m. a 1:00 p. m."
TIPOS = ("constructora", "inmobiliaria")


# ---------------------------------------------------------------------------------------------- perfil y plantilla


@dataclass
class PerfilEmpresa:
    """Lo que hace falta saber de una empresa para armar su agente."""

    cuenta_id: str
    nombre: str
    tipo: str = "inmobiliaria"
    ciudad: str = "Bogotá"
    descripcion: str = ""
    sitio: str = ""
    horario_asesores: str = HORARIO_ASESORES
    voz: str = ""


_NO_SEGURO = re.compile(r"[\[\]{}<>`\\|]|[\x00-\x1f\x7f]")


def limpiar(texto: Any, largo: int = 120) -> str:
    """Un dato de la empresa va dentro del prompt: sin corchetes ni llaves (no pueden abrir un token ni una variable)
    y sin saltos de línea (no pueden abrir una instrucción nueva)."""
    return re.sub(r"\s+", " ", _NO_SEGURO.sub(" ", str(texto or ""))).strip()[:largo]


def renderizar(plantilla: str, perfil: PerfilEmpresa) -> str:
    """Llena los tokens [[...]] de la plantilla. Las {{variables}} de la llamada se dejan como están (las llena el flow)."""
    texto = re.sub(r"<!--.*?-->\s*", "", plantilla, flags=re.S)
    valores = {
        "EMPRESA": limpiar(perfil.nombre, 80),
        "TIPO": perfil.tipo if perfil.tipo in TIPOS else "inmobiliaria",
        "CIUDAD": limpiar(perfil.ciudad, 40) or "Bogotá",
        "HORARIO_ASESORES": limpiar(perfil.horario_asesores, 160) or HORARIO_ASESORES,
    }
    if not valores["EMPRESA"]:
        raise ValueError("La empresa no tiene nombre.")
    for token, valor in valores.items():
        texto = texto.replace(f"[[{token}]]", valor)
    pendientes = sorted(set(re.findall(r"\[\[\w+\]\]", texto)))
    if pendientes:
        raise ValueError(f"La plantilla trae tokens sin llenar: {', '.join(pendientes)}")
    return texto.strip()


def cargar_plantilla() -> str:
    return RUTA_PLANTILLA.read_text(encoding="utf-8")


# Variables que Dapta extrae al terminar cada llamada (las mismas de docs/agente-manuela-v2.md, con descripción:
# una variable sin descripción la rechaza Dapta porque el extractor nunca la llenaría).
VARIABLES_POST_LLAMADA: List[Dict[str, Any]] = [
    {"name": "cita_agendada", "type": "boolean",
     "description": "true SOLO si la persona aceptó un día y una hora concretos y los confirmó al final. false en cualquier otro caso."},
    {"name": "fecha_de_seguimiento", "type": "string",
     "description": "Día y hora de la cita en lenguaje natural, hora de Colombia. Si solo hay franja, la franja. Vacío si no hubo cita."},
    {"name": "fecha_hora_cita", "type": "string",
     "description": "La misma cita en formato AAAA-MM-DD HH:MM (24 horas, hora de Colombia). Vacío si no hay hora exacta."},
    {"name": "canal_cita", "type": "enum", "choices": ["llamada_asesor", "whatsapp", "ninguno"],
     "description": "Cómo se hará el contacto acordado."},
    {"name": "motivo_no_agenda", "type": "enum",
     "choices": ["no_interesado", "ya_compro", "sin_tiempo", "pidio_info_por_whatsapp", "pidio_no_ser_contactado",
                 "numero_equivocado", "buzon", "no_se_entendio", "otro"],
     "description": "Por qué no quedó una cita. Vacío si cita_agendada es true."},
    {"name": "estado_del_lead", "type": "enum", "choices": ["qualified", "callback", "not_qualified"],
     "description": "qualified si hay cita confirmada; callback si quedó solo una franja o pidió que lo llamen luego; "
                    "not_qualified si no le interesa, ya compró, número equivocado o pidió no ser llamado."},
    {"name": "temperatura_lead", "type": "enum", "choices": ["caliente", "tibio", "frio"],
     "description": "caliente = quiere avanzar y dio una hora; tibio = interesado pero sin hora fija; frio = no le interesa o evasivo."},
    {"name": "recomendacion_asesor", "type": "string",
     "description": "Una o dos frases para el asesor: qué le interesa, presupuesto, mejor hora y la objeción si la hubo."},
]


def nombre_agente(perfil: PerfilEmpresa) -> str:
    """Único por cuenta: es la llave de la idempotencia."""
    return f"Manuela — {limpiar(perfil.nombre, 50)} ({limpiar(perfil.cuenta_id, 8)})"


def url_webhook(cuenta_id: str) -> Optional[str]:
    """El webhook post-llamada de Render, con el secreto de Manuela y la cuenta a la que pertenece el agente."""
    base = (os.environ.get("AGENTES_WEBHOOK_URL") or "").strip()
    if not base.startswith("https://"):
        return None
    secreto = os.environ.get("MANUELA_WEBHOOK_SECRET", "")
    union = "&" if "?" in base else "?"
    return f"{base}{union}k={secreto}&cuenta={limpiar(cuenta_id, 64)}" if secreto else base


def datos_agente_voz(perfil: PerfilEmpresa, plantilla: str, webhook: str) -> Dict[str, Any]:
    """Los argumentos de create_voice_agent de Dapta."""
    return {
        "agent_name": nombre_agente(perfil),
        "agent_purpose": "103",                       # calificación de leads: igual que «Manuela — Machea»
        "identity_name": "Lia",
        "company_name": limpiar(perfil.nombre, 80),
        "company_description": limpiar(perfil.descripcion, 300)
        or f"{limpiar(perfil.nombre, 80)} es una {perfil.tipo if perfil.tipo in TIPOS else 'inmobiliaria'} de "
           f"{limpiar(perfil.ciudad, 40) or 'Bogotá'} que vende y arrienda inmuebles.",
        "company_website": limpiar(perfil.sitio, 120),
        "instructions": renderizar(plantilla, perfil),
        "voice_language": "es-419",
        "voice": perfil.voz or VOZ_MANUELA,
        "post_call_analysis_data": VARIABLES_POST_LLAMADA,
        "dapta_webhook": webhook,
        "enable_voicemail_detection": False,          # docs/agente-manuela-v2.md §3a: el filtro de iPhone no es un buzón
    }


# ----------------------------------------------------------------------------------------------------- Dapta


class ErrorDapta(Exception):
    """Dapta no hizo lo pedido. `reintentable` dice si repetir puede crear un agente de más (no lo es)."""

    def __init__(self, mensaje: str, reintentable: bool = False):
        super().__init__(mensaje)
        self.reintentable = reintentable


class ClienteDapta(Protocol):
    def buscar_agente(self, nombre: str) -> Optional[str]: ...

    def crear_agente_voz(self, datos: Dict[str, Any]) -> Dict[str, Any]: ...


class ClienteDaptaMCP:
    """Habla con el servidor MCP de Dapta por HTTP (JSON-RPC). Sesión corta por llamada: initialize → tools/call."""

    def __init__(self, api_key: str, url: str = URL_MCP, timeout: float = 90.0,
                 transporte: Optional[httpx.BaseTransport] = None):
        if not api_key:
            raise ErrorDapta("Falta DAPTA_API_KEY.")
        self._url, self._key, self._timeout, self._transporte = url, api_key, timeout, transporte

    def _cabeceras(self, sesion: Optional[str]) -> Dict[str, str]:
        h = {"x-api-key": self._key, "Content-Type": "application/json", "Accept": "application/json, text/event-stream"}
        if sesion:
            h["Mcp-Session-Id"] = sesion
        return h

    @staticmethod
    def _cuerpo(r: httpx.Response) -> Dict[str, Any]:
        """La respuesta viene como JSON o como un flujo SSE (`data: {...}`)."""
        texto = r.text.strip()
        if r.headers.get("content-type", "").startswith("text/event-stream") or texto.startswith(("event:", "data:")):
            datos = [ln[5:].strip() for ln in texto.splitlines() if ln.startswith("data:")]
            texto = datos[-1] if datos else ""
        try:
            return json.loads(texto) if texto else {}
        except ValueError:
            raise ErrorDapta("Dapta respondió algo que no es JSON.")

    def llamar(self, herramienta: str, argumentos: Dict[str, Any]) -> Dict[str, Any]:
        try:
            with httpx.Client(timeout=self._timeout, transport=self._transporte) as c:
                r = c.post(self._url, headers=self._cabeceras(None), json={
                    "jsonrpc": "2.0", "id": 1, "method": "initialize",
                    "params": {"protocolVersion": "2025-03-26", "capabilities": {},
                               "clientInfo": {"name": "machea-backend", "version": "1"}}})
                if r.status_code in (401, 403):
                    raise ErrorDapta("Dapta rechazó la clave (DAPTA_API_KEY).")
                r.raise_for_status()
                sesion = r.headers.get("mcp-session-id")
                c.post(self._url, headers=self._cabeceras(sesion), json={"jsonrpc": "2.0", "method": "notifications/initialized"})
                r = c.post(self._url, headers=self._cabeceras(sesion), json={
                    "jsonrpc": "2.0", "id": 2, "method": "tools/call", "params": {"name": herramienta, "arguments": argumentos}})
                r.raise_for_status()
        except httpx.TimeoutException:
            raise ErrorDapta("Dapta tardó demasiado: el agente pudo haberse creado, revisar la lista.", reintentable=True)
        except httpx.HTTPError as exc:
            raise ErrorDapta(f"No se pudo hablar con Dapta ({type(exc).__name__}).")
        cuerpo = self._cuerpo(r)
        if cuerpo.get("error"):
            raise ErrorDapta(f"Dapta devolvió un error: {str(cuerpo['error'])[:200]}")
        res = cuerpo.get("result") or {}
        salida = res.get("structuredContent")
        if salida is None:
            for parte in res.get("content") or []:
                if parte.get("type") == "text":
                    try:
                        salida = json.loads(parte.get("text") or "")
                    except ValueError:
                        salida = {"texto": parte.get("text")}
                    break
        if res.get("isError"):
            raise ErrorDapta(f"La herramienta {herramienta} falló: {str(salida)[:200]}")
        return salida if isinstance(salida, dict) else {}

    def buscar_agente(self, nombre: str) -> Optional[str]:
        for a in self.llamar("list_agents", {}).get("agents") or []:
            if a.get("name") == nombre:
                return str(a.get("id"))
        return None

    def crear_agente_voz(self, datos: Dict[str, Any]) -> Dict[str, Any]:
        return self.llamar("create_voice_agent", datos)


# ------------------------------------------------------------------------------------------------- aprovisionar


def activo() -> bool:
    return (os.environ.get("AGENTES_AUTO") or "").strip().lower() == "true"


def aprovisionar(perfil: PerfilEmpresa, cliente: Optional[ClienteDapta] = None,
                 plantilla: Optional[str] = None) -> Dict[str, Any]:
    """Crea (una vez) el agente de voz de la empresa. Devuelve {estado, agente_id?, detalle?}; nunca lanza.

    Estados: `apagado`, `incompleto` (faltan clave o webhook, o el perfil), `ya_existia`, `creado`, `error`.
    """
    if not activo():
        return {"estado": "apagado", "detalle": "AGENTES_AUTO no está en true."}
    try:
        webhook = url_webhook(perfil.cuenta_id)
        if not webhook:
            return _anotar(perfil, {"estado": "incompleto", "detalle": "Falta AGENTES_WEBHOOK_URL (https): sin el webhook "
                                                                       "el análisis de las llamadas no llegaría a ningún lado."})
        if cliente is None:
            cliente = ClienteDaptaMCP(os.environ.get("DAPTA_API_KEY", ""))
        existente = cliente.buscar_agente(nombre_agente(perfil))
        if existente:
            return _anotar(perfil, {"estado": "ya_existia", "agente_id": existente})
        datos = datos_agente_voz(perfil, plantilla if plantilla is not None else cargar_plantilla(), webhook)
        res = cliente.crear_agente_voz(datos)
    except (ValueError, ErrorDapta) as exc:
        return _anotar(perfil, {"estado": "error", "detalle": str(exc)[:300]})
    except Exception as exc:                                    # nunca tumbar la aprobación
        logger.error("agentes: fallo inesperado: %s", type(exc).__name__)
        return _anotar(perfil, {"estado": "error", "detalle": f"Fallo inesperado ({type(exc).__name__})."})
    agente_id = res.get("agent_id")
    if not res.get("success") or not agente_id:
        return _anotar(perfil, {"estado": "error", "detalle": f"Dapta no confirmó el agente: {str(res)[:200]}"})
    salida: Dict[str, Any] = {"estado": "creado", "agente_id": str(agente_id), "plantilla": VERSION_PLANTILLA}
    if res.get("verified") is not True:
        salida["detalle"] = "Creado, pero Dapta no pudo verificar que coincida con lo pedido: revisarlo en el panel."
    return _anotar(perfil, salida)


def _anotar(perfil: PerfilEmpresa, res: Dict[str, Any]) -> Dict[str, Any]:
    nivel = {"creado": "ok", "ya_existia": "ok"}.get(res["estado"], "error")
    metricas.registrar("agente_empresa", f"Agente de {limpiar(perfil.nombre, 40)}: {res['estado']}"
                       + (f" · {res['detalle']}" if res.get("detalle") else ""), nivel)
    return res


def perfil_desde_cuenta(cuenta: Dict[str, Any]) -> PerfilEmpresa:
    """Con lo que hoy trae la cuenta del login. OJO: el registro no pide el nombre de la empresa ni sus proyectos, así
    que el nombre es el usuario hasta que el alta (fase 2) los pida. Ver docs/agentizacion-automatica.md."""
    return PerfilEmpresa(cuenta_id=str(cuenta.get("id", "")),
                         nombre=str(cuenta.get("empresa") or cuenta.get("usuario") or ""),
                         tipo=str(cuenta.get("tipo") or "inmobiliaria"))


def al_aprobar(cuenta: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    """Gancho de api/cuentas.py (`al_decidir`): solo actúa si la cuenta quedó aprobada."""
    if cuenta.get("estado") != "aprobada":
        return None
    return aprovisionar(perfil_desde_cuenta(cuenta))
