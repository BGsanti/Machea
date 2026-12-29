"""
api/correo.py
=============
Envío de los correos del backend: la demo con marca, el aviso al equipo y los correos de la cuenta
(confirmar el correo, recuperar la clave, cuenta aprobada o rechazada).

TRES CAMINOS, en este orden:
  1. Resend, por su API HTTPS (el camino de producción desde 2026-11-30).
         RESEND_API_KEY=<llave con permiso de solo envío para machea.co>   (solo en Render)
     Opcionales: CORREO_REMITENTE ("Machea <no-responder@machea.co>"), CORREO_RESPUESTA (equipo@machea.co).
     El dominio machea.co está verificado en Resend (DKIM, SPF y DMARC en Namecheap): llega a la bandeja,
     no a spam. Usa HTTPS, así que el bloqueo de SMTP de Render no lo afecta.
  2. SMTP directo con una cuenta de Gmail y su "contraseña de aplicación".
         SMTP_USER=machea.co@gmail.com   SMTP_PASSWORD=<16 letras>
     Opcionales: SMTP_HOST (smtp.gmail.com), SMTP_PORT (465 = SSL; 587 = STARTTLS),
     SMTP_FROM ("Machea <machea.co@gmail.com>"), CORREO_RESPUESTA (equipo@machea.co).
     Sale desde la propia cuenta de Gmail: SPF y DKIM alinean y llega a la bandeja, no a spam.
  3. Un flow de Dapta con un nodo de Gmail (`DAPTA_EMAIL_FLOW_URL`), que necesita conectar
     Google en Dapta.

Sin ninguno configurado no se envía nada, y la página lo dice (muestra el enlace para abrirlo).

RENDER: el plan GRATIS bloquea el correo saliente por SMTP (puertos 25, 465 y 587 desde sep-2025);
por eso Resend va primero.

Es best-effort: un fallo se registra y NUNCA rompe la respuesta al usuario.
"""

from __future__ import annotations

import logging
import os
import smtplib
import ssl
from email.message import EmailMessage
from email.utils import formataddr
from typing import Any, Dict, Tuple

from api.metricas import metricas

logger = logging.getLogger("uvicorn.error")

CORREO_RESPUESTA_DEFECTO = "equipo@machea.co"
REMITENTE_DEFECTO = "Machea <no-responder@machea.co>"
RESEND_URL = "https://api.resend.com/emails"


def _resend_configurado() -> bool:
    return bool((os.environ.get("RESEND_API_KEY") or "").strip())


def _smtp_configurado() -> bool:
    return bool(os.environ.get("SMTP_USER") and os.environ.get("SMTP_PASSWORD"))


def configurado() -> bool:
    return _resend_configurado() or _smtp_configurado() or bool(os.environ.get("DAPTA_EMAIL_FLOW_URL"))


def _por_resend(payload: Dict[str, Any]) -> None:
    import httpx

    cuerpo: Dict[str, Any] = {
        "from": (os.environ.get("CORREO_REMITENTE") or "").strip() or REMITENTE_DEFECTO,
        "to": [payload["to"]],
        "subject": payload["subject"],
        "reply_to": (os.environ.get("CORREO_RESPUESTA") or "").strip() or CORREO_RESPUESTA_DEFECTO,
    }
    if payload.get("html"):
        cuerpo["html"] = payload["html"]
    if payload.get("text"):
        cuerpo["text"] = payload["text"]
    if "\n" in cuerpo["subject"] or "\r" in cuerpo["subject"]:      # igual que el SMTP: un asunto con salto no sale
        raise ValueError("asunto con salto de línea")
    clave = os.environ["RESEND_API_KEY"].strip()
    with httpx.Client(timeout=15.0) as c:
        r = c.post(RESEND_URL, json=cuerpo, headers={"Authorization": f"Bearer {clave}"})
    if r.status_code >= 400:                  # el error nunca lleva la llave: solo el código y el nombre que da Resend
        try:
            nombre = str((r.json() or {}).get("name") or "")[:60]
        except ValueError:
            nombre = ""
        raise RuntimeError(f"Resend respondió {r.status_code} {nombre}".strip())


def _por_smtp(payload: Dict[str, Any]) -> None:
    usuario = os.environ["SMTP_USER"].strip()
    # Google muestra la contraseña de aplicación en grupos de 4 con espacios: se quitan.
    clave = os.environ["SMTP_PASSWORD"].replace(" ", "").strip()
    host = os.environ.get("SMTP_HOST", "smtp.gmail.com")
    puerto = int(os.environ.get("SMTP_PORT", "465"))

    msg = EmailMessage()
    msg["From"] = os.environ.get("SMTP_FROM") or formataddr(("Machea", usuario))
    msg["To"] = payload["to"]
    msg["Reply-To"] = os.environ.get("CORREO_RESPUESTA") or CORREO_RESPUESTA_DEFECTO
    msg["Subject"] = payload["subject"]
    msg.set_content(payload.get("text") or "")
    if payload.get("html"):
        msg.add_alternative(payload["html"], subtype="html")

    contexto = ssl.create_default_context()
    if puerto == 465:
        with smtplib.SMTP_SSL(host, puerto, timeout=15, context=contexto) as s:
            s.login(usuario, clave)
            s.send_message(msg)
    else:
        with smtplib.SMTP(host, puerto, timeout=15) as s:
            s.starttls(context=contexto)
            s.login(usuario, clave)
            s.send_message(msg)


def _por_flow_de_dapta(payload: Dict[str, Any]) -> None:
    import httpx

    with httpx.Client(timeout=15.0) as c:
        c.post(os.environ["DAPTA_EMAIL_FLOW_URL"], json=payload).raise_for_status()


def enviar(payload: Dict[str, Any]) -> bool:
    """`payload` = {to, subject, html, text}. No lanza nunca. True si el correo salió."""
    try:
        if _resend_configurado():
            _por_resend(payload)
        elif _smtp_configurado():
            _por_smtp(payload)
        elif os.environ.get("DAPTA_EMAIL_FLOW_URL"):
            _por_flow_de_dapta(payload)
        else:
            return False
        logger.info("correo enviado a ...%s (%s)", str(payload.get("to"))[-12:], payload.get("subject", "")[:40])
        metricas.registrar("correo_enviado", "Correo enviado", "ok")
        return True
    except Exception as exc:                  # la demo ya se entregó en pantalla
        logger.warning("no se pudo enviar el correo: %s: %s", type(exc).__name__, exc)
        metricas.registrar("correo_error", f"No se pudo enviar el correo ({type(exc).__name__})", "error")
        return False


def modo() -> str:
    """"resend", "smtp", "flow" o "ninguno": por dónde saldría un correo hoy."""
    if _resend_configurado():
        return "resend"
    if _smtp_configurado():
        return "smtp"
    return "flow" if os.environ.get("DAPTA_EMAIL_FLOW_URL") else "ninguno"


def probar() -> Tuple[bool, str]:
    """Inicia sesión en el SMTP SIN enviar nada: comprueba la contraseña de aplicación.

    Devuelve (ok, mensaje para mostrar). Nunca incluye la contraseña ni lanza.
    Con Resend no hay nada que probar sin enviar: la llave es de solo envío y no puede leer el dominio.
    """
    if _resend_configurado():
        remitente = (os.environ.get("CORREO_REMITENTE") or "").strip() or REMITENTE_DEFECTO
        return True, (f"El correo sale por Resend como {remitente}. Para comprobarlo de verdad, crea una cuenta de "
                      "prueba y revisa Resend → Logs.")
    if not _smtp_configurado():
        if os.environ.get("DAPTA_EMAIL_FLOW_URL"):
            return False, "El correo sale por un flow de Dapta: no se puede probar sin enviar un mensaje."
        return False, "Falta configurar SMTP_USER y SMTP_PASSWORD en Render."
    usuario = os.environ["SMTP_USER"].strip()
    clave = os.environ["SMTP_PASSWORD"].replace(" ", "").strip()
    host = os.environ.get("SMTP_HOST", "smtp.gmail.com")
    try:
        puerto = int(os.environ.get("SMTP_PORT", "465"))
    except ValueError:
        return False, "SMTP_PORT no es un número."
    contexto = ssl.create_default_context()
    try:
        if puerto == 465:
            with smtplib.SMTP_SSL(host, puerto, timeout=12, context=contexto) as s:
                s.login(usuario, clave)
        else:
            with smtplib.SMTP(host, puerto, timeout=12) as s:
                s.starttls(context=contexto)
                s.login(usuario, clave)
    except smtplib.SMTPAuthenticationError:
        return False, "El servidor rechazó el usuario o la contraseña de aplicación."
    except (OSError, smtplib.SMTPException) as exc:
        return False, f"No se pudo conectar con {host}:{puerto} ({type(exc).__name__})."
    arroba = usuario.find("@")
    visible = usuario[:2] + "•••" + usuario[arroba:] if arroba > 2 else "•••"
    return True, f"Inicio de sesión correcto en {host} como {visible}."
