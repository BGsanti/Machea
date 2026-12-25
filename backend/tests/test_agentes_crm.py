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
        self.avisos = []
        self.resultado = {"voz": {"estado": "creado"}, "texto": {"estado": "ya_existia"}}
        self.original = agentes.aprovisionar_todo
        self.original_aviso = agentes_crm._avisar_al_crm
        agentes.aprovisionar_todo = lambda perfil, cliente=None: self.altas.append(perfil) or self.resultado
        agentes_crm._avisar_al_crm = lambda cuenta, estado, nota="", abrir=None: self.avisos.append((cuenta, estado, nota)) or True
        agentes_crm.configurar_cuentas(Cuentas({CUENTA: {"id": CUENTA, "estado": "aprobada", "tipo": "constructora"}}))
        app = FastAPI()
        app.include_router(agentes_crm.router)
        self.c = TestClient(app, raise_server_exceptions=False)

    def tearDown(self):
        agentes.aprovisionar_todo = self.original
        agentes_crm._avisar_al_crm = self.original_aviso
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

    def test_usa_la_ciudad_que_escribio_la_empresa(self):
        self.encender()
        self.c.post("/api/agentes/aprovisionar", json={"cuentaId": CUENTA, "nombre": "X", "ciudad": " Medellín "},
                    headers={"X-Machea-Secreto": SECRETO})
        self.pedir()
        self.assertEqual([p.ciudad for p in self.altas], ["Medellín", "Bogotá"])

    def test_al_terminar_avisa_al_crm_que_los_agentes_estan_listos(self):
        self.encender()
        self.pedir()
        self.assertEqual(self.avisos, [(CUENTA, "listo", "")])

    def test_si_un_agente_falla_avisa_error_sin_datos_internos(self):
        self.encender()
        self.resultado = {"voz": {"estado": "creado"}, "texto": {"estado": "error", "detalle": "token abc123"}}
        self.pedir()
        cuenta, estado, nota = self.avisos[0]
        self.assertEqual((cuenta, estado), (CUENTA, "error"))
        self.assertIn("texto", nota)
        self.assertNotIn("abc123", nota)

    def test_si_el_alta_lanza_o_no_devuelve_nada_avisa_error(self):
        self.encender()
        self.resultado = {}
        self.pedir()
        agentes.aprovisionar_todo = lambda perfil, cliente=None: (_ for _ in ()).throw(RuntimeError("boom"))
        self.pedir()
        self.assertEqual([a[1] for a in self.avisos], ["error", "error"])

    def test_con_los_agentes_apagados_no_avisa(self):
        os.environ["AGENTES_CRM_SECRET"] = SECRETO
        self.pedir()
        self.assertEqual(self.avisos, [])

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


class AvisoAlCrm(unittest.TestCase):
    """El aviso en sí, sin red: se le pasa un «abrir» falso."""

    def setUp(self):
        self.guardado = {k: os.environ.pop(k, None) for k in ENV + ["CRM_URL"]}

    def tearDown(self):
        for k, v in self.guardado.items():
            os.environ.pop(k, None)
            if v is not None:
                os.environ[k] = v

    def test_sin_secreto_no_llama(self):
        llamadas = []
        self.assertFalse(agentes_crm._avisar_al_crm(CUENTA, "listo", abrir=lambda *a, **k: llamadas.append(a)))
        self.assertEqual(llamadas, [])

    def _fallando(self, errores):
        """Un «abrir» que falla con cada error de la lista y después responde bien."""
        class Resp:
            status = 200
            def __enter__(self): return self
            def __exit__(self, *a): return False

        def abrir(pedido, timeout):
            self.intentos += 1
            if errores:
                raise errores.pop(0)
            return Resp()
        self.intentos, self.esperas = 0, []
        return abrir

    def test_reintenta_si_el_crm_no_responde(self):
        import urllib.error
        os.environ["AGENTES_CRM_SECRET"] = SECRETO
        abrir = self._fallando([TimeoutError(), urllib.error.HTTPError("u", 503, "x", {}, None)])
        self.assertTrue(agentes_crm._avisar_al_crm(CUENTA, "listo", abrir=abrir, dormir=lambda s: self.esperas.append(s)))
        self.assertEqual((self.intentos, self.esperas), (3, [2, 10]))

    def test_se_rinde_tras_cuatro_intentos_y_no_repite_un_4xx(self):
        import urllib.error
        os.environ["AGENTES_CRM_SECRET"] = SECRETO
        abrir = self._fallando([TimeoutError()] * 9)
        self.assertFalse(agentes_crm._avisar_al_crm(CUENTA, "listo", abrir=abrir, dormir=lambda s: None))
        self.assertEqual(self.intentos, 4)
        abrir = self._fallando([urllib.error.HTTPError("u", 404, "x", {}, None)])
        self.assertFalse(agentes_crm._avisar_al_crm(CUENTA, "listo", abrir=abrir, dormir=lambda s: None))
        self.assertEqual(self.intentos, 1)

    def test_manda_el_paso_agentes_con_el_secreto_a_la_ruta_del_crm(self):
        os.environ["AGENTES_CRM_SECRET"] = SECRETO
        visto = {}

        class Resp:
            status = 200
            def __enter__(self): return self
            def __exit__(self, *a): return False

        def abrir(pedido, timeout):
            visto["url"], visto["cuerpo"], visto["secreto"] = pedido.full_url, pedido.data, pedido.get_header("X-machea-secreto")
            return Resp()

        self.assertTrue(agentes_crm._avisar_al_crm(CUENTA, "listo", abrir=abrir))
        self.assertEqual(visto["url"], "https://www.machea.co/crm/api/alta")
        self.assertEqual(visto["secreto"], SECRETO)
        self.assertIn(b'"paso": "agentes"', visto["cuerpo"])
        self.assertIn(b'"estado": "listo"', visto["cuerpo"])

    def test_una_caida_de_red_no_lanza(self):
        os.environ["AGENTES_CRM_SECRET"] = SECRETO

        def abrir(*a, **k):
            raise OSError("sin red")

        esperas = []                       # sin esto la prueba esperaba de verdad 2 + 10 + 30 segundos
        self.assertFalse(agentes_crm._avisar_al_crm(CUENTA, "listo", abrir=abrir, dormir=esperas.append))
        self.assertEqual(esperas, [2, 10, 30])


if __name__ == "__main__":
    unittest.main()
