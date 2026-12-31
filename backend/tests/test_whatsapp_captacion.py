"""Pruebas del WhatsApp que Camila manda al colgar.   Desde backend/:  python -m unittest tests.test_whatsapp_captacion -v"""

import os
import sys
import unittest
from datetime import datetime, timedelta
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from fastapi.testclient import TestClient  # noqa: E402

from api import app as m  # noqa: E402
from api import captacion as cap  # noqa: E402
from api import exclusiones  # noqa: E402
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


class TestFechaEnPalabras(unittest.TestCase):
    AHORA = datetime(2026, 12, 31, 11, 0, tzinfo=cap.TZ)

    def test_se_entiende(self):
        for t, esperado in {"martes 5 de enero de 2027, 3:00 p. m., por llamada": "2027-01-05T15:00:00-05:00",
                            "Miércoles 6 de enero a las 10 de la mañana": "2027-01-06T10:00:00-05:00",
                            "7 de enero de 2027 12:00 m.": "2027-01-07T12:00:00-05:00",
                            "viernes 8 de enero, 12:30 pm": "2027-01-08T12:30:00-05:00",
                            "2027-01-05 15:00": "2027-01-05T15:00:00-05:00"}.items():
            self.assertEqual(cap._inicio_cita(t, self.AHORA), esperado, t)

    def test_ante_la_duda_no_adivina(self):
        for t in ("lunes 5 de enero de 2027, 3:00 p. m.",        # el 5 es martes
                  "martes 5 de enero en la tarde", "martes 5 de enero a las 3", "martes a las 3 p. m.",
                  "martes 5 de enero entre las 3 p. m. y las 5 p. m.", "31 de febrero, 3:00 p. m.", "3:00 m.", "", None):
            self.assertIsNone(cap._inicio_cita(t, self.AHORA), t)


class TestTrasLaLlamada(unittest.TestCase):
    def setUp(self):
        cap._ALMACEN = cap.AlmacenMemoria()
        self.a = cap._ALMACEN
        exclusiones.configurar_almacen(exclusiones.AlmacenMemoria())      # la lista de exclusión es global: cada prueba, la suya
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
        exclusiones.configurar_almacen(None)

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


class TestCadenciaRecordatorios(unittest.TestCase):
    AHORA = datetime(2026, 11, 18, 12, 0, tzinfo=cap.TZ)

    def cal(self, inicio, ajustar=lambda t: t):
        return [(datetime.fromisoformat(r["cuando"]).strftime("%m-%d %H:%M"), r["plantilla"].replace("machea_demo_", ""))
                for r in seg.calcular_recordatorios(self.AHORA, inicio, ajustar)]

    def test_a_mas_de_10_dias_es_cada_10_y_luego_5_el_dia_antes_y_el_mismo_dia(self):
        inicio = datetime(2026, 12, 13, 16, 0, tzinfo=cap.TZ)                      # 25 días
        self.assertEqual(self.cal(inicio), [("11-28 10:00", "recordatorio_fecha"), ("12-08 10:00", "recordatorio_fecha"),
                                            ("12-12 10:00", "recordatorio_fecha"), ("12-13 13:00", "recordatorio")])

    def test_entre_5_y_10_dias_es_uno_a_los_5_dias(self):
        self.assertEqual(self.cal(datetime(2026, 11, 25, 16, 0, tzinfo=cap.TZ)),     # 7 días
                         [("11-20 10:00", "recordatorio_fecha"), ("11-24 10:00", "recordatorio_fecha"), ("11-25 13:00", "recordatorio")])

    def test_cerca_solo_el_dia_antes_y_el_mismo_dia(self):
        self.assertEqual(self.cal(datetime(2026, 11, 21, 15, 0, tzinfo=cap.TZ)),     # 3 días
                         [("11-20 10:00", "recordatorio_fecha"), ("11-21 12:00", "recordatorio")])

    def test_para_manana_solo_el_del_mismo_dia(self):
        self.assertEqual(self.cal(datetime(2026, 11, 19, 16, 0, tzinfo=cap.TZ)), [("11-19 13:00", "recordatorio")])

    def test_el_del_mismo_dia_nunca_antes_de_las_8(self):
        self.assertEqual(self.cal(datetime(2026, 11, 19, 8, 30, tzinfo=cap.TZ)), [])   # 8:00 queda a menos de 30 min de la cita

    def test_si_la_cita_es_en_menos_de_2_horas_no_hay_recordatorios(self):
        self.assertEqual(self.cal(datetime(2026, 11, 18, 13, 30, tzinfo=cap.TZ)), [])

    def test_respeta_el_horario_y_no_apila(self):
        inicio = datetime(2026, 11, 23, 10, 0, tzinfo=cap.TZ)                         # lunes 10:00; el «día antes» cae en domingo
        recs = seg.calcular_recordatorios(self.AHORA, inicio, cap.proxima_ventana)
        for r in recs:
            self.assertTrue(cap.ventana_permitida(datetime.fromisoformat(r["cuando"]))[0], r)
        self.assertEqual(len({r["cuando"] for r in recs}), len(recs))


class TestRecordatoriosEnLaCola(unittest.TestCase):
    def setUp(self):
        cap._ALMACEN = cap.AlmacenMemoria()
        self.a = cap._ALMACEN
        exclusiones.configurar_almacen(exclusiones.AlmacenMemoria())      # la lista de exclusión es global: cada prueba, la suya
        limites.reiniciar()
        seg._ENVIADAS.clear()
        self.env = mock.patch.dict(os.environ, ENV)
        self.env.start()
        self.enviar = mock.patch.object(seg, "enviar_b2b_en_segundo_plano")
        self.mock_enviar = self.enviar.start()
        self.hora = mock.patch.object(cap, "ventana_permitida", return_value=EN_HORARIO)
        self.hora.start()
        self.ahora = datetime.now(cap.TZ)

    def tearDown(self):
        self.env.stop(); self.enviar.stop(); self.hora.stop()
        cap._ALMACEN = None
        exclusiones.configurar_almacen(None)

    def con_cita(self, cuando_recordatorio, estado="demo_agendada", plantilla=seg.B2B_RECORDATORIO_FECHA):
        inicio = (self.ahora + timedelta(days=3)).replace(hour=16, minute=0, second=0, microsecond=0)
        return prospecto(self.a, estado=estado, calificacion={"whatsapp": {
            "demo_inicio": inicio.isoformat(),
            "recordatorios": [{"cuando": cuando_recordatorio.isoformat(), "plantilla": plantilla, "enviado": False}]}}), inicio

    def test_envia_el_recordatorio_que_ya_toca_y_no_lo_repite(self):
        p, inicio = self.con_cita(self.ahora - timedelta(minutes=10))
        self.assertEqual(cap.enviar_whatsapp_pendientes(), 1)
        pedido = self.mock_enviar.call_args[0][0]
        fecha, hora = seg.fecha_y_hora(inicio.isoformat())
        self.assertEqual((pedido["plantilla"], pedido["fecha"], pedido["hora"], pedido["nombre"], pedido["telefono"]),
                         (seg.B2B_RECORDATORIO_FECHA, fecha, hora, "Juan", "+573125923915"))
        self.assertTrue(self.a.obtener(p["id"])["calificacion"]["whatsapp"]["recordatorios"][0]["enviado"])
        self.assertEqual(cap.enviar_whatsapp_pendientes(), 0)

    def test_el_que_no_ha_llegado_a_su_hora_espera(self):
        self.con_cita(self.ahora + timedelta(hours=5))
        self.assertEqual(cap.enviar_whatsapp_pendientes(), 0)
        self.mock_enviar.assert_not_called()

    def test_si_se_atraso_mas_de_3_horas_ya_no_se_manda(self):
        p, _ = self.con_cita(self.ahora - timedelta(hours=5))
        self.assertEqual(cap.enviar_whatsapp_pendientes(), 0)
        self.mock_enviar.assert_not_called()
        r = self.a.obtener(p["id"])["calificacion"]["whatsapp"]["recordatorios"][0]
        self.assertTrue(r["enviado"] and r["vencido"])

    def test_si_la_cita_ya_no_esta_agendada_se_cancelan(self):
        p, _ = self.con_cita(self.ahora - timedelta(minutes=10), estado="calificado")
        self.assertEqual(cap.enviar_whatsapp_pendientes(), 0)
        self.mock_enviar.assert_not_called()
        self.assertTrue(self.a.obtener(p["id"])["calificacion"]["whatsapp"]["recordatorios"][0]["cancelado"])

    def test_a_quien_pidio_no_ser_contactado_no_se_le_escribe(self):
        self.con_cita(self.ahora - timedelta(minutes=10), estado="no_contactar")
        self.assertEqual(cap.enviar_whatsapp_pendientes(), 0)
        self.mock_enviar.assert_not_called()

    def test_fuera_de_horario_espera(self):
        self.con_cita(self.ahora - timedelta(minutes=10))
        with mock.patch.object(cap, "ventana_permitida", return_value=FUERA_DE_HORARIO):
            self.assertEqual(cap.enviar_whatsapp_pendientes(), 0)
        self.mock_enviar.assert_not_called()

    def test_al_agendar_la_demo_por_llamada_quedan_programados(self):
        p = prospecto(self.a)
        lejos = (self.ahora + timedelta(days=12)).strftime("%Y-%m-%d") + " 16:00"
        cap.procesar_resultado(llamada(p, demo_agendada=True, fecha_hora_demo=lejos, interes="alto"))
        wa = self.a.obtener(p["id"])["calificacion"]["whatsapp"]
        self.assertTrue(wa["demo_inicio"].startswith(lejos[:10]))
        self.assertGreaterEqual(len(wa["recordatorios"]), 3)               # 5 días antes, el día antes y el mismo día (cadencia de >10 días: +1)
        self.assertEqual(wa["enviadas"], [seg.B2B_DEMO_CONFIRMADA])
        self.assertIn("demo_agendada", {self.a.obtener(p["id"])["estado"]})

    def test_el_pedido_trae_el_contexto_para_camila_texto(self):
        p = prospecto(self.a)
        lejos = (self.ahora + timedelta(days=4)).strftime("%Y-%m-%d") + " 16:00"
        cap.procesar_resultado(llamada(p, demo_agendada=True, fecha_hora_demo=lejos, interes="alto", resumen_llamada="Reciben 300 leads al mes."))
        pedido = self.mock_enviar.call_args[0][0]
        self.assertEqual((pedido["demo_agendada"], pedido["nombre_contacto"], pedido["resumen"]), ("true", "Juan Pérez", "Reciben 300 leads al mes."))
        self.assertIn("a las 4:00 p. m.", pedido["fecha_hora_demo"])


class TestListaDeExclusion(unittest.TestCase):
    """El WhatsApp de Camila respeta la lista de exclusión de main (api/exclusiones.py) y la alimenta."""

    def setUp(self):
        cap._ALMACEN = cap.AlmacenMemoria()
        self.a = cap._ALMACEN
        exclusiones.configurar_almacen(exclusiones.AlmacenMemoria())      # la lista de exclusión es global: cada prueba, la suya
        self.excl = exclusiones.AlmacenMemoria()
        exclusiones.configurar_almacen(self.excl)
        limites.reiniciar(); seg._ENVIADAS.clear(); texto.RESULTADOS_TEXTO.clear()
        self.env = mock.patch.dict(os.environ, ENV); self.env.start()
        self.enviar = mock.patch.object(seg, "enviar_b2b_en_segundo_plano"); self.mock_enviar = self.enviar.start()
        self.hora = mock.patch.object(cap, "ventana_permitida", return_value=EN_HORARIO); self.hora.start()

    def tearDown(self):
        self.env.stop(); self.enviar.stop(); self.hora.stop()
        exclusiones.configurar_almacen(None); cap._ALMACEN = None

    def test_un_numero_excluido_no_recibe_nada(self):
        p = prospecto(self.a)
        exclusiones.excluir("+573125923915", "manuela", "pidio_no_ser_contactado")
        cap.procesar_resultado(llamada(p, "dial_no_answer", 0))
        self.mock_enviar.assert_not_called()

    def test_un_recordatorio_a_un_excluido_se_cancela(self):
        ahora = datetime.now(cap.TZ)
        inicio = (ahora + timedelta(days=3)).replace(hour=16, minute=0, second=0, microsecond=0)
        p = prospecto(self.a, estado="demo_agendada", calificacion={"whatsapp": {"demo_inicio": inicio.isoformat(), "recordatorios": [
            {"cuando": (ahora - timedelta(minutes=5)).isoformat(), "plantilla": seg.B2B_RECORDATORIO_FECHA, "enviado": False}]}})
        exclusiones.excluir("+573125923915", "whatsapp", "no_contactar")
        self.assertEqual(cap.enviar_whatsapp_pendientes(), 0)
        self.mock_enviar.assert_not_called()
        self.assertTrue(self.a.obtener(p["id"])["calificacion"]["whatsapp"]["recordatorios"][0]["cancelado"])

    def test_baja_por_whatsapp_entra_a_la_lista_de_exclusion(self):
        prospecto(self.a)
        c = TestClient(m.app)
        with mock.patch.dict(os.environ, {"TEXTO_WEBHOOK_SECRET": SECRETO_TEXTO}):
            c.post(f"/webhooks/dapta/texto?k={SECRETO_TEXTO}&agente=camila",
                   json={"conversation_id": "z", "variable_snapshots": {"telefono": "3125923915", "no_contactar": "true"}})
        self.assertTrue(exclusiones.excluido("+573125923915"))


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
        exclusiones.configurar_almacen(exclusiones.AlmacenMemoria())      # la lista de exclusión es global: cada prueba, la suya
        texto.RESULTADOS_TEXTO.clear()
        self.c = TestClient(m.app)

    def tearDown(self):
        cap._ALMACEN = None
        exclusiones.configurar_almacen(None)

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

    def test_no_es_prospecto_ni_empresa_del_sector_no_pasa_nada(self):
        for v in ({"interes": "alto"}, {"tipo_empresa": "otro", "interes": "bajo"}, {"tipo_empresa": "otro", "demo_agendada": "true"}):
            self.assertEqual(self.enviar(v).json(), {"status": "ok"})
        self.assertEqual(self.a.listar(), [])

    def test_quien_escribe_primero_y_es_del_sector_entra_con_su_cita(self):
        r = self.enviar({"telefono": "", "phone_number": "573125923915", "nombre_contacto": "Ana", "empresa": "Constructora Prueba",
                         "tipo_empresa": "constructora", "leads_mes": "400 al mes", "interes": "medio", "demo_agendada": "true",
                         "fecha_hora_demo": "martes 5 de enero de 2027, 3:00 p. m., por llamada", "resumen": "Quiere ver la demo."})
        self.assertEqual(r.json()["prospecto"], "demo_agendada")
        (p,), (c,) = self.a.listar(), self.a.listar_citas()
        self.assertEqual((p["telefono"], p["empresa"], p["origen"], p["estado"], p["calificacion"]["canal_entrada"]),
                         ("3125923915", "Constructora Prueba", "manual", "demo_agendada", "whatsapp"))
        self.assertIn("Quiere ver la demo.", p["notas"])
        self.assertEqual((c["inicio"], c["notas"]), ("2027-01-05T15:00:00-05:00", "Quiere ver la demo."))

    def test_con_el_numero_oculto_vale_el_que_dicto_la_persona(self):
        self.enviar({"telefono": "312 592 3915", "phone_number": "CO.1489797319455348", "tipo_empresa": "inmobiliaria", "empresa": "Prueba"})
        self.enviar({"telefono": "no lo dijo", "phone_number": "573001234567", "tipo_empresa": "inmobiliaria", "empresa": "Otra"}, conv="conv-2")
        self.enviar({"telefono": "", "phone_number": "CO.1489797319455348", "tipo_empresa": "inmobiliaria"}, conv="conv-3")
        self.assertEqual({p["telefono"] for p in self.a.listar()}, {"3125923915", "3001234567"})

    def test_sin_nombre_de_empresa_tambien_entra(self):
        self.enviar({"tipo_empresa": "inmobiliaria", "nombre_contacto": "Ana"})
        self.assertEqual([p["empresa"] for p in self.a.listar()], ["Ana (WhatsApp)"])

    def test_la_misma_cita_en_utc_no_se_duplica(self):
        p = prospecto(self.a)
        self.a.crear_cita({"prospecto_id": p["id"], "tipo": "demo", "inicio": "2027-01-05T20:00:00+00:00"})      # así la devuelve la base
        self.enviar({"demo_agendada": "true", "fecha_hora_demo": "2027-01-05 15:00"})
        self.assertEqual(len(self.a.listar_citas()), 1)

    def test_la_baja_de_un_desconocido_entra_a_la_lista_de_exclusion(self):
        self.assertEqual(self.enviar({"no_contactar": "true"}).json()["prospecto"], "no_contactar")
        self.assertTrue(exclusiones.excluido("+573125923915"))
        self.assertEqual(self.a.listar(), [])

    def test_una_plantilla_sin_respuesta_no_califica(self):
        p = prospecto(self.a)
        with mock.patch.dict(os.environ, {"TEXTO_WEBHOOK_SECRET": SECRETO_TEXTO}):
            self.c.post(f"/webhooks/dapta/texto?k={SECRETO_TEXTO}&agente=camila",
                        json={"conversation_id": "x", "success": False, "success_reason": "unanswered", "close_reason": "unanswered",
                              "variable_snapshots": {"telefono": "3125923915"}})
        self.assertEqual(self.a.obtener(p["id"])["estado"], "nuevo")

    def test_manuela_no_toca_prospectos(self):
        p = prospecto(self.a)
        with mock.patch.dict(os.environ, {"TEXTO_WEBHOOK_SECRET": SECRETO_TEXTO}):
            r = self.c.post(f"/webhooks/dapta/texto?k={SECRETO_TEXTO}&agente=manuela",
                            json={"conversation_id": "c", "variable_snapshots": {"telefono": "3125923915", "no_contactar": "true"}})
        self.assertNotIn("prospecto", r.json())
        self.assertEqual(self.a.obtener(p["id"])["estado"], "nuevo")


if __name__ == "__main__":
    unittest.main()
