"""El enganche CRM → alta de agentes (api/agentes_crm.py).   Desde backend/:  python -m unittest tests.test_agentes_crm -v

Sin nube: el alta real (api.agentes.aprovisionar_todo) se reemplaza por un registro de llamadas."""

import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from fastapi import FastAPI  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from api import agentes, agentes_crm  # noqa: E402

CUENTA = "11111111-2222-3333-4444-555555555555"
SECRETO = "s" * 30
ENV = ["AGENTES_AUTO", "AGENTES_CRM_SECRET"]


class Cuentas:
    def __init__(self, filas):
        self.filas = filas

    def por_id(self, id_):
        return self.filas.get(id_)


class Enganche(unittest.TestCase):
    def setUp(self):
        self.guardado = {k: os.environ.pop(k, None) for k in ENV}
        self.altas = []
        self.original = agentes.aprovisionar_todo
        agentes.aprovisionar_todo = lambda perfil, cliente=None: self.altas.append(perfil) or {}
        agentes_crm.configurar_cuentas(Cuentas({CUENTA: {"id": CUENTA, "estado": "aprobada", "tipo": "constructora"}}))
        app = FastAPI()
        app.include_router(agentes_crm.router)
        self.c = TestClient(app, raise_server_exceptions=False)

    def tearDown(self):
        agentes.aprovisionar_todo = self.original
        agentes_crm.configurar_cuentas(None)
        for k, v in self.guardado.items():
            os.environ.pop(k, None)
            if v is not None:
                os.environ[k] = v

    def encender(self):
        os.environ["AGENTES_AUTO"] = "true"
        os.environ["AGENTES_CRM_SECRET"] = SECRETO

    def pedir(self, secreto=SECRETO, **extra):
        cuerpo = {"cuentaId": CUENTA, "nombre": "Constructora Aurora", "sitio": "aurora.co", **extra}
        return self.c.post("/api/agentes/aprovisionar", json=cuerpo, headers={"X-Machea-Secreto": secreto} if secreto else {})

    def test_sin_secreto_configurado_responde_503(self):
        os.environ["AGENTES_AUTO"] = "true"
        self.assertEqual(self.pedir().status_code, 503)
        self.assertEqual(self.altas, [])

    def test_secreto_corto_se_trata_como_no_configurado(self):
        os.environ["AGENTES_CRM_SECRET"] = "corto"
        self.assertEqual(self.pedir("corto").status_code, 503)

    def test_secreto_equivocado_o_ausente_es_401(self):
        self.encender()
        self.assertEqual(self.pedir("otro" * 10).status_code, 401)
        self.assertEqual(self.pedir(secreto=None).status_code, 401)
        self.assertEqual(self.altas, [])

    def test_con_los_agentes_apagados_no_hace_nada(self):
        os.environ["AGENTES_CRM_SECRET"] = SECRETO
        r = self.pedir()
        self.assertEqual((r.status_code, r.json()["estado"]), (202, "apagado"))
        self.assertEqual(self.altas, [])

    def test_crea_con_el_nombre_real_el_tipo_de_la_cuenta_y_el_sitio(self):
        self.encender()
        r = self.pedir()
        self.assertEqual((r.status_code, r.json()["estado"]), (202, "en_curso"))
        self.assertEqual(len(self.altas), 1)
        p = self.altas[0]
        self.assertEqual((p.cuenta_id, p.nombre, p.tipo, p.sitio), (CUENTA, "Constructora Aurora", "constructora", "aurora.co"))

    def test_cuenta_inexistente_pendiente_o_de_equipo_es_404(self):
        self.encender()
        otra = "99999999-2222-3333-4444-555555555555"
        agentes_crm.configurar_cuentas(Cuentas({
            CUENTA: {"id": CUENTA, "estado": "pendiente", "tipo": "inmobiliaria"},
            otra: {"id": otra, "estado": "aprobada", "tipo": "inmobiliaria", "empresa_id": CUENTA}}))
        self.assertEqual(self.pedir().status_code, 404)
        self.assertEqual(self.c.post("/api/agentes/aprovisionar", json={"cuentaId": otra, "nombre": "X"},
                                     headers={"X-Machea-Secreto": SECRETO}).status_code, 404)
        self.assertEqual(self.c.post("/api/agentes/aprovisionar", json={"cuentaId": "no-es-un-uuid-pero-mide-36-caracteres", "nombre": "X"},
                                     headers={"X-Machea-Secreto": SECRETO}).status_code, 422)
        self.assertEqual(self.altas, [])

    def test_nombre_vacio_es_422(self):
        self.encender()
        self.assertEqual(self.pedir(nombre="").status_code, 422)

    def test_si_la_base_falla_no_se_cae(self):
        self.encender()

        class Rota:
            def por_id(self, _):
                raise RuntimeError("sin base")

        agentes_crm.configurar_cuentas(Rota())
        self.assertEqual(self.pedir().status_code, 503)


if __name__ == "__main__":
    unittest.main()
