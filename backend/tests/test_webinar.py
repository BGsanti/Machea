"""Pruebas de la inscripción al webinar.   Desde backend/:  python -m unittest tests.test_webinar -v"""

import json
import os
import pathlib
import re
import sys
import unittest
from datetime import timedelta
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from fastapi.testclient import TestClient  # noqa: E402

from api import app as m  # noqa: E402
from api import webinar as w  # noqa: E402
from api.limites import limites  # noqa: E402

BUENA = {"nombre": "Laura Pérez", "empresa": "Constructora Ejemplo", "sector": "constructora", "correo": "Laura@Ejemplo.com", "telefono": "311 861 4073",
         "acepto": True, "acepta_contacto": True, "origen": {"utm_source": "ig"}}


class Base(unittest.TestCase):
    def setUp(self):
        w._MEMORIA.filas.clear()
        limites.reiniciar()
        self.enviados = []
        for p in (mock.patch.object(w.correo, "enviar", self.enviados.append), mock.patch.object(w.correo, "configurado", lambda: True)):
            p.start()
            self.addCleanup(p.stop)
        self.c = TestClient(m.app)

    def post(self, **k):
        return self.c.post("/api/webinar/inscripcion", json={**BUENA, **k})


class Inscripcion(Base):
    def test_guarda_y_confirma(self):
        r = self.post()
        self.assertEqual((r.status_code, r.json()), (200, {"status": "inscrito", "correo": True}))
        f = w._MEMORIA.listar(w.EDICION)[0]
        self.assertEqual((f["correo"], f["telefono"], f["sector"]), ("laura@ejemplo.com", "3118614073", "constructora"))
        self.assertIn("miércoles 20 de enero, 10:00 a. m.", self.enviados[0]["text"])

    def test_repetido_no_duplica(self):
        self.post()
        self.assertEqual(self.post(quiere="piloto").json()["status"], "actualizado")
        self.assertEqual(len(w._MEMORIA.filas), 1)
        self.assertEqual([x["to"] for x in self.enviados], ["laura@ejemplo.com", "laura@ejemplo.com", "equipo@machea.co"])

    def test_rechazos(self):
        for malo in ({"acepto": False}, {"correo": "laura@ejemplo"}, {"correo": "a@b.co,c@d.co"}, {"telefono": "6013905331"}, {"nombre": "<>  "}):
            self.assertEqual(self.post(**malo).status_code, 400, malo)
        self.assertEqual(self.post(website="spam").status_code, 200)
        self.assertEqual((w._MEMORIA.filas, self.enviados), ({}, []))

    def test_html_escapado_y_tope(self):
        self.post(empresa="A & <b>B</b>", quiere="piloto")
        self.assertNotIn("<b>B", self.enviados[0]["html"])
        self.assertEqual([self.post().status_code for _ in range(4)], [200, 200, 200, 429])

    def test_sin_almacen_en_produccion_503(self):
        with mock.patch.dict(os.environ, {"RENDER_SERVICE_NAME": "x"}):
            self.assertEqual(self.post().status_code, 503)

    def test_falla_al_guardar_503_sin_correo(self):
        with mock.patch.object(w._MEMORIA, "guardar", side_effect=RuntimeError("no existe la tabla")):
            self.assertEqual(self.post().status_code, 503)
        self.assertEqual(self.enviados, [])

    def test_privado(self):
        self.assertIn(self.c.get("/api/webinar/resumen").status_code, (401, 403, 404))
        self.assertIn(self.c.post("/api/webinar/cola").status_code, (401, 403, 404))


class Recordatorios(Base):
    def inscribir(self, antes=timedelta(days=5), **k):
        self.post(**k)
        f = w._MEMORIA.traer(w.EDICION, k.get("correo", "laura@ejemplo.com"))
        f["creado_en"] = (w.DIAS[0] - antes).isoformat()
        self.enviados.clear()

    def test_cada_aviso_una_vez(self):
        self.inscribir()
        t = [w.DIAS[0] - timedelta(days=3), w.DIAS[0] - timedelta(hours=23), w.DIAS[0] - timedelta(minutes=50), w.DIAS[1] - timedelta(minutes=50), w.DIAS[1] + timedelta(hours=5)]
        self.assertEqual([w.procesar(x)["enviados"] for x in t], [0, 1, 1, 1, 1])
        self.assertEqual([w.procesar(x)["enviados"] for x in t], [0] * 5)
        self.assertIn("quiero=piloto", self.enviados[-1]["text"])

    def test_quien_no_debe_recibir(self):
        self.inscribir(acepta_contacto=False)
        self.assertEqual(w.procesar(w.DIAS[1] + timedelta(hours=5))["enviados"], 0)          # sin autorización comercial
        w._MEMORIA.traer(w.EDICION, "laura@ejemplo.com")["baja"] = True
        self.assertEqual(w.procesar(w.DIAS[0] - timedelta(minutes=50))["enviados"], 0)
        w._MEMORIA.filas.clear()
        self.inscribir(antes=timedelta(hours=20))
        self.assertEqual(w.procesar(w.DIAS[0] - timedelta(hours=19))["enviados"], 0)         # recién inscrito

    def test_sala(self):
        self.inscribir()
        with mock.patch.dict(os.environ, {"WEBINAR_SALA_URL": "https://meet.ejemplo/abc"}):
            w.procesar(w.DIAS[0] - timedelta(minutes=50))
        self.assertIn("https://meet.ejemplo/abc", self.enviados[0]["html"])


class Configuracion(unittest.TestCase):
    def test_mismas_fechas_que_la_pagina(self):
        t = (pathlib.Path(__file__).parents[2] / "frontend/public/webinar/config.js").read_text(encoding="utf-8")
        c = json.loads(re.search(r"window\.WEBINAR = (\{.*?\});", t, re.S).group(1))
        self.assertEqual((c["edicion"], c["dias"], c["minutos"]), (w.EDICION, [d.isoformat() for d in w.DIAS], w.MINUTOS))


if __name__ == "__main__":
    unittest.main()
