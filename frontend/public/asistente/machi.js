/* Machi, el asistente de la página. Sin librerías: la mascota son 260 cuadros renderizados en 3D
   (machi-a: mirar y caminar; machi-b: gestos, se baja después) que se mezclan entre sí en un lienzo, a la velocidad de la pantalla.
   Responde primero con conocimiento.json (motor.js, sin red); lo que no sabe se lo pregunta a /api/asistente
   (backend/api/asistente.py) si está encendido, y si no, ofrece preguntas parecidas o el contacto del equipo.
   Para cambiar textos, precios o poner el WhatsApp del equipo: conocimiento.json ("contacto" → "whatsapp"). */
(function () {
  "use strict";
  var guion = document.currentScript, API = (guion && guion.dataset.api) || "https://machea-api.onrender.com/api/asistente";
  var BASE = "/asistente/", LLAVE = "machi:charla", V = "?v=1";
  var quieto = matchMedia("(prefers-reduced-motion: reduce)"), chico = matchMedia("(max-width: 760px)"), dedo = matchMedia("(hover: none)");
  // Cuadros: [hoja, primero, cuántos]. Gestos: entrada (se juega al revés al salir) y segundos por vuelta.
  var LADO = 208, COLS = { a: 13, b: 10 }, I = { mirar: ["a", 0, 85], parpadeo: ["a", 85, 27], saludar_in: ["a", 112, 5], saludar: ["a", 117, 20], girar: ["a", 137, 6], caminar: ["a", 143, 24], girar_der: ["b", 0, 6], caminar_der: ["b", 6, 24], hablar: ["b", 30, 16], pensar_in: ["b", 46, 5], pensar: ["b", 51, 24], feliz: ["b", 75, 18] };
  var GESTOS = { saludar: ["saludar_in", .78], caminar: ["girar"], caminar_der: ["girar_der"], hablar: [null, .7], pensar: ["pensar_in", 2], feliz: [null, .6] };
  var datos, motor, raiz, bot, fig, lienzo, tela, sombra, panel, lista, campo, globo, abierto = false, ocupado = false, charla = leer(), activa = null, despierta = null;

  function leer() { try { return JSON.parse(sessionStorage.getItem(LLAVE)) || { m: [], globos: [] }; } catch (e) { return { m: [], globos: [] }; } }
  function guardar() { try { charla.m = charla.m.slice(-24); charla.abierto = abierto; sessionStorage.setItem(LLAVE, JSON.stringify(charla)); } catch (e) { /* modo privado */ } }
  function el(tipo, clase, texto) { var n = document.createElement(tipo); if (clase) n.className = clase; if (texto != null) n.textContent = texto; return n; }
  function boton(clase, texto, alTocar) { var b = el("button", clase, texto); b.type = "button"; b.addEventListener("click", alTocar); return b; }
  function icono(d) {
    var s = document.createElementNS("http://www.w3.org/2000/svg", "svg"), p = document.createElementNS("http://www.w3.org/2000/svg", "path");
    s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("aria-hidden", "true"); p.setAttribute("d", d); s.appendChild(p); return s;
  }
  var espera = function (ms) { return new Promise(function (ok) { setTimeout(ok, ms); }); };

  /* ---------- La mascota ---------- */
  var hojas = {}, foto, fundido = 1, acto = null, sig = "", antes = 0, T = 118, corre = false;
  var giro = resorte(8, 120, 17), alto = resorte(2, 120, 17), rebote = resorte(0, 260, 13);   // rebote: aplastarse y estirarse
  var movido = 0, parpadeo = 0, proximo = 0, paseos = 0, x = 0, paso = null, vuelo = null, fase = 0;
  function resorte(v, k, c) { return { v: v, a: v, p: 0, k: k, c: c }; }
  function avanza(r, dt) { for (var n = Math.ceil(dt / .008), h = dt / n; n--;) { r.p += (r.k * (r.a - r.v) - r.c * r.p) * h; r.v += r.p * h; } return r.v; }
  function tope(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function hay(n) { return !!(I[n] && hojas[I[n][0]]); }
  var pedidas = {};
  function traer(n) {
    return pedidas[n] || (pedidas[n] = fetch(BASE + "machi-" + n + ".webp" + V).then(function (r) { if (!r.ok) throw 0; return r.blob(); }).then(function (b) { return createImageBitmap(b); }).then(function (h) { hojas[n] = h; }));
  }

  /** Suma un cuadro al lienzo con un peso; los pesos de cada dibujo suman 1, así que la mezcla es exacta. */
  function suma(nombre, k, peso) {
    if (peso < .004) return; var c = I[nombre], n = c[1] + k, cols = COLS[c[0]];
    tela.globalAlpha = Math.min(1, peso); tela.drawImage(hojas[c[0]], n % cols * LADO, Math.floor(n / cols) * LADO, LADO, LADO, 0, 0, lienzo.width, lienzo.height);
  }
  /** Cara entre cuatro vecinos de una cuadrícula de giros (cols) e inclinaciones (filas). */
  function malla(nombre, cols, filas, gx, gy, peso) {
    gx = tope(gx, 0, cols - 1); gy = tope(gy, 0, filas - 1); var x0 = Math.min(cols - 2, Math.floor(gx)), y0 = Math.min(filas - 2, Math.floor(gy)), u = gx - x0, v = gy - y0;
    suma(nombre, y0 * cols + x0, peso * (1 - u) * (1 - v)); suma(nombre, y0 * cols + x0 + 1, peso * u * (1 - v)); suma(nombre, (y0 + 1) * cols + x0, peso * (1 - u) * v); suma(nombre, (y0 + 1) * cols + x0 + 1, peso * u * v);
  }
  function tira(nombre, p, peso, vuelta) {
    var n = I[nombre][2], q = vuelta ? (p % 1) * n : tope(p, 0, 1) * (n - 1), a = Math.floor(q), f = q - a; if (!vuelta) f = f * f * (3 - 2 * f);
    suma(nombre, a % n, peso * (1 - f)); suma(nombre, vuelta ? (a + 1) % n : Math.min(n - 1, a + 1), peso * f);
  }
  /** Guarda lo que se ve para fundirlo con la pose que sigue. */
  function funde() { if (!foto) foto = document.createElement("canvas"); foto.width = lienzo.width; foto.height = lienzo.height; foto.getContext("2d").drawImage(lienzo, 0, 0); fundido = 0; }

  /** Hace un gesto. ms = 0: hasta que llegue otro; null: vuelve a mirar. */
  function gesto(nombre, ms) {
    if (!tela) return;
    if (quieto.matches) return fijo(nombre);
    var t = performance.now();
    if (!nombre) { if (acto) { acto.hasta = Math.min(acto.hasta, t); acto.luego = null; } return; }
    if (!hay(nombre)) { traer("b").catch(function () {}); rebote.p += 3; return; }
    if (acto && acto.n === nombre && acto.modo !== "sale") { acto.hasta = ms ? t + ms : Infinity; acto.luego = null; return; }
    if (acto && acto.modo !== "centra") { acto.hasta = Math.min(acto.hasta, t); acto.luego = [nombre, ms]; return; }   // termina bien lo que hacía y sigue
    acto = { n: nombre, modo: "centra", t: t, hasta: ms ? t + ms : Infinity };
  }
  function termina(ahora) { var l = acto.luego; acto = l ? { n: l[0], modo: "centra", t: ahora, hasta: l[1] ? ahora + l[1] : Infinity } : null; }
  function fijo(nombre) {
    tela.globalCompositeOperation = "copy"; tela.globalAlpha = 1; lienzo.style.transform = "";
    if (nombre && nombre !== "caminar" && hay(nombre)) suma(nombre, nombre === "feliz" ? 9 : 3, 1); else suma("mirar", 2 * 17 + 8, 1);
  }
  function cuadro(ahora) {
    if (quieto.matches) { corre = false; fijo(null); return; }
    requestAnimationFrame(cuadro);
    var dt = tope((ahora - antes) / 1000, .001, .05); antes = ahora;
    // Dónde está: caminando, saltando al panel o quieto
    if (paso) andar(dt);
    var ox = x, oy = 0, brinco = 0, k;
    if (vuelo) { k = tope((ahora - vuelo.t) / vuelo.ms, 0, 1); var e = 1 - Math.pow(1 - k, 3); ox += vuelo.x * (1 - e); oy += vuelo.y * (1 - e) - Math.sin(Math.PI * k) * 30; if (k === 1) { vuelo = null; rebote.p -= 2.6; } }
    // Qué pose hace
    var dur = .24, p = 0, clip = false, pie = false;
    if (acto) {
      p = (ahora - acto.t) / 1000; pie = acto.n.indexOf("caminar") === 0; var g = GESTOS[acto.n], vuelta = pie ? 0 : p / g[1] % 1;
      if (acto.modo === "centra" && (Math.abs(giro.v - 8) + Math.abs(alto.v - 2) < .5 || p > .5)) { if (!g[0]) funde(); acto.modo = g[0] ? "entra" : "ciclo"; acto.t = ahora; p = 0; }
      else if (acto.modo === "entra" && p >= dur) { acto.modo = "ciclo"; acto.t = ahora; p = 0; }
      // Sale al cerrar la vuelta (o a la mitad si está pensando), donde la pose empata con la de salida
      else if (acto.modo === "ciclo" && ahora >= acto.hasta && (pie || vuelta < .1 || vuelta > .94 || (acto.n === "pensar" && Math.abs(vuelta - .5) < .05))) { if (!g[0] || (pie && Math.abs(fase - Math.round(fase)) > .05)) funde(); if (g[0]) { acto.modo = "sale"; acto.t = ahora; p = 0; } else termina(ahora); }
      else if (acto.modo === "sale" && p >= dur) termina(ahora);
    }
    clip = !!acto && acto.modo !== "centra";
    fundido = Math.min(1, fundido + dt / .15);
    if (clip) { giro.v = 8; alto.v = 2; giro.p = alto.p = 0; }
    giro.k = alto.k = acto ? 320 : 120; giro.c = alto.c = acto ? 30 : 17;
    giro.a = acto || giro.meta === undefined ? 8 : ahora - movido < 160 ? giro.meta : Math.round(giro.meta); alto.a = acto || alto.meta === undefined ? 2 : ahora - movido < 160 ? alto.meta : Math.round(alto.meta);
    var gx = avanza(giro, dt), gy = avanza(alto, dt), cierra = 0;
    if (Math.abs(gx - giro.a) + Math.abs(giro.p) < .03) gx = giro.a; if (Math.abs(gy - alto.a) + Math.abs(alto.p) < .03) gy = alto.a;
    if (ahora > parpadeo + 190) parpadeo = ahora + 2200 + Math.random() * 3400;
    if (ahora > parpadeo) { k = (ahora - parpadeo) / 190; cierra = k < .35 ? k / .35 : k < .5 ? 1 : 1 - (k - .5) / .5; }
    var nueva = clip ? acto.n + acto.modo + (pie && acto.modo === "ciclo" ? fase : p).toFixed(3) : gx.toFixed(2) + gy.toFixed(2) + cierra.toFixed(2);
    if (nueva !== sig || fundido < 1) {
      sig = nueva; tela.clearRect(0, 0, lienzo.width, lienzo.height); tela.globalCompositeOperation = "lighter";
      var w = fundido * fundido * (3 - 2 * fundido); if (w < 1 && foto) { tela.globalAlpha = 1 - w; tela.drawImage(foto, 0, 0, lienzo.width, lienzo.height); }
      if (!clip) { malla("mirar", 17, 5, gx, gy, w * (1 - cierra)); if (cierra) malla("parpadeo", 9, 3, gx / 2, gy / 2, w * cierra); }
      else if (acto.modo !== "ciclo") tira(GESTOS[acto.n][0], acto.modo === "entra" ? p / dur : 1 - p / dur, w);
      else tira(acto.n, acto.n.indexOf("caminar") ? p / GESTOS[acto.n][1] : fase, w, true);
    }
    if (clip && acto.n === "feliz") brinco = Math.sin(Math.PI * ((p / GESTOS.feliz[1]) % 1)) * T * .17;
    // Respira, se inclina al girar y se aplasta al caer
    var r = Math.sin(ahora / 540) * .011, q = tope(avanza(rebote, dt), -.2, .2);
    lienzo.style.transform = "translateY(" + (-brinco).toFixed(2) + "px) rotate(" + tope(giro.p * .05, -4, 4).toFixed(2) + "deg) scale(" + (1 - r * .5 - q * .6).toFixed(4) + "," + (1 + r + q).toFixed(4) + ")";
    sombra.style.transform = "scale(" + (1 - brinco / T * 2 - Math.min(.4, Math.abs(oy) / 300)).toFixed(3) + ")";
    bot.style.transform = "translate3d(" + ox.toFixed(2) + "px," + oy.toFixed(2) + "px,0)";
    if (ahora > proximo) idea(ahora);
  }
  function arrancar() { if (!corre && !quieto.matches) { corre = true; antes = performance.now(); requestAnimationFrame(cuadro); } }
  function mirarA(px, py) {
    var r = bot.getBoundingClientRect(), dx = px - (r.left + r.width / 2), dy = py - (r.top + r.height * .45);
    giro.meta = 8 + 8 * Math.tanh(dx / 380); alto.meta = 2 + 2 * Math.tanh(dy / 300); movido = performance.now();
  }
  function mirar(gx, gy) { giro.meta = gx; alto.meta = gy; }
  /** De vez en cuando hace algo, sin insistir: cuatro veces por página y nunca con el panel abierto. */
  function idea(ahora) {
    if (dedo.matches && !abierto) mirar(2 + Math.random() * 9, Math.random() * 3.4);
    if (!proximo) { proximo = ahora + 16000; return; }
    proximo = ahora + (dedo.matches ? 4200 : 24000 + Math.random() * 20000);
    if (abierto || paso || !globo.hidden || paseos >= 4 || document.activeElement === bot || (dedo.matches && Math.random() < .8)) return;
    paseos++;
    if (!chico.matches && innerWidth > 1000 && paseos % 2) paseo(-T * (Math.random() < .5 ? 1 : 1.5)).then(function () { return abierto ? 0 : espera(900); }).then(function () { if (!abierto) return paseo(0); });
    else gesto(paseos % 3 ? "saludar" : "feliz", 1500);
  }
  /** Camina hasta x (px desde su sitio; negativo es a la izquierda). El paso avanza con la distancia: los pies no patinan. */
  function paseo(hasta) {
    if (Math.abs(hasta - x) < 2 || quieto.matches) { x = quieto.matches ? 0 : hasta; return Promise.resolve(); }
    var n = hasta > x ? "caminar_der" : "caminar";
    return (hay(n) ? Promise.resolve() : traer("b")).then(function () {
      return new Promise(function (ok) { fase = 0; var d = Math.abs(hasta - x); paso = { n: n, zancada: d / Math.max(1, Math.round(d / (T * .5))), a: hasta, v: 0, s: hasta > x ? 1 : -1, ok: ok }; gesto(n, 0); });
    }).catch(function () { x = hasta; });
  }
  function andar(dt) {
    if (!acto) gesto(paso.n, 0);                                    // lo interrumpieron: retoma el camino
    if (acto.n !== paso.n || acto.modo !== "ciclo") return;
    var falta = Math.abs(paso.a - x), max = T * .95;
    paso.v = Math.min(paso.v + max * 5 * dt, max, 10 + falta * 5); var d = Math.min(falta, paso.v * dt); x += d * paso.s; fase += d / paso.zancada;
    if (falta - d < .4) { x = paso.a; var ok = paso.ok; paso = null; gesto(null); ok(); }
  }
  /** Cambia de sitio (del borde al panel y de vuelta) de un brinco. */
  function brincar(cambio) {
    var a = bot.getBoundingClientRect(); if (paso) { var ok = paso.ok; paso = null; ok(); } acto = acto && acto.n.indexOf("caminar") === 0 ? (funde(), null) : acto;
    bot.style.transition = "none"; bot.style.transform = ""; x = 0; vuelo = null; cambio(); var b = bot.getBoundingClientRect();
    if (!quieto.matches) { vuelo = { x: a.left - b.left, y: a.top - b.top, t: performance.now(), ms: 520 }; bot.style.transform = "translate3d(" + vuelo.x + "px," + vuelo.y + "px,0)"; rebote.p += 2; }
    requestAnimationFrame(function () { bot.style.transition = ""; });
  }
  function talla() { T = bot.offsetWidth || T; var n = Math.round(T * Math.min(2, window.devicePixelRatio || 1)); if (lienzo.width !== n) { lienzo.width = lienzo.height = n; sig = ""; fundido = 1; if (quieto.matches) fijo(null); } }

  /* ---------- La charla ---------- */
  function accion(id) {
    var a = datos.acciones[id], c = datos.contacto, n = String(c.whatsapp || "").replace(/\D/g, ""), e = el("a", "mc-accion");
    if (!a) return null;
    if (a.contacto && n.length >= 10) { e.href = "https://wa.me/" + n + "?text=" + encodeURIComponent(c.mensaje); e.target = "_blank"; e.rel = "noopener"; e.textContent = "Escribir por WhatsApp"; e.classList.add("mc-wa"); }
    else if (a.contacto) { e.href = "mailto:" + c.correo + "?subject=" + encodeURIComponent("Pregunta sobre Machea"); e.textContent = "Escribir a " + c.correo; }
    else {
      e.href = a.url; e.textContent = a.texto;
      if (a.agendar && document.getElementById("agendar")) { e.href = "#agendar"; e.setAttribute("data-agendar", ""); e.addEventListener("click", function () { cerrar(false); }); }
    }
    return e;
  }
  function pintar(m) {
    var g = el("div", "mc-msj mc-" + m.de), t = el("p", "mc-texto", m.texto); g.appendChild(t);
    if (m.de === "machi") t.prepend(el("span", "mc-oculto", "Machi: ")); else t.prepend(el("span", "mc-oculto", "Tú: "));
    if (m.acciones && m.acciones.length) { var f = el("div", "mc-acciones"); m.acciones.forEach(function (id) { var a = accion(id); if (a) f.appendChild(a); }); g.appendChild(f); }
    lista.appendChild(g); return g;
  }
  function opciones(ids) {
    var v = lista.querySelector(".mc-opciones"); if (v) v.remove();
    if (!ids || !ids.length) return;
    var f = el("div", "mc-opciones"); f.setAttribute("role", "group"); f.setAttribute("aria-label", "Preguntas sugeridas");
    ids.forEach(function (id) { var t = motor.tema(id); if (t) f.appendChild(boton("mc-opcion", t.titulo, function () { preguntar(t.titulo, t); })); });
    lista.appendChild(f);
  }
  function bajar(n) { lista.scrollTo({ top: n ? Math.max(0, n.offsetTop - 12) : lista.scrollHeight, behavior: quieto.matches ? "auto" : "smooth" }); }
  function decir(m, ids) {
    charla.m.push(m); charla.sigue = ids || []; guardar();
    var g = pintar(m); opciones(ids); bajar(m.de === "machi" ? g : null);   // lo que responde se lee desde el principio
    if (m.de === "machi") gesto("hablar", Math.min(3200, 500 + m.texto.length * 14));
  }
  function limite(p, ms) { return Promise.race([p, espera(ms).then(function () { return null; })]); }
  /** Pregunta si el servicio está encendido (y de paso lo despierta). Solo al abrir a Machi por primera vez. */
  function despertar() { if (!despierta) despierta = fetch(API).then(function (r) { return r.ok ? r.json() : {}; }).then(function (r) { return (activa = !!r.activo); }).catch(function () { return (activa = false); }); return despierta; }
  function aClaude(q, antes) {
    return limite(despertar(), 6000).then(function (si) {
      if (!si) return null;
      var corte = new AbortController(), t = setTimeout(function () { corte.abort(); }, 25000);
      return fetch(API, { method: "POST", headers: { "Content-Type": "application/json" }, signal: corte.signal, body: JSON.stringify({ pregunta: q, historial: antes }) })
        .then(function (r) { return r.json().then(function (j) { return r.ok ? j.respuesta : r.status === 429 && j.detail ? j.detail.mensaje : null; }); })
        .catch(function () { return null; }).finally(function () { clearTimeout(t); });
    });
  }
  function preguntar(q, tema) {
    q = String(q || "").trim().slice(0, 400); if (!q || ocupado) return;
    var antes = charla.m.slice(-6).map(function (m) { return { de: m.de, texto: m.texto.slice(0, 1200) }; });
    ocupado = true; panel.setAttribute("aria-busy", "true"); decir({ de: "persona", texto: q }); gesto("pensar", 0);
    var puntos = el("div", "mc-msj mc-machi mc-puntos"); puntos.setAttribute("aria-hidden", "true"); for (var i = 0; i < 3; i++) puntos.appendChild(el("i")); lista.appendChild(puntos); bajar();
    var r = tema ? { tema: tema } : motor.buscar(q);
    (r ? espera(quieto.matches ? 150 : 520).then(function () { return { texto: r.tema.respuesta, acciones: r.tema.acciones, sigue: r.tema.sigue }; })
      : Promise.all([aClaude(q, antes), espera(600)]).then(function (x) {
        if (x[0]) return { texto: x[0], acciones: ["contacto"], sigue: [] };
        var p = motor.parecidos(q);
        return p.length ? { texto: "No estoy seguro de haberte entendido. ¿Es alguna de estas?", acciones: ["contacto"], sigue: p.map(function (t) { return t.id; }) }
          : { texto: datos.sin_respuesta, acciones: ["contacto", "agendar"], sigue: datos.sugeridas.slice(0, 3) };
      })).then(function (m) {
      puntos.remove(); ocupado = false; panel.removeAttribute("aria-busy"); decir({ de: "machi", texto: m.texto, acciones: m.acciones }, m.sigue);
      if (r && (r.tema.id === "gracias" || r.tema.id === "piloto")) gesto("feliz", 1700); if (r && r.tema.id === "saludo") gesto("saludar", 1900);
    });
  }
  function empezar() { lista.textContent = ""; charla.m = []; decir({ de: "machi", texto: datos.saludo }, datos.sugeridas); gesto("saludar", 1700); }

  /* ---------- Abrir y cerrar ---------- */
  function medir() {
    raiz.style.setProperty("--ph", panel.offsetHeight + "px");
    var v = window.visualViewport; raiz.style.setProperty("--teclado", (abierto && chico.matches && v && v.scale < 1.05 ? Math.max(0, Math.round(innerHeight - v.height - v.offsetTop)) : 0) + "px");
  }
  function abrir(conFoco) {
    if (abierto) return; abierto = true; quitarGlobo(); traer("b").catch(function () {});
    panel.hidden = false; if (!lista.childElementCount) { if (charla.m.length) { charla.m.forEach(pintar); opciones(charla.sigue); } else empezar(); }
    medir(); void panel.offsetWidth; brincar(function () { raiz.classList.add("mc-abierto"); }); bot.setAttribute("aria-expanded", "true"); bot.setAttribute("aria-label", "Cerrar a Machi"); lista.scrollTop = lista.scrollHeight;
    mirar(6, 3.6); if (conFoco) { gesto("saludar", 1600); (dedo.matches ? panel : campo).focus({ preventScroll: true }); }
    despertar(); guardar();
  }
  function cerrar(conFoco) {
    if (!abierto) return; abierto = false; brincar(function () { raiz.classList.remove("mc-abierto"); }); bot.setAttribute("aria-expanded", "false"); bot.setAttribute("aria-label", "Abrir a Machi, el asistente de Machea"); medir();
    setTimeout(function () { if (!abierto) panel.hidden = true; }, quieto.matches ? 0 : 260); if (conFoco) bot.focus({ preventScroll: true }); if (!ocupado) gesto(null); proximo = performance.now() + 20000; guardar();
  }
  function quitarGlobo() { if (!globo.hidden) { globo.classList.remove("on"); setTimeout(function () { globo.hidden = true; }, 220); } }
  function mostrarGlobo() {
    var donde = location.pathname.replace(/index\.html$/, ""); if (abierto || (charla.globos || []).indexOf(donde) >= 0) return;
    charla.globos = (charla.globos || []).concat(donde); guardar();
    globo.firstChild.textContent = (datos.globos && datos.globos[donde]) || datos.globo; globo.hidden = false; void globo.offsetWidth; globo.classList.add("on"); gesto("saludar", 2000); setTimeout(quitarGlobo, chico.matches ? 7000 : 11000);
  }

  function armar() {
    raiz = el("div", "mc"); raiz.id = "machi";
    bot = boton("mc-bot", null, function () { abierto ? cerrar(true) : abrir(true); });
    bot.setAttribute("aria-label", "Abrir a Machi, el asistente de Machea"); bot.setAttribute("aria-expanded", "false"); bot.setAttribute("aria-controls", "machi-panel");
    fig = el("span", "mc-fig"); lienzo = el("canvas"); tela = lienzo.getContext("2d"); fig.appendChild(lienzo); sombra = el("span", "mc-sombra");
    var chapa = el("span", "mc-chapa"); chapa.appendChild(icono("M4 5.5h16v10.5H11l-4.5 3.8V16H4z")); bot.append(sombra, fig, chapa);
    globo = el("div", "mc-globo"); globo.hidden = true; globo.appendChild(boton("mc-globo-t", datos.globo, function () { abrir(true); }));
    var x = boton("mc-x", null, function () { quitarGlobo(); }); x.setAttribute("aria-label", "Cerrar el saludo"); x.appendChild(icono("M6 6l12 12M18 6L6 18")); globo.appendChild(x);

    panel = el("section", "mc-panel"); panel.id = "machi-panel"; panel.hidden = true; panel.tabIndex = -1; panel.setAttribute("role", "dialog"); panel.setAttribute("aria-label", "Machi, el asistente de Machea");
    var cab = el("header", "mc-cab"), quien = el("div"); quien.append(el("strong", null, "Machi"), el("span", null, "Asistente automático de Machea"));
    var otra = boton("mc-ic", null, function () { if (!ocupado) { empezar(); campo.focus({ preventScroll: true }); } }); otra.setAttribute("aria-label", "Empezar de nuevo"); otra.title = "Empezar de nuevo"; otra.appendChild(icono("M19.5 12a7.5 7.5 0 1 1-2.3-5.4M19.5 3.5v4h-4"));
    var fuera = boton("mc-ic", null, function () { cerrar(true); }); fuera.setAttribute("aria-label", "Cerrar"); fuera.title = "Cerrar"; fuera.appendChild(icono("M6 6l12 12M18 6L6 18")); cab.append(quien, otra, fuera);
    lista = el("div", "mc-lista"); lista.setAttribute("role", "log"); lista.setAttribute("aria-live", "polite"); lista.tabIndex = 0; lista.setAttribute("aria-label", "Conversación");
    var form = el("form", "mc-form"); campo = el("input"); campo.type = "text"; campo.name = "pregunta"; campo.maxLength = 400; campo.autocomplete = "off"; campo.placeholder = "Escribe tu pregunta"; campo.setAttribute("aria-label", "Tu pregunta para Machi"); campo.enterKeyHint = "send";
    var enviar = el("button", "mc-enviar"); enviar.type = "submit"; enviar.setAttribute("aria-label", "Enviar"); enviar.appendChild(icono("M12 19V5M5.5 11.5L12 5l6.5 6.5")); form.append(campo, enviar);
    form.addEventListener("submit", function (e) { e.preventDefault(); if (ocupado) return; var q = campo.value.trim(); if (!q) { campo.focus(); return; } campo.value = ""; preguntar(q); });
    campo.addEventListener("input", function () { mirar(4 + Math.min(6, campo.value.length / 7), 4); movido = performance.now(); });
    panel.append(cab, lista, form, el("p", "mc-nota", "Responde automáticamente. No escribas datos personales."));
    raiz.append(panel, globo, bot); document.body.appendChild(raiz);

    raiz.addEventListener("keydown", function (e) { if (e.key === "Escape" && abierto) { e.stopPropagation(); cerrar(true); } });
    if (!dedo.matches) addEventListener("pointermove", function (e) { mirarA(e.clientX, e.clientY); }, { passive: true });
    else addEventListener("pointerdown", function (e) { mirarA(e.clientX, e.clientY); proximo = performance.now() + 3000; }, { passive: true });
    bot.addEventListener("pointerdown", function () { rebote.p -= 2.2; });
    addEventListener("resize", function () { talla(); medir(); }); if (window.visualViewport) visualViewport.addEventListener("resize", medir);
    quieto.addEventListener("change", function () { acto = null; quieto.matches ? fijo(null) : arrancar(); });
    talla(); fijo(null); arrancar();
  }

  function iniciar() {
    if (document.getElementById("machi")) return;
    Promise.all([fetch(BASE + "conocimiento.json" + V).then(function (r) { if (!r.ok) throw 0; return r.json(); }), traer("a")]).then(function (r) {
      datos = r[0]; motor = window.MachiMotor.crear(datos); armar();
      if (charla.abierto && !chico.matches) { raiz.classList.add("mc-lista-ya"); abrir(false); return; }
      if (quieto.matches) { raiz.classList.add("mc-lista-ya"); setTimeout(mostrarGlobo, 2500); return; }
      // Entra caminando desde el borde y saluda
      x = T * 1.5; bot.style.transform = "translate3d(" + x + "px,0,0)"; raiz.classList.add("mc-lista-ya"); paseo(0).then(function () { traer("b").catch(function () {}); return espera(700); }).then(mostrarGlobo);
    }).catch(function () { /* sin mascota la página sigue igual */ });
  }
  function cuandoPueda() { "requestIdleCallback" in window ? requestIdleCallback(iniciar, { timeout: 4000 }) : setTimeout(iniciar, 1200); }
  document.readyState === "complete" ? cuandoPueda() : addEventListener("load", cuandoPueda);
})();
