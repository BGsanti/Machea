"""El correo del resumen diario del CRM (api/resumen.py).   Desde backend/:  python -m unittest tests.test_resumen -v"""

import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from fastapi import FastAPI  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from api import resumen  # noqa: E402
from api.limites import limites  # noqa: E402

SECRETO = "s" * 30
DATOS = {"correo": "ana@prueba.example", "empresa": "Aurora <b>S.A.S.</b>", "equipo": False,
         "sinContactar": 2, "citas": 1, "paraHoy": 0, "atrasadas": 3, "documentos": 1}


class Resumen(unittest.TestCase):
    def setUp(self):
        self.antes = os.environ.get("AGENTES_CRM_SECRET")
        os.environ["AGENTES_CRM_SECRET"] = SECRETO
        self.enviados = []
        self.sale = True
        self.original = resumen.correo_mod.enviar
        resumen.correo_mod.enviar = lambda p: self.enviados.append(p) or self.sale
        limites.reiniciar()
        app = FastAPI()
        app.include_router(resumen.router)
        self.c = TestClient(app)

    def tearDown(self):
        resumen.correo_mod.enviar = self.original
        limites.reiniciar()
        os.environ.pop("AGENTES_CRM_SECRET", None)
        if self.antes is not None:
            os.environ["AGENTES_CRM_SECRET"] = self.antes

    def pedir(self, cuerpo, secreto=SECRETO):
        return self.c.post("/api/resumen/correo", json=cuerpo, headers={"X-Machea-Secreto": secreto} if secreto else {}).status_code

    def test_manda_solo_lo_pendiente_y_con_el_nombre_escapado(self):
        self.assertEqual(self.pedir(DATOS), 200)
        correo = self.enviados[0]
        self.assertEqual(correo["subject"], "Tu día de hoy")
        self.assertIn("2 leads sin contactar", correo["text"])
        self.assertIn("1 cita hoy", correo["text"])
        self.assertIn("3 tareas atrasadas", correo["text"])
        self.assertNotIn("para hoy", correo["text"])
        self.assertIn("/inicio", correo["html"])
        self.assertNotIn("<b>S.A.S.", correo["html"])
        self.assertEqual(self.pedir({**DATOS, "equipo": True}), 200)
        self.assertEqual(self.enviados[1]["subject"], "Resumen del equipo")

    def test_exige_el_secreto(self):
        self.assertEqual(self.pedir(DATOS, None), 401)
        self.assertEqual(self.pedir(DATOS, "x" * 30), 401)
        os.environ.pop("AGENTES_CRM_SECRET")
        self.assertEqual(self.pedir(DATOS), 503)
        self.assertEqual(self.enviados, [])

    def test_rechaza_datos_raros_y_el_correo_vacio(self):
        nada = {k: 0 for k in ("sinContactar", "citas", "paraHoy", "atrasadas", "documentos")}
        for mal in ({**DATOS, "correo": "ana"}, {**DATOS, "citas": -1}, {**DATOS, "citas": "<a>"}, {**DATOS, **nada}):
            self.assertEqual(self.pedir(mal), 422)
        self.assertEqual(self.enviados, [])

    def test_avisa_si_no_salio_y_pone_tope(self):
        self.sale = False
        self.assertEqual(self.pedir(DATOS), 502)
        self.sale = True
        self.assertEqual({self.pedir(DATOS) for _ in range(5)}, {200})
        self.assertEqual(self.pedir(DATOS), 429)


if __name__ == "__main__":
    unittest.main()
