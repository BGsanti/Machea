/* Presentación del webinar. Sin librerías. Teclas: → ← M P T F. Admite #diapositiva.paso y ?static. */
(function () {
  'use strict';
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return [].slice.call((r || document).querySelectorAll(s)); };
  var W = window.WEBINAR, FIJO = /static/.test(location.search), NOTAS = /notas/.test(location.search);
  var stage = $('#stage'), slides = $$('.slide'), cur = 0, step = 0, meta = 0;
  if (FIJO) document.documentElement.classList.add('static');

  /* ---------- contenido repetido ---------- */
  $$('.vent').forEach(function (v) { v.innerHTML = '<i></i>'.repeat(14); });
  $('.onda div').innerHTML = Array.from({ length: 22 }, function (_, i) { return '<i style="--n:' + (i * 7 % 11) + '"></i>'; }).join('');
  var COL = ['#7cc4ff', '#ffc46b', '#c59bff', '#ff7a63'];
  $('#puntos').innerHTML = Array.from({ length: 135 }, function (_, i) { return '<i style="--c:' + COL[(i * 7 + (i / 15 | 0)) % 4] + ';--d:' + ((i % 15) * .035 + (i / 15 | 0) * .03).toFixed(2) + 's"></i>'; }).join('');
  $('#cal').innerHTML = Array.from({ length: 25 }, function (_, i) { var f = i < 5 ? 0 : i < 20 ? 1 : 2; return '<i data-f="' + (f + 2) + '" style="--c:' + ['#ffc46b', '#ff7a63', '#2dd4a7'][f] + ';--d:' + ((i - [0, 5, 20][f]) * .05) + 's">' + (i + 1) + '</i>'; }).join('');
  $$('[data-dia]').forEach(function (e) {
    var d = new Date(W.dias[+e.dataset.dia]), o = { timeZone: 'America/Bogota' };
    e.textContent = d.toLocaleDateString('es-CO', Object.assign({ weekday: 'long', day: 'numeric', month: 'long' }, o)) + ' · ' + d.toLocaleTimeString('es-CO', Object.assign({ hour: 'numeric', minute: '2-digit' }, o));
  });

  /* pasos de cada diapositiva: el mayor data-step, más los que solo mueven dibujos */
  var EXTRA = { 's-ganchos': 2, 's-objeciones': 2, 's-olvidados': 2, 's-caminos': 2, 's-firma': 5, 's-demo': 5, 's-anuncio': 5 };
  var STEPS = slides.map(function (s) { return $$('[data-step]', s).reduce(function (m, e) { return Math.max(m, +e.dataset.step); }, EXTRA[s.id] || 0); });

  /* ---------- diapositivas con dibujo propio ---------- */
  function contar(el, hasta, ms) {
    clearInterval(el._t);
    if (FIJO) { el.textContent = hasta; return; }
    var t0 = Date.now();
    el._t = setInterval(function () { var t = Math.min(1, (Date.now() - t0) / ms); el.textContent = Math.round(1 + (hasta - 1) * (1 - Math.pow(1 - t, 3))); if (t >= 1) clearInterval(el._t); }, 30);
  }
  var val = {}, mejora = false;
  var NOM = ['Leads', 'Contactados', 'Calificados', 'Visitas', 'Ventas'];
  $('#embudo').innerHTML = NOM.map(function () { return '<div class="niv"><i class="m"></i><i class="a"></i><span></span></div>'; }).join('');
  function n1(x) { return x.toLocaleString('es-CO', { maximumFractionDigits: x < 10 ? 1 : 0 }); }
  function embudo() {
    $$('.mandos input').forEach(function (i) { val[i.dataset.k] = +i.value; $('b', i.parentNode).textContent = i.dataset.k === 'leads' ? n1(+i.value) : i.value + ' %'; });
    var a = [val.leads], b = [val.leads];
    for (var k = 0; k < 4; k++) { a.push(a[k] * val[k] / 100); b.push(b[k] * Math.min(1, val[k] * 1.2 / 100)); }
    $$('.niv').forEach(function (n, i) {
      var w = function (x) { return 24 + 76 * Math.sqrt(x / val.leads); };
      $('.a', n).style.width = w(a[i]) + '%'; $('.m', n).style.width = (mejora ? w(b[i]) : 0) + '%';
      $('span', n).innerHTML = NOM[i] + ': ' + n1(a[i]) + (mejora && i ? ' <u>→ ' + n1(b[i]) + '</u>' : '');
    });
    var m = b[4] / a[4];
    $('#mult').textContent = m.toLocaleString('es-CO', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + '×';
    $('#multx').innerHTML = 'las ventas, con <b>los mismos leads</b>, si cada paso mejora un 20 %. Las mejoras no se suman: se multiplican.';
  }
  $$('.mandos input').forEach(function (i) { i.addEventListener('input', embudo); i.addEventListener('change', function () { i.blur(); }); });
  var C5 = 2 * Math.PI * 250; $('#aro5').style.strokeDasharray = C5;
  var P = {
    's-mapa': function (on) { $$('.piso').forEach(function (p) { p.classList.toggle('luz', on && step >= +p.dataset.luz); }); },
    's-947': function (on) {
      var k = on ? Math.min(step, 3) : 0;
      $('#s-947 .hora').textContent = ['9:47', '9:55', '10:30', '3:15'][k];
      $('#s-947 .cuando').textContent = ['martes, p. m.', 'martes, p. m.', 'miércoles, a. m.', 'miércoles, p. m.'][k];
      var t = $('.termo i'); t.style.width = [100, 74, 30, 7][k] + '%'; t.style.background = ['linear-gradient(90deg,#ffb04a,#fc4633)', 'linear-gradient(90deg,#ffd27a,#ff8a4a)', '#8fb6e8', '#5f87c4'][k];
    },
    's-21': function (on) {
      if (on && step === 1) contar($('#n21'), 21, 1500); else { clearInterval($('#n21')._t); $('#n21').textContent = on && step > 1 ? 21 : 1; }
      $$('.carril i').forEach(function (i) { i.style.width = on && step >= 1 ? i.dataset.w + '%' : 0; });
      $$('.carril [data-r]').forEach(function (e) { e.textContent = on && step >= 1 ? e.dataset.r : ''; });
    },
    's-fuga': function (on) { mejora = on && step >= 1; embudo(); },
    's-anuncio': function (on) {
      var k = on ? step : 0;
      $$('.esc').forEach(function (e, i) { e.classList.toggle('act', i === k); e.classList.toggle('old', i < k); });
      $('#s-anuncio .prog i').style.width = k * 20 + '%';
      $$('.fila').forEach(function (f, i) { f.classList.toggle('foco', i === k - 1); });
    },
    's-ganchos': function (on) { $$('#s-ganchos .flip').forEach(function (f) { f.classList.toggle('turn', on && step >= 1); }); },
    's-objeciones': function (on) { $$('#s-objeciones .flip').forEach(function (f) { f.classList.toggle('turn', on && step >= 1); }); },
    's-caminos': function (on) { $$('[data-cae]').forEach(function (e) { e.classList.toggle('cae', on && step >= 1); }); },
    's-firma': function (on) {
      var k = on ? step : 0;
      $$('.item').forEach(function (e) { e.classList.toggle('ya', k >= +e.dataset.ya); });
      $('#aro5').style.strokeDashoffset = C5 * (1 - k / 5) + (k ? 0 : 20); $('#pct5').textContent = k * 20 + ' %';
    },
    's-olvidados': function (on) { $('#puntos').classList.toggle('col', on && step === 1); $('#puntos').classList.toggle('luz', on && step >= 2); },
    's-demo': function (on) { $$('.flujo .card').forEach(function (c) { c.classList.toggle('ya', on && step === +c.dataset.f); }); },
    's-plan': function (on) { $$('#cal i').forEach(function (c) { c.classList.toggle('ya', on && step >= +c.dataset.f); }); }
  };

  /* ---------- motor ---------- */
  var ENTRAN = '.s,.ed,dd[data-step]';
  function pintar() {
    var s = slides[cur];
    $$(ENTRAN, s).forEach(function (e) { e.classList.toggle('in', step >= +(e.dataset.step || 0)); });
    if (P[s.id]) P[s.id](true);
    stage.classList.toggle('abierta', 'abierta' in s.dataset);
    $('#marca').style.opacity = s.id === 's-anuncio' || s.id === 's-citas' ? 0 : '';
    $('#bar').style.width = (cur + (step + 1) / (STEPS[cur] + 1)) / slides.length * 100 + '%';
    $('#num').textContent = (cur + 1) + ' / ' + slides.length;
    meta = cur / (slides.length - 1);
    if (cur) $('#hint').style.opacity = 0;
    try { history.replaceState(null, '', location.search + '#' + (cur + 1) + '.' + step); } catch (e) { /* archivo local */ }
    avisar();
  }
  function limpiar(i) { $$(ENTRAN, slides[i]).forEach(function (e) { e.classList.remove('in'); }); if (P[slides[i].id]) P[slides[i].id](false); }
  var cambiando = false;
  function ir(n, s, sinTorres) {
    n = Math.max(0, Math.min(slides.length - 1, n));
    if (cambiando) return;
    if (n === cur && !sinTorres) { step = s; pintar(); return; }
    cambiando = true;
    var hacer = function () {
      var prev = cur;
      slides.forEach(function (x) { x.classList.remove('on'); });
      cur = n; step = s; limpiar(n); slides[n].classList.add('on'); void slides[n].offsetWidth;
      setTimeout(function () { pintar(); if (prev !== n) limpiar(prev); cambiando = false; }, FIJO ? 0 : 200);
    };
    if (sinTorres || FIJO) { hacer(); return; }
    var t = $('#torres'); t.classList.remove('go'); void t.offsetWidth; t.classList.add('go');
    setTimeout(hacer, 520);
  }
  function sig() { if (step < STEPS[cur]) { step++; pintar(); } else if (cur < slides.length - 1) ir(cur + 1, 0); }
  function ant() { if (step > 0) { step--; pintar(); } else if (cur > 0) ir(cur - 1, STEPS[cur - 1]); }

  /* ---------- índice, cuenta regresiva y cronómetro ---------- */
  var ind = $('#indice');
  $('div', ind).innerHTML = slides.map(function (s, i) { return '<button type="button" data-n="' + i + '"><small>' + (i + 1) + '</small>' + s.dataset.t + '</button>'; }).join('');
  ind.addEventListener('click', function (e) { var b = e.target.closest('button'); ind.classList.remove('ver'); if (b) ir(+b.dataset.n, 0); });
  function indice() { ind.classList.toggle('ver'); $$('button', ind).forEach(function (b, i) { b.classList.toggle('aqui', i === cur); }); }
  function mmss(s) { return String(s / 60 | 0).padStart(2, '0') + ':' + String(s % 60 | 0).padStart(2, '0'); }
  var et = null;
  function espera() {
    var e = $('#espera'); clearInterval(et);
    if (e.classList.toggle('ver')) { var fin = Date.now() + 3e5, f = function () { var r = Math.max(0, Math.ceil((fin - Date.now()) / 1000)); $('b', e).textContent = mmss(r); if (!r) { clearInterval(et); e.classList.remove('ver'); } }; f(); et = setInterval(f, 250); }
  }
  var ct = null;
  $('#bcrono').addEventListener('click', function () {
    this.blur();
    if (ct) { clearInterval(ct); ct = null; this.textContent = 'Iniciar cronómetro'; return; }
    var t0 = Date.now(); this.textContent = 'Detener'; ct = setInterval(function () { $('#crono').textContent = mmss((Date.now() - t0) / 1000); }, 200);
  });

  /* ---------- ventana de notas (otra ventana del mismo navegador) ---------- */
  var otra = null;
  function notas() { otra = window.open(location.pathname + '?notas', 'machea-notas', 'width=1000,height=760'); }
  function avisar() { if (otra && !otra.closed) otra.postMessage({ machea: 1, cur: cur, step: step }, '*'); }
  addEventListener('message', function (e) {
    if (!e.data || e.data.machea !== 1) return;
    if (NOTAS) { if (e.source === window.opener) mostrar(e.data.cur | 0, e.data.step | 0); return; }
    if (e.source !== otra) return;
    if (e.data.c === 'sig') sig(); else if (e.data.c === 'ant') ant(); else avisar();
  });
  function mostrar(c, p) {
    c = Math.max(0, Math.min(slides.length - 1, c));
    $('#pnn').textContent = 'Diapositiva ' + (c + 1) + ' de ' + slides.length + ' · paso ' + p + ' de ' + STEPS[c];
    $('#pntit').textContent = slides[c].dataset.t; $('#pnt').textContent = $('.nota', slides[c]).textContent;
    $('#pns').textContent = c + 1 < slides.length ? 'Sigue: ' + slides[c + 1].dataset.t : 'Última diapositiva';
  }
  if (NOTAS) {
    document.body.classList.add('notas'); document.title = 'Notas · Webinar de Machea'; mostrar(0, 0);
    var orden = function (c) { if (window.opener) window.opener.postMessage({ machea: 1, c: c }, '*'); };
    var ini = Date.now(); setInterval(function () { $('#pnc').textContent = mmss((Date.now() - ini) / 1000); }, 500);
    $('#pn nav').addEventListener('click', function (e) { var c = e.target.dataset.c; if (c === 'cero') ini = Date.now(); else if (c) orden(c); });
    addEventListener('keydown', function (e) { if (/^(ArrowRight|PageDown| )$/.test(e.key)) { e.preventDefault(); orden('sig'); } else if (/^(ArrowLeft|PageUp)$/.test(e.key)) { e.preventDefault(); orden('ant'); } });
    orden('hola'); return;
  }

  /* ---------- controles ---------- */
  addEventListener('keydown', function (e) {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    var k = e.key;
    if (k === 'Escape') { ind.classList.remove('ver'); return; }
    if (k === 'm' || k === 'M') { indice(); return; }
    if (ind.classList.contains('ver')) return;
    if (/^(ArrowRight|PageDown|ArrowDown| |Enter)$/.test(k)) { if (e.target.closest && e.target.closest('button,a') && /^( |Enter)$/.test(k)) return; e.preventDefault(); sig(); }
    else if (/^(ArrowLeft|PageUp|ArrowUp|Backspace)$/.test(k)) { e.preventDefault(); ant(); }
    else if (k === 'p' || k === 'P') notas();
    else if (k === 't' || k === 'T') espera();
    else if (k === 'f' || k === 'F') { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen(); }
    else if (k === 'Home') ir(0, 0);
  });
  stage.addEventListener('click', function (e) { if (e.target.closest('button,a,input,.mandos,#indice')) return; if (e.clientX < innerWidth * .18) ant(); else sig(); });
  setTimeout(function () { $('#hint').style.opacity = 0; }, 9000);
  function encajar() { stage.style.transform = 'scale(' + Math.min(innerWidth / 1920, innerHeight / 1080) + ') translate(-50%,-50%)'; }
  addEventListener('resize', encajar); encajar();

  /* arranque */
  var m = location.hash.match(/^#(\d+)(?:\.(\d+))?/);
  if (m) { cur = Math.min(slides.length - 1, Math.max(0, m[1] - 1)); step = Math.min(STEPS[cur], +(m[2] || 0)); }
  slides.forEach(function (_, i) { if (i !== cur) limpiar(i); });
  slides[cur].classList.add('on'); meta = cur / (slides.length - 1); setTimeout(pintar, 120);
  window.ciudad($('#bg'), { meta: function () { return meta; }, inicio: meta, fijo: FIJO });
  window.__deck = { ir: ir, pasos: STEPS, total: slides.length };
})();
