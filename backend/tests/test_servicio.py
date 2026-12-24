"""Pruebas del servicio para el CRM (api/servicio.py): el match con el catálogo de una empresa y su llamada.
Desde backend/:  python -m unittest tests.test_servicio -v"""

import os
import shutil
import sys
import tempfile
import unittest
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from fastapi.testclient import TestClient  # noqa: E402

from api import app as m  # noqa: E402
from api import llamadas  # noqa: E402
from api import servicio  # noqa: E402
from api.limites import limites  # noqa: E402

# La llamada respeta el horario de la Ley 2300 (api/horario.py): estas pruebas corren como si fuera hora hábil.
mock.patch.object(m, "_en_horario_de_llamadas", return_value=True).start()
from tests.test_limites import FakeCliente  # noqa: E402

SECRETO = "c" * 40
CABECERA = {servicio.CABECERA_SECRETO: SECRETO}


def proyecto(id_, nombre, localidad="Suba", segmento="vis", precio=250_000_000, **extra):
    return {"id": id_, "nombre": nombre, "localidad": localidad, "segmento": segmento, "precio_desde": precio,
            "habitaciones": [2, 3], "area_desde": 50, "amenidades": ["Piscina", "Gimnasio"],
            "direccion": "Calle 1 # 2-3", **extra}


CATALOGO = [
    proyecto("p-1", "Suba Park"),
    proyecto("p-2", "Torre Chapinero", localidad="Chapinero", segmento="no_vis", precio=650_000_000),
    proyecto("p-3", "Kennedy Verde", localidad="Kennedy", segmento="vip", precio=150_000_000),
]

USUARIO = {"tipo_vivienda": 1, "salario": 2, "personas_a_cargo": 1, "edad": 30, "Localidad": 11,
           "numero_habitaciones": 2, "afiliado": 1, "zonas_comunes": ["Piscina"]}


class Base(unittest.TestCase):
    def setUp(self):
        self.cache = tempfile.mkdtemp(prefix="servicio-prueba-")
        self.addCleanup(shutil.rmtree, self.cache, True)
        for k, v in {"MACHEA_SERVICIO_SECRETO": SECRETO, "MACHEA_SERVICIO_CACHE": self.cache}.items():
            p = mock.patch.dict(os.environ, {k: v})
            p.start()
            self.addCleanup(p.stop)
        self.c = TestClient(m.app, raise_server_exceptions=False)

    def recomendar(self, catalogo=None, usuario=None, headers=None):
        return self.c.post("/api/servicio/recomendar", headers=CABECERA if headers is None else headers,
                           json={"empresa": "Aurora", "catalogo": CATALOGO if catalogo is None else catalogo,
                                 "usuario": USUARIO if usuario is None else usuario})


class TestSecreto(Base):
    def test_sin_secreto_o_con_otro_no_entra(self):
        self.assertEqual(self.recomendar(headers={}).status_code, 401)
        self.assertEqual(self.recomendar(headers={servicio.CABECERA_SECRETO: "x" * 40}).status_code, 401)

    def test_sin_secreto_configurado_el_servicio_esta_apagado(self):
        with mock.patch.dict(os.environ, {"MACHEA_SERVICIO_SECRETO": ""}):
            self.assertEqual(self.recomendar().status_code, 503)

    def test_un_secreto_corto_no_sirve(self):
        with mock.patch.dict(os.environ, {"MACHEA_SERVICIO_SECRETO": "corto"}):
            r = self.recomendar(headers={servicio.CABECERA_SECRETO: "corto"})
            self.assertEqual(r.status_code, 503)


class TestSemilla(unittest.TestCase):
    def test_traduce_el_catalogo_del_crm_al_seed_del_modelo(self):
        listos, fuera, ids = servicio.semilla_del_catalogo(
            [servicio.ProyectoCatalogo(**p) for p in CATALOGO], "Aurora")
        self.assertEqual(fuera, [])
        self.assertEqual([p["id_proyecto"] for p in listos], [1, 2, 3])
        self.assertEqual(ids, {1: "p-1", 2: "p-2", 3: "p-3"})
        suba, chapinero, kennedy = listos
        self.assertEqual(suba["tipo_vivienda"], "VIS")
        self.assertEqual(chapinero["tipo_vivienda"], "No VIS")
        self.assertEqual(kennedy["tipo_vivienda"], "VIS", "el modelo no conoce VIP: es VIS")
        self.assertTrue(suba["aplica_subsidio_caja"])
        self.assertFalse(chapinero["aplica_subsidio_caja"])
        self.assertEqual(suba["habitaciones_ofrecidas"], [2, 3])
        self.assertEqual(suba["amenidades_entorno"], ["Piscina", "Gimnasio"])
        self.assertEqual(suba["constructoras"], ["Aurora"])

    def test_descarta_lo_que_el_modelo_no_puede_situar(self):
        listos, fuera, _ = servicio.semilla_del_catalogo(
            [servicio.ProyectoCatalogo(**proyecto("x", "Sin lugar", localidad="Soacha"))], "Aurora")
        self.assertEqual(listos, [])
        self.assertEqual(fuera[0]["id"], "x")


class TestRecomendar(Base):
    def test_devuelve_los_proyectos_de_la_empresa_con_su_id_del_crm(self):
        r = self.recomendar()
        self.assertEqual(r.status_code, 200, r.text)
        d = r.json()
        self.assertTrue(d["apartamentos"])
        ids = {a["id_proyecto"] for a in d["apartamentos"]}
        self.assertTrue(ids <= {"p-1", "p-2", "p-3"}, ids)
        for a in d["apartamentos"]:
            self.assertIsInstance(a["compatibilidad"], (int, float))
            self.assertEqual(a["imagenes"], [], "las fotos las pone el CRM")
        self.assertEqual(d["descartados"], [])

    def test_no_hereda_votos_del_historial_simulado(self):
        with mock.patch.object(servicio, "recomendar", wraps=servicio.recomendar) as espia:
            self.recomendar()
        self.assertIsNone(espia.call_args.kwargs["ruta_historial"])
        self.assertIsNone(espia.call_args.kwargs["ruta_salida"])

    def test_el_catalogo_se_prepara_una_sola_vez(self):
        with mock.patch.object(servicio.prep, "preparar", wraps=servicio.prep.preparar) as espia:
            self.assertEqual(self.recomendar().status_code, 200)
            self.assertEqual(self.recomendar().status_code, 200)
            self.assertEqual(espia.call_count, 1)
            otro = CATALOGO + [proyecto("p-4", "Usaquén Alto", localidad="Usaquén", segmento="no_vis",
                                        precio=900_000_000)]
            self.assertEqual(self.recomendar(catalogo=otro).status_code, 200)
            self.assertEqual(espia.call_count, 2, "un catálogo distinto se prepara aparte")

    def test_sin_ningun_proyecto_situable_responde_422(self):
        r = self.recomendar(catalogo=[proyecto("x", "Lejos", localidad="Soacha")])
        self.assertEqual(r.status_code, 422)

    def test_valida_el_catalogo_y_el_usuario(self):
        self.assertEqual(self.recomendar(catalogo=[]).status_code, 422)
        self.assertEqual(self.recomendar(catalogo=[proyecto("x", "Raro", segmento="lujo")]).status_code, 422)
        self.assertEqual(self.recomendar(catalogo=[proyecto("x", "Gratis", precio=0)]).status_code, 422)
        self.assertEqual(self.recomendar(usuario={"edad": 30}).status_code, 422)


class TestLlamar(Base):
    def setUp(self):
        super().setUp()
        limites.reiniciar()
        FakeCliente.enviados, FakeCliente.falla = [], False
        llamadas.configurar_almacen(llamadas.AlmacenMemoria())
        self.addCleanup(llamadas.configurar_almacen, None)

    def llamar(self, **extra):
        cuerpo = {"nombre": "Ana Pérez", "telefono": "3001234567", "ip_visitante": "9.9.9.9",
                  "proyecto": {"nombre": "Suba Park", "localidad": "Suba", "segmento": "vis",
                               "precio_desde": 250_000_000}, **extra}
        return self.c.post("/api/servicio/llamar", headers=CABECERA, json=cuerpo)

    def test_sin_secreto_no_llama(self):
        r = self.c.post("/api/servicio/llamar", json={})
        self.assertEqual(r.status_code, 401)

    def test_en_mock_devuelve_el_payload_sin_inventar_datos(self):
        with mock.patch.object(m, "DAPTA_FLOW_WEBHOOK_URL", ""):
            r = self.llamar()
        self.assertEqual(r.status_code, 200, r.text)
        d = r.json()
        self.assertEqual(d["status"], "mock_enqueued")
        p = d["payload_enviado"]
        self.assertEqual(p["proyecto"], "Suba Park")
        self.assertEqual(p["telefono"], "+573001234567")
        self.assertEqual(p["tipo_vivienda"], "VIS")
        self.assertEqual(p["personas_a_cargo"], "No informado", "lo que no se preguntó no se dice como un 0")
        self.assertEqual(p["edad"], "No informada")
        self.assertEqual(p["marca"], "machea")

    def test_llama_de_verdad_con_los_topes_por_la_ip_del_visitante(self):
        with mock.patch.object(m, "DAPTA_FLOW_WEBHOOK_URL", "https://dapta.test/flow"), \
             mock.patch("httpx.Client", FakeCliente), \
             mock.patch.object(limites, "reservar_llamada", wraps=limites.reservar_llamada) as espia:
            r = self.llamar()
        self.assertEqual(r.status_code, 200, r.text)
        self.assertEqual(r.json()["status"], "enviado")
        self.assertEqual(espia.call_args.kwargs["ip"], "9.9.9.9")
        self.assertEqual(len(FakeCliente.enviados), 1)

    def test_la_llamada_sale_con_el_agente_de_la_empresa_si_lo_tiene(self):
        from api import agentes
        from api.almacen_acceso import AlmacenMemoria
        propio, empresa = "11111111-2222-3333-4444-555555555555", "99999999-2222-3333-4444-555555555555"
        alm = AlmacenMemoria()
        alm.guardar_agente(empresa, "voz", "creado", propio, "v", None)
        with mock.patch.object(agentes, "_registro", alm), mock.patch.object(m, "DAPTA_FLOW_WEBHOOK_URL", ""):
            self.assertEqual(self.llamar(empresa_id=empresa).json()["payload_enviado"]["agente_id"], propio)
            self.assertNotIn("agente_id", self.llamar().json()["payload_enviado"])

    def test_la_ruta_publica_no_deja_elegir_el_agente(self):
        cuerpo = {"nombre": "Ana", "telefono": "3001234567", "afiliado": False, "rango_ingreso": "x", "entorno_deseado": "",
                  "agente_id": "11111111-2222-3333-4444-555555555555",
                  "apartamento": {"nombre_proyecto": "P", "localidad": "Suba", "tipo_vivienda": "VIS", "precio_desde_cop": 1}}
        with mock.patch.object(m, "DAPTA_FLOW_WEBHOOK_URL", ""):
            r = self.c.post("/api/llamar?agente_id=11111111-2222-3333-4444-555555555555", json=cuerpo)
        self.assertEqual(r.status_code, 200, r.text)
        self.assertNotIn("agente_id", r.json()["payload_enviado"])

    def test_telefono_invalido(self):
        with mock.patch.object(m, "DAPTA_FLOW_WEBHOOK_URL", ""):
            self.assertEqual(self.llamar(telefono="1234567890").status_code, 400, "no es un móvil colombiano")


if __name__ == "__main__":
    unittest.main()
