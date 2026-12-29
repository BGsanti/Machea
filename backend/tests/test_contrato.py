"""Los correos del contrato (api/contrato.py).   Desde backend/:  python -m unittest tests.test_contrato -v"""

import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from fastapi import FastAPI  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from api import contrato  # noqa: E402
from api.limites import limites  # noqa: E402

SECRETO = "s" * 30
CODIGO = {"tipo": "codigo", "correo": "ana@prueba.example", "empresa": "Aurora <b>S.A.S.</b>", "codigo": "012345"}
FIRMADO = {"tipo": "firmado", "correo": "ana@prueba.example", "empresa": "Aurora",
           "contratoId": "11111111-2222-3333-4444-555555555555", "huella": "a" * 64}


class Correos(unittest.TestCase):
    def setUp(self):
        self.antes = os.environ.get("AGENTES_CRM_SECRET")
        os.environ["AGENTES_CRM_SECRET"] = SECRETO
        self.enviados = []
        self.sale = True
        self.original = contrato.correo_mod.enviar
        contrato.correo_mod.enviar = lambda p: self.enviados.append(p) or self.sale
        limites.reiniciar()
        app = FastAPI()
        app.include_router(contrato.router)
        self.c = TestClient(app)

    def tearDown(self):
        contrato.correo_mod.enviar = self.original
        limites.reiniciar()
        os.environ.pop("AGENTES_CRM_SECRET", None)
        if self.antes is not None:
            os.environ["AGENTES_CRM_SECRET"] = self.antes

    def pedir(self, cuerpo, secreto=SECRETO):
        return self.c.post("/api/contrato/correo", json=cuerpo, headers={"X-Machea-Secreto": secreto} if secreto else {}).status_code

    def test_manda_el_codigo_y_la_copia(self):
        self.assertEqual(self.pedir(CODIGO), 200)
        self.assertIn("012345", self.enviados[0]["text"])
        self.assertNotIn("012345", self.enviados[0]["subject"])
        self.assertNotIn("<b>S.A.S.", self.enviados[0]["html"])
        self.assertEqual(self.pedir(FIRMADO), 200)
        self.assertIn("/contrato/11111111-2222-3333-4444-555555555555", self.enviados[1]["html"])

    def test_exige_el_secreto(self):
        self.assertEqual(self.pedir(CODIGO, None), 401)
        self.assertEqual(self.pedir(CODIGO, "x" * 30), 401)
        os.environ.pop("AGENTES_CRM_SECRET")
        self.assertEqual(self.pedir(CODIGO), 503)
        self.assertEqual(self.enviados, [])

    def test_rechaza_datos_raros(self):
        for mal in ({**CODIGO, "codigo": "12345"}, {**CODIGO, "codigo": "<a>123"}, {**CODIGO, "correo": "ana"},
                    {**FIRMADO, "contratoId": "../otro"}, {**FIRMADO, "huella": "zz"}, {**CODIGO, "tipo": "libre"}):
            self.assertEqual(self.pedir(mal), 422)
        self.assertEqual(self.enviados, [])

    def test_avisa_si_no_salio_y_pone_tope(self):
        self.sale = False
        self.assertEqual(self.pedir(CODIGO), 502)
        self.sale = True
        self.assertEqual({self.pedir(CODIGO) for _ in range(11)}, {200})
        self.assertEqual(self.pedir(CODIGO), 429)


if __name__ == "__main__":
    unittest.main()
