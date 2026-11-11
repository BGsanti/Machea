"""Pruebas del webhook de los agentes de texto.   Desde backend/:  python -m unittest tests.test_texto -v"""

import os
import sys
import unittest
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from fastapi.testclient import TestClient  # noqa: E402

from api import app as m  # noqa: E402
from api import texto  # noqa: E402

SECRETO = "secreto-webhook-texto-1234567890"
RUTA = "/webhooks/dapta/texto"
ANALISIS = {
    "id": "a1", "conversation_id": "conv-1", "session_index": 1, "success": True, "success_score": 87.5,
    "success_reason": "Confirmó la cita.",
    "variable_snapshots": {"telefono": "3118614073", "cita_agendada": True, "fecha_hora_cita": "martes 21, 4 pm"},
}


class TestWebhookTexto(unittest.TestCase):
    def setUp(self):
        self.c = TestClient(m.app)
        texto.RESULTADOS_TEXTO.clear()

    def enviar(self, cuerpo, k=SECRETO, extra=""):
        with mock.patch.dict(os.environ, {"TEXTO_WEBHOOK_SECRET": SECRETO}):
            return self.c.post(f"{RUTA}?k={k}{extra}", json=cuerpo)

    def test_sin_secreto_configurado_no_existe(self):
        with mock.patch.dict(os.environ, {"TEXTO_WEBHOOK_SECRET": ""}):
            self.assertEqual(self.c.post(RUTA + "?k=x", json=ANALISIS).status_code, 404)

    def test_secreto_corto_se_ignora(self):
        with mock.patch.dict(os.environ, {"TEXTO_WEBHOOK_SECRET": "corto"}):
            self.assertEqual(self.c.post(RUTA + "?k=corto", json=ANALISIS).status_code, 404)

    def test_secreto_malo_da_401(self):
        self.assertEqual(self.enviar(ANALISIS, k="otro").status_code, 401)
        self.assertEqual(texto.RESULTADOS_TEXTO, {})

    def test_guarda_el_analisis(self):
        r = self.enviar(ANALISIS, extra="&agente=manuela")
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.json(), {"status": "ok"})
        g = texto.RESULTADOS_TEXTO["conv-1"]
        self.assertEqual(g["agente"], "manuela")
        self.assertEqual(g["telefono"], "+573118614073")
        self.assertIs(g["exito"], True)
        self.assertEqual(g["puntaje"], 87.5)
        self.assertEqual(g["variables"]["fecha_hora_cita"], "martes 21, 4 pm")

    def test_cuerpo_anidado_y_variables_como_texto(self):
        cuerpo = {"data": {"conversation_id": "c2", "variable_snapshots": '{"telefono": "+57 311 861 4073"}'}}
        self.assertEqual(self.enviar(cuerpo, extra="&agente=camila").status_code, 200)
        self.assertEqual(texto.RESULTADOS_TEXTO["c2"]["telefono"], "+573118614073")

    def test_sin_conversation_id_se_ignora(self):
        r = self.enviar({"hola": 1})
        self.assertEqual(r.json()["status"], "ignorado")
        self.assertEqual(texto.RESULTADOS_TEXTO, {})

    def test_cuerpo_no_json(self):
        with mock.patch.dict(os.environ, {"TEXTO_WEBHOOK_SECRET": SECRETO}):
            r = self.c.post(f"{RUTA}?k={SECRETO}", content=b"no es json", headers={"content-type": "application/json"})
        self.assertEqual(r.status_code, 400)

    def test_agente_desconocido_no_rompe(self):
        self.enviar(ANALISIS, extra="&agente=otro")
        self.assertEqual(texto.RESULTADOS_TEXTO["conv-1"]["agente"], "desconocido")

    def test_telefono_invalido_queda_vacio(self):
        self.enviar({"conversation_id": "c3", "variable_snapshots": {"telefono": "123"}})
        self.assertIsNone(texto.RESULTADOS_TEXTO["c3"].get("telefono"))

    def test_segundo_envio_completa_sin_borrar(self):
        self.enviar(ANALISIS)
        self.enviar({"conversation_id": "conv-1", "success": False, "variable_snapshots": {}})
        g = texto.RESULTADOS_TEXTO["conv-1"]
        self.assertEqual(g["telefono"], "+573118614073")
        self.assertEqual(g["variables"]["cita_agendada"], True)

    def test_tope_de_memoria(self):
        with mock.patch.object(texto, "TOPE", 3):
            for i in range(5):
                self.enviar({"conversation_id": f"c{i}"})
        self.assertEqual(list(texto.RESULTADOS_TEXTO), ["c2", "c3", "c4"])

    def test_la_conversacion_no_va_al_registro(self):
        cuerpo = {**ANALISIS, "transcript": "texto privado de la conversación"}
        with self.assertLogs("machea.texto", level="INFO") as lg:
            self.enviar(cuerpo)
        self.assertNotIn("texto privado", "\n".join(lg.output))


if __name__ == "__main__":
    unittest.main()
