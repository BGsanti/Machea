"""Leads fríos que el CRM pasa a la cola de Camila.   Desde backend/:  python -m unittest tests.test_reactivar -v"""

import os
import sys
import unittest
from datetime import datetime, timedelta, timezone
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from fastapi.testclient import TestClient  # noqa: E402

from api import app as m  # noqa: E402
from api import captacion as cap  # noqa: E402
from api import exclusiones  # noqa: E402
from api import seguimiento  # noqa: E402
from api.limites import limites  # noqa: E402

SERVICIO = "secreto-de-servicio-de-pruebas-1234567890"
CLAVE = "clave-de-pruebas-captacion-1234567890"


def lead(ref="a", telefono="3118614073", **extra):
    return {"ref": ref, "telefono": telefono, "empresa": "Inmobiliaria Norte", **extra}


class Base(unittest.TestCase):
    def setUp(self):
        cap._ALMACEN = cap.AlmacenMemoria()
        exclusiones.configurar_almacen(exclusiones.AlmacenMemoria())
        self.env = mock.patch.dict(os.environ, {"MACHEA_SERVICIO_SECRETO": SERVICIO, "CAPTACION_REACTIVAR": "true",
                                                "CAPTACION_API_KEY": CLAVE, "CAPTACION_LLAMADAS_DIA": "1000",
                                                "DAPTA_CAPTACION_FLOW_URL": "https://dapta.example/flow"}, clear=False)
        self.env.start()
        # El turno es «ya»: hay días (31 de diciembre, festivos) en que Camila no llama y la prueba no debe depender de eso.
        self.reloj = mock.patch.object(cap, "proxima_ventana", side_effect=lambda a=None: a or datetime.now(cap.TZ))
        self.reloj.start()
        for k in ("CAPTACION_LISTA_FRIA", "CAPTACION_LLAMAR_DEMOS", "SUPABASE_SERVICE_KEY"):
            os.environ.pop(k, None)
        self.c = TestClient(m.app, raise_server_exceptions=False)

    def tearDown(self):
        self.reloj.stop()
        self.env.stop()
        cap._ALMACEN = None
        exclusiones.configurar_almacen(None)

    def pedir(self, *leads, secreto=SERVICIO):
        return self.c.post("/api/servicio/reactivar", headers={"x-machea-servicio": secreto},
                           json={"leads": list(leads), "autorizado_por": "Dueña", "autorizado_en": "2027-01-12"})

    def estados(self, *leads):
        r = self.pedir(*leads)
        self.assertEqual(r.status_code, 200, r.text)
        return [x["estado"] for x in r.json()["resultados"]]

    def cola(self):
        with mock.patch.object(cap, "ventana_permitida", return_value=(True, "ok")), \
             mock.patch.object(cap, "_disparar_flow", return_value="enviado") as disparo:
            r = self.c.post("/api/captacion/cola", headers={"x-captacion-key": CLAVE}).json()
        return r, disparo

    def prospecto(self, telefono="3118614073"):
        return cap.almacen().por_telefono(telefono)


class TestReactivar(Base):
    def test_sin_el_secreto_no_entra_nadie(self):
        self.assertEqual(self.pedir(lead(), secreto="otro").status_code, 401)
        self.assertEqual(cap.almacen().listar(), [])

    def test_apagado_en_el_servidor_no_encola(self):
        with mock.patch.dict(os.environ, {"CAPTACION_REACTIVAR": ""}):
            r = self.pedir(lead()).json()
        self.assertEqual(r, {"activo": False, "resultados": []})
        self.assertEqual(cap.almacen().listar(), [])

    def test_un_lead_frio_entra_a_la_cola_con_la_autorizacion_anotada(self):
        self.assertEqual(self.estados(lead()), ["en_cola"])
        p = self.prospecto()
        self.assertEqual((p["estado"], p["origen"]), ("en_cola", "manual"))
        self.assertEqual(p["calificacion"]["reactivacion"]["autorizado_por"], "Dueña")

    def test_quien_pidio_la_demo_lo_recuerda_al_llamar(self):
        self.estados(lead(pidio_demo=True))
        self.assertEqual(self.prospecto()["origen"], "demo_web")

    def test_no_se_vuelve_a_llamar_a_quien_dijo_que_no(self):
        exclusiones.excluir("+573110000001", "camila", "no_contactar")
        a = cap.almacen()
        a.crear_o_traer({"empresa": "No", "telefono": "3110000002", "origen": "lista_frio", "estado": "no_interesado"})
        a.crear_o_traer({"empresa": "Demo", "telefono": "3110000003", "origen": "demo_web", "estado": "demo_agendada"})
        a.crear_o_traer({"empresa": "Basta", "telefono": "3110000004", "origen": "lista_frio", "estado": "no_contactar"})
        r = self.estados(lead("1", "3110000001"), lead("2", "3110000002"), lead("3", "3110000003"),
                         lead("4", "3110000004"), lead("5", "12"))
        self.assertEqual(r, ["excluido", "ya_hablo", "ya_hablo", "excluido", "invalido"])
        self.assertEqual([p["estado"] for p in a.listar() if p["estado"] == "en_cola"], [])

    def test_no_insiste_si_se_le_llamo_hace_poco_y_reinicia_los_intentos_si_fue_hace_mucho(self):
        a = cap.almacen()
        ayer = (datetime.now(timezone.utc) - timedelta(days=1)).isoformat()
        hace_meses = (datetime.now(timezone.utc) - timedelta(days=120)).isoformat()
        a.crear_o_traer({"empresa": "Ayer", "telefono": "3110000005", "origen": "lista_frio", "estado": "contactado", "ultimo_intento": ayer})
        a.crear_o_traer({"empresa": "Meses", "telefono": "3110000006", "origen": "lista_frio", "estado": "sin_respuesta",
                         "ultimo_intento": hace_meses, "intentos": 3, "calificacion": {"leads_mes": 40}})
        self.assertEqual(self.estados(lead("1", "3110000005"), lead("2", "3110000006")), ["reciente", "en_cola"])
        p = self.prospecto("3110000006")
        self.assertEqual((p["intentos"], p["estado"], p["calificacion"]["leads_mes"]), (0, "en_cola", 40))

    def test_la_cola_solo_los_llama_con_el_interruptor_de_reactivar(self):
        self.estados(lead("1", "3190020031"), lead("2", "3190020032", pidio_demo=True))
        with mock.patch.dict(os.environ, {"CAPTACION_REACTIVAR": "", "CAPTACION_LISTA_FRIA": "true", "CAPTACION_LLAMAR_DEMOS": "true"}):
            r, disparo = self.cola()
        disparo.assert_not_called()
        r, disparo = self.cola()                    # lista fría y demos apagadas: los llama por ser reactivación
        self.assertEqual((r["llamados"], disparo.call_count), (2, 2))

    def test_el_maximo_de_intentos_vale_aunque_haya_pedido_la_demo(self):
        self.estados(lead(telefono="3190020033", pidio_demo=True))
        p = self.prospecto("3190020033")
        cap.almacen().actualizar(p["id"], intentos=cap.MAX_INTENTOS)
        r, disparo = self.cola()
        disparo.assert_not_called()

    def test_despues_de_hablar_deja_de_ser_una_reactivacion(self):
        self.estados(lead())
        p = self.prospecto()
        cap.procesar_resultado({"data": {"call_id": "c1", "duration_ms": 90_000, "dynamic_variables": {"prospecto_id": p["id"]},
                                         "call_analysis": {"custom_analysis_data": {"interes": "medio"}}}})
        p = self.prospecto()
        self.assertEqual(p["estado"], "calificado")
        self.assertNotIn("reactivacion", p["calificacion"])


class TestWhatsApp(Base):
    """La regla copiada de las secuencias de Dapta: WhatsApp a quien la llamada NO alcanzó; a quien sí habló, no."""

    def setUp(self):
        super().setUp()
        self.wa = mock.patch.dict(os.environ, {"CAPTACION_WHATSAPP": "true", "DAPTA_WHATSAPP_CAMILA_FLOW_URL": "https://flow.invalid/wa"})
        self.wa.start()
        self.horario = mock.patch.object(cap, "ventana_permitida", return_value=(True, "ok"))
        self.horario.start()
        self.envio = mock.patch.object(seguimiento, "enviar_b2b_en_segundo_plano")
        self.enviado = self.envio.start()
        limites.reiniciar()

    def tearDown(self):
        self.envio.stop()
        self.horario.stop()
        self.wa.stop()
        super().tearDown()

    def encolar(self, desde=None, **extra):
        r = self.c.post("/api/servicio/reactivar", headers={"x-machea-servicio": SERVICIO},
                        json={"leads": [lead(telefono="3190020051", nombre="Ana Ruiz", **extra)], "autorizado_por": "Dueña",
                              "autorizado_en": "2027-01-12", "whatsapp_tras_intento": desde})
        self.assertEqual(r.status_code, 200, r.text)

    def colgar(self, intento, call_id, razon="dial_no_answer", dur=0, **datos):
        p = self.prospecto("3190020051")
        cap.almacen().actualizar(p["id"], intentos=intento, estado="llamando")
        cap.procesar_resultado({"data": {"call_id": call_id, "duration_ms": dur, "disconnection_reason": razon,
                                         "dynamic_variables": {"prospecto_id": p["id"]},
                                         "call_analysis": {"custom_analysis_data": datos}}})
        return [c.args[0]["plantilla"] for c in self.enviado.call_args_list]

    def test_por_defecto_escribe_al_no_contestar_el_ultimo_intento(self):
        self.encolar(desde=3)
        self.assertEqual(self.colgar(1, "w1"), [])
        self.assertEqual(self.colgar(2, "w2"), [])
        self.assertEqual(self.colgar(3, "w3"), ["machea_reactivacion"])

    def test_puede_escribir_desde_el_primer_intento_y_una_sola_vez(self):
        self.encolar(desde=1)
        self.assertEqual(self.colgar(1, "w4"), ["machea_reactivacion"])
        self.assertEqual(self.colgar(2, "w5"), ["machea_reactivacion"])

    def test_a_quien_si_hablo_no_se_le_escribe(self):
        self.encolar(desde=1)
        self.assertEqual(self.colgar(1, "w6", razon="agent_hangup", dur=90_000, interes="medio"), [])

    def test_si_quedo_la_demo_se_le_confirma(self):
        self.encolar(desde=3)
        hechas = self.colgar(1, "w7", razon="agent_hangup", dur=90_000, demo_agendada=True, fecha_hora_demo="2027-01-19T16:00:00-05:00")
        self.assertEqual(hechas, ["machea_demo_confirmada"])

    def test_sin_pedirlo_no_se_escribe_ni_a_quien_pidio_la_demo(self):
        self.encolar(desde=None, pidio_demo=True)
        self.assertEqual(self.colgar(3, "w8"), [])


if __name__ == "__main__":
    unittest.main()
