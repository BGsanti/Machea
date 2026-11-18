"""Pruebas del WhatsApp que Camila manda al colgar.   Desde backend/:  python -m unittest tests.test_whatsapp_captacion -v"""

import os
import sys
import unittest
from datetime import datetime
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from fastapi.testclient import TestClient  # noqa: E402

from api import app as m  # noqa: E402
from api import captacion as cap  # noqa: E402
from api import seguimiento as seg  # noqa: E402
from api import texto  # noqa: E402
from api.limites import limites  # noqa: E402

ENV = {"CAPTACION_WHATSAPP": "true", "DAPTA_WHATSAPP_CAMILA_FLOW_URL": "https://flow.invalid/wa", "CAPTACION_WHATSAPP_FRIO": ""}
SECRETO_TEXTO = "secreto-webhook-texto-1234567890"
EN_HORARIO = (True, "")
FUERA_DE_HORARIO = (False, "domingo")


def prospecto(almacen, origen="demo_web", **extra):
    p, _ = almacen.crear_o_traer({"empresa": "Inmobiliaria Prueba", "telefono": "3125923915", "origen": origen,
                                  "contacto_nombre": "Juan Pérez", **extra})
    return p


def llamada(p, razon="agent_hangup", dur=120000, call_id="c1", **datos):
    return {"call_id": call_id, "to_number": "+573125923915", "disconnection_reason": razon, "duration_ms": dur,
            "dynamic_variables": {"prospecto_id": p["id"]},
            "call_analysis": {"call_summary": "Resumen.", "in_voicemail": False, "custom_analysis_data": datos}}


class TestReglas(unittest.TestCase):
    def test_fecha_y_hora(self):
        self.assertEqual(seg.fecha_y_hora("2026-11-24T16:00:00-05:00"), ("martes 24 de noviembre", "4:00 p. m."))
        self.assertEqual(seg.fecha_y_hora("2026-11-21T08:30:00-05:00"), ("sábado 21 de noviembre", "8:30 a. m."))
        self.assertEqual(seg.fecha_y_hora("2026-11-21T12:00:00-05:00")[1], "12:00 p. m.")
        self.assertEqual(seg.fecha_y_hora(None), (None, None))
        self.assertEqual(seg.fecha_y_hora("martes en la tarde"), (None, None))

    def test_plantilla_segun_el_caso(self):
        web = {"origen": "demo_web", "estado": "calificado"}
        iso = "2026-11-24T16:00:00-05:00"
        self.assertEqual(seg.plantilla_b2b(web, {}, demo=True, no_contactar=False, inicio_iso=iso), seg.B2B_DEMO_CONFIRMADA)
        # Quedó solo una franja (sin hora exacta): se le pide la hora.
        self.assertEqual(seg.plantilla_b2b(web, {}, demo=True, no_contactar=False, inicio_iso=None), seg.B2B_DEMO_PENDIENTE)
        self.assertEqual(seg.plantilla_b2b(web, {}, demo=False, no_contactar=False, inicio_iso=None), seg.B2B_DEMO_PENDIENTE)

    def test_nunca_a_quien_no_debe(self):
        web = {"origen": "demo_web", "estado": "calificado"}
        p = lambda **d: seg.plantilla_b2b(web, d, demo=False, no_contactar=False, inicio_iso=None)  # noqa: E731
        self.assertIsNone(seg.plantilla_b2b(web, {}, demo=False, no_contactar=True, inicio_iso=None))
        self.assertIsNone(seg.plantilla_b2b({**web, "estado": "no_contactar"}, {}, demo=False, no_contactar=False, inicio_iso=None))
        self.assertIsNone(p(motivo_no_demo="numero_equivocado"))
        self.assertIsNone(p(motivo_no_demo="no_interesado"))
        self.assertIsNone(p(interes="bajo"))

    def test_lista_fria_apagada_salvo_que_se_encienda(self):
        frio = {"origen": "lista_frio", "estado": "en_cola"}
        with mock.patch.dict(os.environ, {"CAPTACION_WHATSAPP_FRIO": ""}):
            self.assertIsNone(seg.plantilla_b2b(frio, {}, demo=False, no_contactar=False, inicio_iso=None))
        with mock.patch.dict(os.environ, {"CAPTACION_WHATSAPP_FRIO": "true"}):
            self.assertEqual(seg.plantilla_b2b(frio, {}, demo=False, no_contactar=False, inicio_iso=None), seg.B2B_CAPTACION_INICIAL)

    def test_apagado_por_defecto(self):
        with mock.patch.dict(os.environ, {"CAPTACION_WHATSAPP": "", "DAPTA_WHATSAPP_CAMILA_FLOW_URL": ""}):
            self.assertFalse(seg.b2b_activo())
        with mock.patch.dict(os.environ, {"CAPTACION_WHATSAPP": "true", "DAPTA_WHATSAPP_CAMILA_FLOW_URL": ""}):
            self.assertFalse(seg.b2b_activo())           # sin flow no hay a dónde mandarlo
        with mock.patch.dict(os.environ, ENV):
            self.assertTrue(seg.b2b_activo())


class TestTrasLaLlamada(unittest.TestCase):
    def setUp(self):
        cap._ALMACEN = cap.AlmacenMemoria()
        self.a = cap._ALMACEN
        limites.reiniciar()
        seg._ENVIADAS.clear()
        self.env = mock.patch.dict(os.environ, ENV)
        self.env.start()
        self.enviar = mock.patch.object(seg, "enviar_b2b_en_segundo_plano")
        self.mock_enviar = self.enviar.start()
        self.hora = mock.patch.object(cap, "ventana_permitida", return_value=EN_HORARIO)
        self.hora.start()

    def tearDown(self):
        self.env.stop(); self.enviar.stop(); self.hora.stop()
        cap._ALMACEN = None

    def test_no_contesto_manda_demo_pendiente(self):
        p = prospecto(self.a)
        r = cap.procesar_resultado(llamada(p, "dial_no_answer", 0))
        self.assertEqual(r["status"], "ok")
        self.mock_enviar.assert_called_once()
        pedido = self.mock_enviar.call_args[0][0]
        self.assertEqual((pedido["plantilla"], pedido["nombre"], pedido["empresa"], pedido["telefono"], pedido["agente"]),
                         (seg.B2B_DEMO_PENDIENTE, "Juan", "Inmobiliaria Prueba", "+573125923915", "camila"))
        self.assertEqual(self.a.obtener(p["id"])["calificacion"]["whatsapp"]["enviadas"], [seg.B2B_DEMO_PENDIENTE])

    def test_llamada_corta_con_interes_bajo_inventado_no_descarta_al_lead(self):
        """La llamada real de 15 s: el audio no se reconoció, el análisis puso «interés bajo» y el lead quedaba perdido."""
        p = prospecto(self.a)
        r = cap.procesar_resultado(llamada(p, "user_hangup", 15470, interes="bajo",
                                           motivo_no_demo="La llamada terminó antes de que el usuario respondiera."))
        self.assertEqual(r["estado"], "en_cola")                       # se reintenta, no queda como «no interesado»
        self.mock_enviar.assert_called_once()
        self.assertEqual(self.mock_enviar.call_args[0][0]["plantilla"], seg.B2B_DEMO_PENDIENTE)

    def test_conversacion_real_con_interes_bajo_si_descarta(self):
        p = prospecto(self.a)
        r = cap.procesar_resultado(llamada(p, "user_hangup", 95000, interes="bajo", motivo_no_demo="no_interesado"))
        self.assertEqual(r["estado"], "no_interesado")
        self.mock_enviar.assert_not_called()

    def test_demo_agendada_manda_confirmacion_con_fecha_y_hora(self):
        p = prospecto(self.a)
        cap.procesar_resultado(llamada(p, demo_agendada=True, fecha_hora_demo="2026-11-24 16:00", interes="alto"))
        pedido = self.mock_enviar.call_args[0][0]
        self.assertEqual((pedido["plantilla"], pedido["fecha"], pedido["hora"]),
                         (seg.B2B_DEMO_CONFIRMADA, "martes 24 de noviembre", "4:00 p. m."))

    def test_pidio_no_ser_contactado_no_escribe(self):
        p = prospecto(self.a)
        cap.procesar_resultado(llamada(p, no_contactar=True))
        self.mock_enviar.assert_not_called()

    def test_no_repite_la_misma_plantilla(self):
        p = prospecto(self.a)
        cap.procesar_resultado(llamada(p, "dial_no_answer", 0, call_id="c1"))
        cap.procesar_resultado(llamada(p, "dial_no_answer", 0, call_id="c2"))
        self.assertEqual(self.mock_enviar.call_count, 1)

    def test_apagado_no_hace_nada(self):
        p = prospecto(self.a)
        with mock.patch.dict(os.environ, {"CAPTACION_WHATSAPP": ""}):
            cap.procesar_resultado(llamada(p, "dial_no_answer", 0))
        self.mock_enviar.assert_not_called()
        self.assertNotIn("whatsapp", self.a.obtener(p["id"])["calificacion"])

    def test_un_fallo_no_rompe_el_webhook(self):
        p = prospecto(self.a)
        with mock.patch.object(seg, "preparar_b2b", side_effect=RuntimeError("boom")):
            r = cap.procesar_resultado(llamada(p, "dial_no_answer", 0))
        self.assertEqual(r["status"], "ok")

    def test_fuera_de_horario_queda_pendiente_y_la_cola_lo_envia(self):
        p = prospecto(self.a)
        with mock.patch.object(cap, "ventana_permitida", return_value=FUERA_DE_HORARIO):
            cap.procesar_resultado(llamada(p, "dial_no_answer", 0))
        self.mock_enviar.assert_not_called()
        wa = self.a.obtener(p["id"])["calificacion"]["whatsapp"]
        self.assertEqual(wa["pendiente"]["plantilla"], seg.B2B_DEMO_PENDIENTE)
        self.assertNotIn("enviadas", wa)
        # Abre el horario: la cola lo manda y lo marca como enviado.
        self.assertEqual(cap.enviar_whatsapp_pendientes(), 1)
        self.mock_enviar.assert_called_once()
        wa = self.a.obtener(p["id"])["calificacion"]["whatsapp"]
        self.assertNotIn("pendiente", wa)
        self.assertEqual(wa["enviadas"], [seg.B2B_DEMO_PENDIENTE])
        self.assertEqual(cap.enviar_whatsapp_pendientes(), 0)

    def test_si_pidio_no_ser_contactado_mientras_esperaba_no_se_envia(self):
        p = prospecto(self.a)
        with mock.patch.object(cap, "ventana_permitida", return_value=FUERA_DE_HORARIO):
            cap.procesar_resultado(llamada(p, "dial_no_answer", 0))
        self.a.actualizar(p["id"], estado="no_contactar")
        self.assertEqual(cap.enviar_whatsapp_pendientes(), 0)
        self.mock_enviar.assert_not_called()
        self.assertNotIn("pendiente", self.a.obtener(p["id"])["calificacion"]["whatsapp"])

    def test_la_cola_informa_cuantos_whatsapp_envio(self):
        with mock.patch.object(cap, "enviar_whatsapp_pendientes", return_value=2):
            r = cap.procesar_cola(0)
        self.assertEqual(r["whatsapp_enviados"], 2)


class TestEnviar(unittest.TestCase):
    def test_enviar_hace_post_al_flow(self):
        pedido = {"plantilla": "machea_demo_pendiente", "telefono": "+573125923915"}
        with mock.patch.dict(os.environ, ENV), mock.patch("httpx.Client") as cliente:
            cliente.return_value.__enter__.return_value.post.return_value.raise_for_status.return_value = None
            self.assertTrue(seg.enviar_b2b(pedido))
            cliente.return_value.__enter__.return_value.post.assert_called_once_with("https://flow.invalid/wa", json=pedido)

    def test_si_dapta_falla_devuelve_falso_sin_romper(self):
        with mock.patch.dict(os.environ, ENV), mock.patch("httpx.Client", side_effect=RuntimeError("caído")):
            self.assertFalse(seg.enviar_b2b({"plantilla": "x", "telefono": "+573125923915"}))


class TestRespuestaPorWhatsApp(unittest.TestCase):
    """Lo que Camila Texto habla con la persona vuelve al prospecto."""

    def setUp(self):
        cap._ALMACEN = cap.AlmacenMemoria()
        self.a = cap._ALMACEN
        texto.RESULTADOS_TEXTO.clear()
        self.c = TestClient(m.app)

    def tearDown(self):
        cap._ALMACEN = None

    def enviar(self, variables, conv="conv-1"):
        cuerpo = {"conversation_id": conv, "success": True, "variable_snapshots": {"telefono": "3125923915", **variables}}
        with mock.patch.dict(os.environ, {"TEXTO_WEBHOOK_SECRET": SECRETO_TEXTO}):
            return self.c.post(f"/webhooks/dapta/texto?k={SECRETO_TEXTO}&agente=camila", json=cuerpo)

    def test_califica_al_prospecto(self):
        p = prospecto(self.a)
        r = self.enviar({"leads_mes": "300", "es_decisor": "si", "interes": "alto", "crm_actual": "Excel", "tipo_empresa": "constructora"})
        self.assertEqual(r.json(), {"status": "ok", "prospecto": "calificado"})
        n = self.a.obtener(p["id"])
        self.assertEqual((n["estado"], n["tipo_empresa"], n["calificacion"]["leads_mes"], n["calificacion"]["crm_actual"]),
                         ("calificado", "constructora", "300", "Excel"))
        self.assertGreater(n["puntos"], 0)

    def test_demo_agendada_crea_la_cita(self):
        p = prospecto(self.a)
        r = self.enviar({"demo_agendada": "true", "fecha_hora_demo": "2026-11-24 16:00", "interes": "alto"})
        self.assertEqual(r.json()["prospecto"], "demo_agendada")
        self.assertEqual(self.a.obtener(p["id"])["estado"], "demo_agendada")
        citas = self.a.listar_citas()
        self.assertEqual((len(citas), citas[0]["canal"], citas[0]["tipo"], citas[0]["estado"]), (1, "whatsapp", "demo", "confirmada"))
        self.enviar({"demo_agendada": "true", "fecha_hora_demo": "2026-11-24 16:00"}, conv="conv-2")   # no duplica la cita
        self.assertEqual(len(self.a.listar_citas()), 1)

    def test_baja_marca_no_contactar_y_cancela_lo_pendiente(self):
        p = prospecto(self.a, calificacion={"whatsapp": {"pendiente": {"plantilla": "machea_demo_pendiente"}}})
        r = self.enviar({"no_contactar": "true"})
        self.assertEqual(r.json()["prospecto"], "no_contactar")
        n = self.a.obtener(p["id"])
        self.assertEqual((n["estado"], n["score"]), ("no_contactar", "X"))
        self.assertNotIn("pendiente", n["calificacion"]["whatsapp"])

    def test_no_es_prospecto_conocido_no_pasa_nada(self):
        r = self.enviar({"interes": "alto"})
        self.assertEqual(r.json(), {"status": "ok"})

    def test_manuela_no_toca_prospectos(self):
        p = prospecto(self.a)
        with mock.patch.dict(os.environ, {"TEXTO_WEBHOOK_SECRET": SECRETO_TEXTO}):
            r = self.c.post(f"/webhooks/dapta/texto?k={SECRETO_TEXTO}&agente=manuela",
                            json={"conversation_id": "c", "variable_snapshots": {"telefono": "3125923915", "no_contactar": "true"}})
        self.assertNotIn("prospecto", r.json())
        self.assertEqual(self.a.obtener(p["id"])["estado"], "nuevo")


if __name__ == "__main__":
    unittest.main()
