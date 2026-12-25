/* El motor de respuestas de Machi: busca la pregunta en conocimiento.json, sin red y sin costo.
   No toca la página: lo usan machi.js y las pruebas (scripts/probar-asistente.mjs).
   Prefiere callar a equivocarse: si no está seguro devuelve null y machi.js le pregunta a la API. */
(function (raiz) {
  "use strict";
  var VACIAS = new Set(("a al ante algo asi aun bien con cada cual cuales cuando cuanto cuantos cuanta cuantas como de del desde donde el ella ellos en entre era es esa ese eso esta este esto estan estoy eres fue ha han hace hacen hacer haces hago hay la las le les lo los me mi mis mas muy ni no nos o os para pero por porque pues que quien quienes se ser si sin sobre son soy su sus tambien te ti tiene tienen tener tengo toca todo todos tu tus un una uno unos unas usted ustedes va van voy y ya yo puedo puede pueden podria quiero quisiera quieren necesito favor porfa porfavor machea dame dime cuentame explicame saber sirve sirven nuestro nuestra otra otro solo").split(" "));
  var SINONIMOS = { wasap: "whatsapp", watsap: "whatsapp", wpp: "whatsapp", whatsap: "whatsapp", wsp: "whatsapp", fb: "facebook", face: "facebook", ig: "instagram", insta: "instagram", prospecto: "lead", prospectos: "lead", interesado: "lead", interesados: "lead", trabajadores: "asesores", empleados: "asesores", comerciales: "asesores", vendedor: "asesores", plata: "precio", pesos: "precio", inteligencia: "ia", artificial: "ia", password: "contrasena", mail: "correo", cel: "celular", testear: "probar", ensayar: "probar", constructor: "constructora", inmobiliario: "inmobiliaria", demorarse: "demora", caros: "caro", costosa: "caro", costoso: "caro", website: "web", reunirme: "reunion", llamarme: "contacto" };
  var SEGURO = .4;
  function limpiar(s) {
    return String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
  }
  function raizDe(p) {
    if (p.length > 5 && /(ciones|siones)$/.test(p)) return p.slice(0, -2);
    if (p.length > 5 && /[^aeiou]es$/.test(p)) return p.slice(0, -2);
    if (p.length > 4 && /s$/.test(p)) return p.slice(0, -1);
    if (p.length > 5 && /[ae]n$/.test(p)) return p.slice(0, -1); // cobran = cobra
    return p;
  }
  function piezas(s) {
    return limpiar(s).split(" ").filter(function (p) { return p && !VACIAS.has(p); }).map(function (p) { return raizDe(SINONIMOS[p] || p); });
  }
  /** «hola, ¿cuánto vale?» es una pregunta de precio, no un saludo. */
  function sinSaludo(texto) {
    var t = texto.replace(/^((hola|holi|hey|buenas|buenos|buen|dias|dia|tardes|noches|saludos|disculpa|disculpe|perdon|oye|mira|una pregunta|una duda|tengo una duda|tengo una pregunta) )+/, "");
    return t.length > 3 ? t : texto;
  }
  /** Distancia de edición con tope 1: para «presio» o «inmoviliaria». Si solo cambia la última letra es otra palabra («entran», «entrar»). */
  function casi(a, b) {
    if (a === b) return true;
    if (a.length < 6 || b.length < 6 || Math.abs(a.length - b.length) > 1 || a.slice(0, 1) !== b.slice(0, 1)) return false;
    if (a.slice(0, -1) === b.slice(0, -1) || a.slice(0, -1) === b || a === b.slice(0, -1)) return false;
    var i = 0, j = 0, f = 0;
    while (i < a.length && j < b.length) {
      if (a[i] === b[j]) { i++; j++; continue; }
      if (++f > 1) return false;
      if (a.length > b.length) i++; else if (b.length > a.length) j++; else { i++; j++; }
    }
    return f + (a.length - i) + (b.length - j) <= 1;
  }
  function crear(datos) {
    var df = new Map(), temas = datos.temas.map(function (t) {
      var claves = new Set(t.claves.map(function (c) { return raizDe(limpiar(c)); }));
      var frases = [t.titulo].concat(t.frases).map(function (f) { return { texto: limpiar(f), piezas: new Set(piezas(f)) }; });
      var voc = new Set(claves); frases.forEach(function (f) { f.piezas.forEach(function (p) { voc.add(p); }); });
      voc.forEach(function (p) { df.set(p, (df.get(p) || 0) + 1); });
      return { tema: t, claves: claves, frases: frases };
    });
    var N = temas.length, vocabulario = Array.from(df.keys());
    function peso(p) { return df.has(p) ? Math.log(1 + N / df.get(p)) : Math.log(1 + N); }
    function corregir(p) { return df.has(p) ? p : vocabulario.find(function (v) { return casi(p, v); }) || p; }
    function puntuar(pregunta) {
      var texto = sinSaludo(limpiar(pregunta)), q = Array.from(new Set(piezas(texto).map(corregir)));
      var total = q.reduce(function (s, p) { return s + peso(p); }, 0);
      return temas.map(function (t) {
        var mejor = 0;
        t.frases.forEach(function (f) {
          if (f.texto === texto) { mejor = 2; return; }
          if (!f.piezas.size || !q.length) return;
          var comun = 0, suya = 0; f.piezas.forEach(function (p) { suya += peso(p); if (q.indexOf(p) >= 0) comun += peso(p); });
          mejor = Math.max(mejor, 2 * comun / (suya + total));
        });
        var clave = 0; q.forEach(function (p) { if (t.claves.has(p)) clave += peso(p); });
        return { tema: t.tema, seguridad: mejor >= 2 ? 2 : .55 * mejor + .6 * (total ? clave / total : 0) };
      }).sort(function (a, b) { return b.seguridad - a.seguridad; });
    }
    /** La respuesta, solo si hay seguridad: {tema, seguridad} o null. */
    function buscar(pregunta) {
      if (!limpiar(pregunta)) return null;
      var l = puntuar(pregunta), a = l[0], b = l[1];
      return a.seguridad >= 2 || (a.seguridad >= SEGURO && a.seguridad - b.seguridad >= .04) ? a : null;
    }
    /** Para «¿es alguna de estas?»: hasta tres temas cercanos. */
    function parecidos(pregunta) {
      return puntuar(pregunta).filter(function (x) { return x.seguridad >= .2; }).slice(0, 3).map(function (x) { return x.tema; });
    }
    return { buscar: buscar, parecidos: parecidos, tema: function (id) { return datos.temas.find(function (t) { return t.id === id; }) || null; } };
  }
  raiz.MachiMotor = { crear: crear, limpiar: limpiar };
})(typeof window !== "undefined" ? window : globalThis);
