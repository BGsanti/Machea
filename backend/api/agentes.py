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

Crea dos agentes por empresa: VOZ (Manuela, plantilla-manuela-empresa.md) y TEXTO para chat y WhatsApp
(plantilla-manuela-texto-empresa.md, dos pasos preview→commit). Cada resultado se guarda en `acceso.agentes_cliente`
(supabase/migrations/20261217120000_agentes_cliente.sql). La línea de WhatsApp, las plantillas de Meta y el número de
teléfono se siguen conectando a mano en Dapta. Pendiente: reintentos desde /admin.

El cliente de Dapta habla con su servidor MCP (https://mcp.dapta.ai/mcp, cabecera x-api-key), que es la forma documentada
de usar la API desde un script. NO se ha probado contra el Dapta real: las pruebas usan un cliente falso y un transporte
simulado. Probarlo en vivo con AGENTES_AUTO=true en una cuenta de prueba es el paso previo a encenderlo.
"""

from __future__ import annotations

import json
import logging
import os
import re
import threading
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Dict, List, Optional, Protocol

import httpx

from api.metricas import metricas

logger = logging.getLogger("uvicorn.error")

RUTA_PLANTILLA = Path(__file__).resolve().parent.parent / "dapta" / "plantilla-manuela-empresa.md"
RUTA_PLANTILLA_TEXTO = Path(__file__).resolve().parent.parent / "dapta" / "plantilla-manuela-texto-empresa.md"
VERSION_PLANTILLA = "manuela-empresa-3"
VERSION_PLANTILLA_TEXTO = "manuela-texto-empresa-2"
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

    def __init__(self, mensaje: str, reintentable: bool = False, salida: Optional[Dict[str, Any]] = None):
        super().__init__(mensaje)
        self.reintentable = reintentable
        self.salida = salida or {}                              # lo que respondió la herramienta, si respondió algo


class ClienteDapta(Protocol):
    def buscar_agente(self, nombre: str) -> Optional[str]: ...

    def crear_agente_voz(self, datos: Dict[str, Any]) -> Dict[str, Any]: ...

    def buscar_agente_texto(self, nombre: str) -> Optional[str]: ...

    def crear_agente_texto(self, datos: Dict[str, Any]) -> Dict[str, Any]: ...


MAX_LISTA = 1000


def marca_de_cuenta(nombre: str) -> str:
    """«(a1b2c3d4)», el final del nombre de cada agente: identifica la cuenta aunque la empresa cambie de nombre."""
    m = re.search(r"\([^()]+\)$", nombre)
    return m.group(0) if m else nombre


def _elegir(nombre: str, filas: Any, cortada: bool) -> Optional[str]:
    """El agente de la cuenta en una lista de Dapta. Con la lista cortada no se sabe si existe: mejor no crear."""
    marca, prefijo = marca_de_cuenta(nombre), nombre.split(" — ")[0]
    for a in filas or []:
        n = str(a.get("name") or "")
        if n == nombre or (marca != nombre and n.startswith(prefijo + " — ") and n.endswith(marca)):
            return str(a.get("id"))
    if cortada:
        raise ErrorDapta("La lista de agentes de Dapta llegó cortada: no se crea para no duplicar.")
    return None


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
            raise ErrorDapta(f"La herramienta {herramienta} falló: {str(salida)[:200]}",
                             salida=salida if isinstance(salida, dict) else None)
        return salida if isinstance(salida, dict) else {}

    def buscar_agente(self, nombre: str) -> Optional[str]:
        """Busca por la marca de la cuenta, no por el nombre completo: si la empresa cambia de nombre sigue siendo su agente."""
        marca = marca_de_cuenta(nombre)
        res = self.llamar("list_agents", {"search_term": marca, "include_ownership": False, "limit": MAX_LISTA})
        return _elegir(nombre, res.get("agents"), bool(res.get("is_truncated")))

    def crear_agente_voz(self, datos: Dict[str, Any]) -> Dict[str, Any]:
        """Dapta enciende el detector de buzón aunque se pida apagado (visto el 2026-12-24) y entonces responde
        `success: false` con el agente YA creado. Se apaga con una actualización; crear otra vez lo duplicaría."""
        try:
            res = self.llamar("create_voice_agent", datos)
        except ErrorDapta as exc:
            if not exc.salida.get("agent_id"):
                raise
            res = exc.salida
        if not res.get("agent_id") or set(res.get("requested_vs_persisted_diff") or {}) != {"enable_voicemail_detection"}:
            return res
        try:
            previa = self.llamar("preview_update_voice_agent", {
                "agent_id": res["agent_id"], "enable_voicemail_detection": datos["enable_voicemail_detection"]})
            hecho = self.llamar("commit_update_voice_agent", {"preview_token": previa.get("preview_token") or ""})
            corregido = bool(hecho.get("success")) and hecho.get("verified") is True
        except ErrorDapta as exc:
            logger.warning("agentes: no se pudo apagar el detector de buzón: %s", exc)
            corregido = False
        # Es el único ajuste distinto: el agente sirve. Sin corregir queda como «creado» con aviso de revisarlo.
        return {**res, "success": True, "verified": corregido, "persisted": corregido}

    def buscar_agente_texto(self, nombre: str) -> Optional[str]:
        filas = self.llamar("list_all_text_agents", {"limit": MAX_LISTA}).get("rows") or []
        return _elegir(nombre, filas, len(filas) >= MAX_LISTA)

    def crear_agente_texto(self, datos: Dict[str, Any]) -> Dict[str, Any]:
        """Dos pasos de Dapta: la vista previa devuelve un permiso de un solo uso y el commit crea el agente."""
        previa = self.llamar("preview_create_text_agent", datos)
        token = previa.get("preview_token")
        if not token:
            raise ErrorDapta(f"Dapta no aceptó la vista previa del agente de texto: {str(previa)[:200]}")
        return self.llamar("commit_create_text_agent", {"preview_token": token})


VARIABLES_TEXTO: List[Dict[str, Any]] = [
    {"name": n, "type": "string", "scope": "persistent", "required": False, "instruction": i} for n, i in [
        ("telefono", "Número de celular de la persona, con indicativo de país si aparece (por ejemplo +573001112233). Vacío si no aparece."),
        ("nombre", "Nombre de pila de la persona, tal como lo dijo o aparece en la conversación."),
        ("tipo_operacion", "compra o arriendo, según lo que busca la persona. Vacío si no quedó claro."),
        ("inmueble_o_proyecto", "Inmueble, proyecto o zona por el que preguntó la persona."),
        ("interes", "alto, medio o bajo, según qué tan interesada quedó la persona al final."),
        ("presupuesto_o_ingresos", "Presupuesto mensual (arriendo) o rango de ingresos del hogar (compra) que dijo la persona."),
        ("urgencia", "Para cuándo piensa decidir o mudarse, con sus propias palabras."),
        ("cita_agendada", "true si quedó confirmada una cita con día y hora exactos; false en cualquier otro caso."),
        ("fecha_hora_cita", "Día, fecha y hora de la cita tal como se confirmaron. Vacío si no hubo cita."),
        ("motivo_no_agenda", "Si no hubo cita: no_interesado, ya_compro, sin_tiempo, pidio_info, pidio_no_ser_contactado, numero_equivocado, dejo_de_responder u otro."),
        ("no_contactar", "true si la persona pidió que no la contacten más; false en cualquier otro caso."),
        ("resumen", "Resumen de la conversación en una a tres frases en español, sin datos que la persona no dijo."),
    ]
]


def nombre_agente_texto(perfil: PerfilEmpresa) -> str:
    return f"Manuela Texto — {limpiar(perfil.nombre, 50)} ({limpiar(perfil.cuenta_id, 8)})"


def url_webhook_texto(cuenta_id: str) -> Optional[str]:
    """Donde Dapta entrega cada conversación de texto al terminar: /webhooks/dapta/texto (api/texto.py)."""
    base = (os.environ.get("AGENTES_WEBHOOK_TEXTO_URL") or "").strip()
    secreto = os.environ.get("TEXTO_WEBHOOK_SECRET", "")
    if not base.startswith("https://") or len(secreto) < 24:
        return None
    union = "&" if "?" in base else "?"
    return f"{base}{union}k={secreto}&agente=manuela&cuenta={limpiar(cuenta_id, 64)}"


def datos_agente_texto(perfil: PerfilEmpresa, plantilla: str, webhook: str) -> Dict[str, Any]:
    """Los argumentos de preview_create_text_agent de Dapta."""
    tipo = perfil.tipo if perfil.tipo in TIPOS else "inmobiliaria"
    return {
        "agent_name": nombre_agente_texto(perfil),
        "purpose": "266",                              # agente a la medida (Dapti)
        "company_name": limpiar(perfil.nombre, 80),
        "company_description": limpiar(perfil.descripcion, 300)
        or f"{limpiar(perfil.nombre, 80)} es una {tipo} de {limpiar(perfil.ciudad, 40) or 'Bogotá'} que vende y arrienda inmuebles.",
        "language": "es",
        "important_instructions": "Asistente comercial por chat y WhatsApp, cálida y directa, trato de tú. Su único objetivo es dejar "
                                  "una llamada con un asesor con día y hora exactos. No inventa precios ni promete crédito o subsidio.",
        "instructions": renderizar(plantilla, perfil),
        "variables": VARIABLES_TEXTO,
        "post_conversation_webhook": webhook,
        "publish": True,
    }


# ------------------------------------------------------------------------------------------------- registro


class RegistroAgentes(Protocol):
    def guardar_agente(self, cuenta_id: str, canal: str, estado: str, agente_id: Optional[str], plantilla: Optional[str],
                       detalle: Optional[str]) -> None: ...

    def agente_de(self, cuenta_id: str, canal: str) -> Optional[Dict[str, Any]]: ...


_registro: Optional[RegistroAgentes] = None


def configurar_registro(registro: Optional[RegistroAgentes]) -> None:
    """Dónde se anota qué agente es de qué cuenta (acceso.agentes_cliente). Sin registro, solo se evita duplicar por nombre."""
    global _registro
    _registro = registro


def _anotar_registro(perfil: PerfilEmpresa, canal: str, res: Dict[str, Any], plantilla: str) -> None:
    if _registro is None:
        return
    estado = {"creado": "creado", "ya_existia": "creado"}.get(res["estado"], "incompleto" if res["estado"] == "incompleto" else "error")
    try:
        _registro.guardar_agente(perfil.cuenta_id, canal, estado, res.get("agente_id"), plantilla, res.get("detalle"))
    except Exception as exc:                                    # el registro nunca debe romper la aprobación
        logger.error("agentes: no se pudo anotar el registro: %s", type(exc).__name__)


def _ya_registrado(perfil: PerfilEmpresa, canal: str) -> Optional[str]:
    if _registro is None:
        return None
    try:
        fila = _registro.agente_de(perfil.cuenta_id, canal)
    except Exception:
        return None
    return str(fila["agente_id"]) if fila and fila.get("estado") == "creado" and fila.get("agente_id") else None


def agente_de_voz(cuenta_id: Optional[str]) -> Optional[str]:
    """El agente de voz propio de la empresa, para que sus llamadas salgan con él. None: llama la Manuela de siempre."""
    if not cuenta_id:
        return None
    agente = _ya_registrado(PerfilEmpresa(cuenta_id=cuenta_id, nombre=""), "voz")
    return agente if agente and _UUID.match(agente) else None


_UUID = re.compile(r"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$", re.I)


# ------------------------------------------------------------------------------------------------- aprovisionar


def activo() -> bool:
    return (os.environ.get("AGENTES_AUTO") or "").strip().lower() == "true"


# Un candado por cuenta y canal: la aprobación y la bienvenida pueden pedir el mismo agente a la vez y Dapta cobra cada uno.
_candados: Dict[str, threading.Lock] = {}
_candado_general = threading.Lock()


def _candado(perfil: PerfilEmpresa, canal: str) -> threading.Lock:
    with _candado_general:
        return _candados.setdefault(f"{perfil.cuenta_id}:{canal}", threading.Lock())


def _crear(perfil: PerfilEmpresa, canal: str, cliente: Optional[ClienteDapta], plantilla: Optional[str]) -> Dict[str, Any]:
    with _candado(perfil, canal):
        return _crear_sin_candado(perfil, canal, cliente, plantilla)


def _crear_sin_candado(perfil: PerfilEmpresa, canal: str, cliente: Optional[ClienteDapta], plantilla: Optional[str]) -> Dict[str, Any]:
    """Crea (una vez) el agente de un canal. Devuelve {estado, agente_id?, detalle?}; nunca lanza.

    Estados: `apagado`, `incompleto` (faltan clave o webhook), `ya_existia`, `creado`, `error`.
    """
    voz = canal == "voz"
    version = VERSION_PLANTILLA if voz else VERSION_PLANTILLA_TEXTO
    if not activo():
        return {"estado": "apagado", "detalle": "AGENTES_AUTO no está en true."}
    try:
        previo = _ya_registrado(perfil, canal)
        if previo:
            return {"estado": "ya_existia", "agente_id": previo}
        webhook = url_webhook(perfil.cuenta_id) if voz else url_webhook_texto(perfil.cuenta_id)
        if not webhook:
            falta = ("AGENTES_WEBHOOK_URL (https)" if voz else "AGENTES_WEBHOOK_TEXTO_URL (https) y TEXTO_WEBHOOK_SECRET (24+ caracteres)")
            return _anotar(perfil, canal, {"estado": "incompleto", "detalle": f"Falta {falta}: sin el webhook el análisis "
                                                                              "de lo que se hable no llegaría a ningún lado."}, version)
        if cliente is None:
            cliente = ClienteDaptaMCP(os.environ.get("DAPTA_API_KEY", ""))
        nombre = nombre_agente(perfil) if voz else nombre_agente_texto(perfil)
        existente = cliente.buscar_agente(nombre) if voz else cliente.buscar_agente_texto(nombre)
        if existente:
            return _anotar(perfil, canal, {"estado": "ya_existia", "agente_id": existente}, version)
        if voz:
            datos = datos_agente_voz(perfil, plantilla if plantilla is not None else cargar_plantilla(), webhook)
            res = cliente.crear_agente_voz(datos)
        else:
            texto = plantilla if plantilla is not None else RUTA_PLANTILLA_TEXTO.read_text(encoding="utf-8")
            res = cliente.crear_agente_texto(datos_agente_texto(perfil, texto, webhook))
    except (ValueError, ErrorDapta) as exc:
        return _anotar(perfil, canal, {"estado": "error", "detalle": str(exc)[:300]}, version)
    except Exception as exc:                                    # nunca tumbar la aprobación
        logger.error("agentes: fallo inesperado: %s", type(exc).__name__)
        return _anotar(perfil, canal, {"estado": "error", "detalle": f"Fallo inesperado ({type(exc).__name__})."}, version)
    agente_id = res.get("agent_id") or res.get("id")
    if not res.get("success") or not agente_id:
        return _anotar(perfil, canal, {"estado": "error", "detalle": f"Dapta no confirmó el agente: {str(res)[:200]}"}, version)
    salida: Dict[str, Any] = {"estado": "creado", "agente_id": str(agente_id), "plantilla": version}
    if res.get("verified") is False or res.get("persisted") is False:
        salida["detalle"] = "Creado, pero Dapta no pudo verificar que coincida con lo pedido: revisarlo en el panel."
    return _anotar(perfil, canal, salida, version)


def aprovisionar(perfil: PerfilEmpresa, cliente: Optional[ClienteDapta] = None, plantilla: Optional[str] = None) -> Dict[str, Any]:
    """El agente de VOZ de la empresa."""
    return _crear(perfil, "voz", cliente, plantilla)


def aprovisionar_texto(perfil: PerfilEmpresa, cliente: Optional[ClienteDapta] = None, plantilla: Optional[str] = None) -> Dict[str, Any]:
    """El agente de TEXTO (chat y WhatsApp) de la empresa."""
    return _crear(perfil, "texto", cliente, plantilla)


def aprovisionar_todo(perfil: PerfilEmpresa, cliente: Optional[ClienteDapta] = None) -> Dict[str, Dict[str, Any]]:
    """Voz y texto. Cada uno falla por separado: que no se cree el de texto no deshace el de voz."""
    return {"voz": aprovisionar(perfil, cliente), "texto": aprovisionar_texto(perfil, cliente)}


def _anotar(perfil: PerfilEmpresa, canal: str, res: Dict[str, Any], version: str) -> Dict[str, Any]:
    nivel = {"creado": "ok", "ya_existia": "ok"}.get(res["estado"], "error")
    metricas.registrar("agente_empresa", f"Agente de {canal} de {limpiar(perfil.nombre, 40)}: {res['estado']}"
                       + (f" · {res['detalle']}" if res.get("detalle") else ""), nivel)
    _anotar_registro(perfil, canal, res, version)
    return res


def perfil_desde_cuenta(cuenta: Dict[str, Any]) -> PerfilEmpresa:
    """Con lo que hoy trae la cuenta del login. OJO: el registro no pide el nombre de la empresa ni la ciudad, así
    que el nombre es el usuario hasta que el alta los pida. Ver docs/agentizacion-automatica.md."""
    return PerfilEmpresa(cuenta_id=str(cuenta.get("id", "")),
                         nombre=str(cuenta.get("empresa") or cuenta.get("usuario") or ""),
                         tipo=str(cuenta.get("tipo") or "inmobiliaria"))


def al_aprobar(cuenta: Dict[str, Any]) -> Optional[Dict[str, Dict[str, Any]]]:
    """Gancho de api/cuentas.py (`al_decidir`): solo actúa si la cuenta quedó aprobada."""
    if cuenta.get("estado") != "aprobada":
        return None
    return aprovisionar_todo(perfil_desde_cuenta(cuenta))
