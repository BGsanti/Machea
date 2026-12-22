/* Paso a paso: escenas animadas de los paneles (captura, llamada, WhatsApp, CRM).
   Cada escena corre solo mientras su panel es el activo y la ventana está a la vista.
   Con movimiento reducido se muestra el estado final, sin animar. Los datos son de ejemplo. */
(function () {
  var g = document.getElementById('flujo');
  if (!g) return;
  var ventana = g.querySelector('.fl-ventana');
  var mocks = [].slice.call(g.querySelectorAll('.fl-mock'));
  var reducir = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  var visible = false;
  var corriendo = null;
  var timers = [];
  var timersDet = [];

  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return [].slice.call((r || document).querySelectorAll(s)); }
  function t(fn, ms) { var id = setTimeout(fn, ms); timers.push(id); return id; }
  function tD(fn, ms) { var id = setTimeout(fn, ms); timersDet.push(id); return id; }
  function limpiarDet() { timersDet.forEach(clearTimeout); timersDet = []; }
  function limpiar() { timers.forEach(clearTimeout); timers = []; limpiarDet(); }
  function quitar(lista, c) { lista.forEach(function (e) { e.classList.remove(c); }); }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  var escenas = {};

  /* ---------- 1 · Captura: pauta, formulario, lead en el CRM ---------- */
  escenas.captura = {
    reset: function (m) {
      m.classList.remove('tap', 'press', 'ver');
      quitar($$('.cap-ops li', m), 'sel');
      quitar($$('.v-tl li', m), 'on');
      m.setAttribute('data-e', '0');
    },
    jugar: function (m) {
      var ops = $$('.cap-ops li', m), tl = $$('.v-tl li', m);
      (function ciclo() {
        escenas.captura.reset(m);
        t(function () { m.classList.add('tap'); }, 1500);
        t(function () { m.classList.add('press'); }, 2500);
        t(function () { m.classList.remove('press'); m.setAttribute('data-e', '1'); }, 3000);
        t(function () { ops[1].classList.add('sel'); }, 4300);
        t(function () { m.classList.add('ver'); }, 5200);
        t(function () { m.setAttribute('data-e', '2'); }, 8600);
        tl.forEach(function (li, k) { t(function () { li.classList.add('on'); }, 9000 + k * 900); });
        t(ciclo, 15500);
      })();
    },
    fijo: function (m) {
      m.setAttribute('data-e', '1');
      $$('.cap-ops li', m)[1].classList.add('sel');
      m.classList.add('ver');
    }
  };

  /* ---------- 2 · Llamada: Manuela y Andrea, historial en el CRM ---------- */
  escenas.llamada = {
    reset: function (m) {
      quitar($$('.v-m', m), 'on');
      quitar($$('.v-m', m), 'escr');
      m.classList.remove('fin');
      m.setAttribute('data-habla', '');
      m.setAttribute('data-vista', 'trans');
      $$('.v-tabs [data-tab]', m).forEach(function (b) { b.setAttribute('aria-selected', b.getAttribute('data-tab') === 'trans' ? 'true' : 'false'); });
      $('.v-t', m).textContent = '0:00';
    },
    jugar: function (m) {
      var ms = $$('.v-m', m), tm = $('.v-t', m), ini = Date.now(), at = 700;
      escenas.llamada.reset(m);
      (function tick() {
        if (m.classList.contains('fin')) return;
        var s = Math.round((Date.now() - ini) / 1000 * 3);
        tm.textContent = Math.floor(s / 60) + ':' + ('0' + (s % 60)).slice(-2);
        t(tick, 400);
      })();
      ms.forEach(function (li) {
        var quien = li.getAttribute('data-q');
        t(function () { li.classList.add('on', 'escr'); m.setAttribute('data-habla', quien); }, at);
        t(function () { li.classList.remove('escr'); }, at + 800);
        at += 2100;
      });
      t(function () { m.classList.add('fin'); m.setAttribute('data-habla', ''); tm.textContent = '0:38'; }, at);
    },
    fijo: function (m) {
      $$('.v-m', m).forEach(function (li) { li.classList.add('on'); });
      m.classList.add('fin');
      $('.v-t', m).textContent = '0:38';
    }
  };

  /* ---------- 3 · WhatsApp: el agente de IA responde solo ---------- */
  var AG_IDLE = 'Atenta a los mensajes de Andrea.';
  escenas.wa = {
    reset: function (m) {
      var msgs = $$('.wa-b[data-s]', m);
      quitar(msgs, 'on'); quitar(msgs, 'escr'); quitar(msgs, 'visto');
      quitar($$('.v-sis', m), 'on');
      $('.v-sug', m).setAttribute('data-s', 'idle');
      $('.v-sug-t', m).textContent = AG_IDLE;
      $('.fl-cab-t em', m).textContent = 'en línea';
    },
    jugar: function (m) {
      var msgs = $$('.wa-b[data-s]', m), sis = $('.v-sis', m), ag = $('.v-sug', m),
          st = $('.v-sug-t', m), cab = $('.fl-cab-t em', m), at = 600;
      escenas.wa.reset(m);

      function entra(k) {
        t(function () { cab.textContent = 'escribiendo…'; msgs[k].classList.add('on', 'escr'); }, at);
        t(function () { cab.textContent = 'en línea'; msgs[k].classList.remove('escr'); }, at + 1100);
        at += 1500;
      }
      // Manuela lee, escribe (puntos en la burbuja) y responde sin intervención humana
      function responde(k) {
        t(function () { ag.setAttribute('data-s', 'lee'); st.textContent = 'Manuela está leyendo el mensaje…'; }, at);
        at += 900;
        t(function () { ag.setAttribute('data-s', 'escribe'); st.textContent = 'Manuela está escribiendo…'; msgs[k].classList.add('on', 'escr'); }, at);
        at += 1500;
        t(function () { msgs[k].classList.remove('escr'); ag.setAttribute('data-s', 'idle'); st.textContent = AG_IDLE; }, at);
        t(function () { msgs[k].classList.add('visto'); }, at + 800);
        at += 900;
      }

      entra(0); responde(1); entra(2); responde(3); entra(4);
      t(function () { sis.classList.add('on'); ag.setAttribute('data-s', 'listo'); st.textContent = 'Visita agendada. Carlos recibió la ficha de Andrea.'; }, at);
      t(function () { escenas.wa.jugar(m); }, at + 4000);
    },
    fijo: function (m) {
      $$('.wa-b[data-s]', m).forEach(function (x) { x.classList.add('on', 'visto'); });
      $('.v-sis', m).classList.add('on');
    }
  };

  /* ---------- 4 · CRM: llegan leads, se abre la conversación de Manuela ---------- */
  var LEADS = [
    { n: 'Andrea González', f: 'Instagram', p: 'Altos del Parque', h: 2, c: '$1.150.000', b: 'Compra · VIS', e: 'ok', a: 'Carlos R.' },
    { n: 'Camilo Rojas', f: 'Landing', p: 'Torre Norte', h: 3, c: '$1.480.000', b: 'Compra · No VIS', e: 'nuevo', a: 'Sin asignar' },
    { n: 'Laura Mejía', f: 'Facebook', p: 'Parque Sur', h: 2, c: '$1.240.000', b: 'Compra · VIS', e: 'cita', a: 'Diana P.' },
    { n: 'Julián Ortega', f: 'Sitio web', p: 'Altos del Parque', h: 2, c: '$1.100.000', b: 'Compra · VIS', e: 'llam', a: 'Carlos R.' },
    { n: 'Valentina Cárdenas', f: 'Google', p: 'Torre Norte', h: 3, c: '$1.520.000', b: 'Compra · No VIS', e: 'ok', a: 'Diana P.' },
    { n: 'Sebastián Quintero', f: 'WhatsApp', p: 'Parque Sur', h: 2, c: '$1.260.000', b: 'Compra · VIS', e: 'cita', a: 'Carlos R.' },
    { n: 'Daniela Vargas', f: 'Instagram', p: 'Parque Sur', h: 2, c: '$1.180.000', b: 'Compra · VIS' },
    { n: 'Mateo Salazar', f: 'Facebook', p: 'Torre Norte', h: 3, c: '$1.390.000', b: 'Compra · No VIS' },
    { n: 'Paula Restrepo', f: 'Landing', p: 'Altos del Parque', h: 2, c: '$1.050.000', b: 'Compra · VIS' },
    { n: 'Esteban Londoño', f: 'Google', p: 'Parque Sur', h: 3, c: '$1.330.000', b: 'Compra · VIS' },
    { n: 'Natalia Beltrán', f: 'Sitio web', p: 'Torre Norte', h: 2, c: '$1.210.000', b: 'Compra · No VIS' },
    { n: 'Marcela Pardo', f: 'Instagram', p: 'Altos del Parque', h: 2, c: '$1.130.000', b: 'Compra · VIS' },
    { n: 'Santiago Pineda', f: 'WhatsApp', p: 'Parque Sur', h: 3, c: '$1.410.000', b: 'Compra · VIS' },
    { n: 'Juliana Cano', f: 'Facebook', p: 'Altos del Parque', h: 2, c: '$1.080.000', b: 'Compra · VIS' }
  ];
  var ETQ = { nuevo: ['Nuevo', ''], llam: ['En llamada', 'llam'], ok: ['Calificado', 'ok'], cita: ['Con cita', 'cita'] };
  var ASESORES = ['Carlos R.', 'Diana P.'];
  var vivos = {}; // leads que llegaron durante la escena, por índice

  function iniciales(n) { var p = n.split(' '); return (p[0][0] + (p[1] ? p[1][0] : '')).toUpperCase(); }
  function primero(n) { return n.split(' ')[0]; }

  function htmlFila(i, L) {
    var e = ETQ[L.e];
    return '<button type="button" class="crm-fila v-fb" data-i="' + i + '" aria-label="Ver la conversación de Manuela con ' + esc(L.n) + '">' +
      '<span class="crm-av">' + iniciales(L.n) + '</span>' +
      '<span class="crm-q"><b>' + esc(L.n) + '</b><em>' + esc(L.f) + ' · ' + esc(L.p) + '</em></span>' +
      '<span class="crm-et ' + e[1] + '">' + e[0] + '</span>' +
      '<span class="crm-as">' + esc(L.a) + '</span></button>';
  }

  function lineas(L) {
    var f = primero(L.n);
    return [
      ['m', 'Manuela', 'Hola ' + f + ', soy Manuela de ' + L.p + '. ¿Tienes un minuto?'],
      ['a', f, 'Sí, vi el apartamento de ' + L.h + ' habitaciones en ' + L.f + '.'],
      ['m', 'Manuela', 'Perfecto. ¿Qué cuota mensual te queda cómoda?'],
      ['a', f, 'Más o menos ' + L.c + ' al mes.'],
      ['m', 'Manuela', 'Entonces ' + L.p + ' te encaja. ¿Te agendo una visita?']
    ];
  }

  function burbuja(l, escribiendo) {
    var b = document.createElement('div');
    b.className = 'v-m v-m-' + l[0] + ' on' + (escribiendo ? ' escr' : '');
    b.innerHTML = '<em>' + esc(l[1]) + '</em><span class="v-tx">' + esc(l[2]) + '</span><i class="v-dots"><u></u><u></u><u></u></i>';
    return b;
  }

  escenas.crm = {
    iniciar: function (m) {
      if (m._crm) return;
      var lista = $('.v-filas', m);
      m._crm = { lista: lista, tabs: $$('.v-cuenta', m), tot: $('.crm-cont b', m), n: [0, 0, 0], sig: 0, llegaron: 0, abierto: false, vista: -1, tb: null };
    },
    reset: function (m) {
      var s = m._crm;
      s.lista.innerHTML = '<p class="v-vacio"><i aria-hidden="true"></i>Esperando el primer lead…</p>';
      s.n = [0, 0, 0];
      s.sig = 0;
      s.llegaron = 0;
      s.abierto = false;
      s.vista = -1;
      s.tb = null;
      vivos = {};
      escenas.crm.pintar(m);
      m.classList.remove('abierto');
      limpiarDet();
    },
    pintar: function (m) {
      var s = m._crm;
      s.tabs.forEach(function (b, k) { b.textContent = s.n[k]; });
      s.tot.textContent = s.n[0];
    },
    // Cambia el estado del lead en la lista y, si su conversación está abierta, también ahí
    estado: function (m, L, clave) {
      var e = ETQ[clave], det = $('.v-det', m);
      L.e = clave;
      $('.crm-et', L.fila).className = 'crm-et ' + e[1];
      $('.crm-et', L.fila).textContent = e[0];
      $('.crm-as', L.fila).textContent = L.a;
      if (m._crm.vista !== L.idx) return;
      var et = $('.v-lcab .crm-et', det);
      et.className = 'crm-et ' + e[1];
      et.textContent = e[0];
      det.classList.toggle('envivo', clave === 'llam');
      var esp = $('.v-espera', det);
      if (esp) esp.textContent = 'Manuela está llamando…';
    },
    // Avanza la conversación abierta en tiempo real
    vivo: function (m, L, ev) {
      var s = m._crm;
      if (s.vista !== L.idx) return;
      var det = $('.v-det', m), chat = $('.v-chat', det);
      if (ev === 'escribe') {
        var esp = $('.v-espera', chat);
        if (esp) esp.parentNode.removeChild(esp);
        s.tb = burbuja(lineas(L)[L.tec], true);
        chat.appendChild(s.tb);
      } else if (ev === 'dice') {
        if (s.tb) s.tb.classList.remove('escr');
        s.tb = null;
      } else if (ev === 'fin') {
        $('.v-pie-det', det).classList.add('on');
      }
    },
    llega: function (m) {
      var s = m._crm;
      var vacio = $('.v-vacio', s.lista);
      if (vacio) vacio.parentNode.removeChild(vacio);
      var idx = s.sig % LEADS.length, base = LEADS[idx];
      s.sig += 1;
      s.llegaron += 1;
      var L = { n: base.n, f: base.f, p: base.p, h: base.h, c: base.c, b: base.b, e: 'nuevo', a: 'Sin asignar' };
      vivos[idx] = L;
      var li = document.createElement('div');
      li.className = 'v-li nueva';
      li.innerHTML = htmlFila(idx, L);
      s.lista.insertBefore(li, s.lista.firstChild);
      void li.offsetWidth;
      li.classList.add('entra');
      s.n[0] += 1;
      escenas.crm.pintar(m);
      var todas = $$('.v-li', s.lista);
      if (todas.length > 6) {
        var ult = todas[todas.length - 1];
        ult.classList.add('sale');
        t(function () { if (ult.parentNode) ult.parentNode.removeChild(ult); }, 500);
      }
      t(function () { li.classList.remove('nueva'); }, 1800);
      L.fila = $('.crm-fila', li); L.idx = idx; L.msgs = []; L.tec = -1; L.fin = false;
      escenas.crm.guion(m, idx, L);
    },
    // La llamada de cada lead avanza sola, esté o no abierta su conversación
    guion: function (m, idx, L) {
      var s = m._crm, lin = lineas(L), cita = (idx % 3) === 0, at = 1800;
      t(function () { escenas.crm.estado(m, L, 'llam'); }, at);
      at += 600;
      lin.forEach(function (_, k) {
        t(function () { L.tec = k; escenas.crm.vivo(m, L, 'escribe'); }, at);
        at += 1000;
        t(function () { L.tec = -1; L.msgs.push(k); escenas.crm.vivo(m, L, 'dice'); }, at);
        at += 1400;
      });
      t(function () {
        L.a = ASESORES[idx % 2];
        L.fin = true;
        escenas.crm.estado(m, L, cita ? 'cita' : 'ok');
        s.n[1] += 1;
        if (cita) s.n[2] += 1;
        escenas.crm.pintar(m);
        escenas.crm.vivo(m, L, 'fin');
      }, at);
    },
    jugar: function (m) {
      escenas.crm.iniciar(m);
      escenas.crm.reset(m);
      // La lista empieza vacía, se va llenando y, cuando ya está llena un rato, vuelve a empezar
      t(function ronda() {
        var s = m._crm;
        if (s.llegaron >= 9) {
          if (s.abierto) t(ronda, 2000);
          else t(function () { limpiar(); escenas.crm.jugar(m); }, 14000);
          return;
        }
        escenas.crm.llega(m);
        t(ronda, 5000);
      }, 1800);
    },
    fijo: function (m) { escenas.crm.iniciar(m); },
    abrir: function (m, i) {
      var s = m._crm;
      var L = vivos[i];
      if (!L) return;
      var det = $('.v-det', m);
      var e = ETQ[L.e];
      s.abierto = true;
      s.vista = i;
      s.tb = null;
      det.classList.toggle('envivo', L.e === 'llam');
      det.innerHTML =
        '<button type="button" class="v-atras"><svg class="ico" aria-hidden="true"><use href="#i-left"/></svg>Todos los leads</button>' +
        '<div class="v-lcab"><span class="crm-av">' + iniciales(L.n) + '</span>' +
        '<span class="crm-q"><b>' + esc(L.n) + '</b><em>' + esc(L.f) + ' · ' + esc(L.p) + '</em></span>' +
        '<span class="crm-et ' + e[1] + '">' + e[0] + '</span></div>' +
        '<div class="v-chips"><span>' + esc(L.b) + '</span><span>' + L.h + ' habitaciones</span><span>Cuota ' + esc(L.c) + '</span></div>' +
        '<p class="v-et-t"><i class="fl-onda" aria-hidden="true"><u></u><u></u><u></u><u></u><u></u></i>Conversación con Manuela<span class="v-envivo"><i aria-hidden="true"></i>En vivo</span></p>' +
        '<div class="v-chat" aria-live="polite"></div>' +
        '<p class="v-pie v-pie-det' + (L.fin ? ' on' : '') + '"><svg class="ico" aria-hidden="true"><use href="#i-check"/></svg>Guardado en la ficha de ' + esc(primero(L.n)) + '</p>';
      m.classList.add('abierto');
      // Lo que ya se dijo aparece completo; lo que falta sigue llegando en tiempo real
      var chat = $('.v-chat', det), lin = lineas(L);
      L.msgs.forEach(function (k) { chat.appendChild(burbuja(lin[k], false)); });
      if (L.tec >= 0) { s.tb = burbuja(lin[L.tec], true); chat.appendChild(s.tb); }
      else if (!L.msgs.length) chat.innerHTML = '<p class="v-espera">' + (L.e === 'nuevo' ? 'Manuela llamará en unos segundos…' : 'Manuela está llamando…') + '</p>';
    },
    cerrar: function (m) {
      m._crm.abierto = false;
      m._crm.vista = -1;
      m.classList.remove('abierto');
      limpiarDet();
    }
  };

  /* ---------- 6 · Agenda: antes y después con barra deslizable ---------- */
  function suave(x) { return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2; }
  // Mueve la barra de a poco; usa los mismos temporizadores para que se cancele al cambiar de panel
  function deslizar(m, de, a, dur, espera) {
    t(function () {
      var ini = Date.now();
      (function paso() {
        var k = Math.min(1, (Date.now() - ini) / dur);
        escenas.cal.poner(m, de + (a - de) * suave(k));
        if (k < 1) t(paso, 16);
      })();
    }, espera);
  }

  escenas.cal = {
    poner: function (m, p) {
      var ba = $('.cal-ba', m);
      p = Math.max(0, Math.min(100, p));
      ba.style.setProperty('--p', p + '%');
      $('.cal-asa', ba).setAttribute('aria-valuenow', String(Math.round(p)));
      $('.crm-cont b', m).textContent = p > 50 ? '3' : '14';
      m._calp = p;
      $$('.cal-sb', m).forEach(function (b) { b.setAttribute('aria-pressed', String((b.getAttribute('data-v') === 'antes') === (p > 50))); });
    },
    reset: function (m) { escenas.cal.poner(m, 100); },
    jugar: function (m) {
      escenas.cal.reset(m);
      deslizar(m, 100, 0, 2600, 1500);
      deslizar(m, 0, 50, 1100, 4700);
    },
    fijo: function (m) { escenas.cal.poner(m, 50); }
  };

  /* ---------- 5 · Panel del gerente: los números se actualizan en vivo ---------- */
  // Arranca en un punto de la semana y llega a los valores finales (48 de 52, 1 min 40 s, 14 y 11 citas)
  var GER = { ok: 40, tot: 44, tmp: 124, h: 0.6, citas: [10, 8], ticks: 8 };

  function tiempo(s) { return Math.floor(s / 60) + ' min ' + ('0' + (s % 60)).slice(-2) + ' s'; }
  function destello(el) {
    el.classList.remove('g-flash');
    void el.offsetWidth;
    el.classList.add('g-flash');
  }

  escenas.ger = {
    pintar: function (m, d) {
      $('.g-ok', m).textContent = d.ok;
      $('.g-tot', m).textContent = d.tot;
      $('.g-tmp', m).textContent = tiempo(d.tmp);
      $('.ger-barras .hoy', m).style.setProperty('--h', d.h);
      $$('.g-c', m).forEach(function (el, k) { el.textContent = d.citas[k] + ' citas'; });
    },
    reset: function (m) {
      m._ger = { ok: GER.ok, tot: GER.tot, tmp: GER.tmp, h: GER.h, citas: GER.citas.slice() };
      escenas.ger.pintar(m, m._ger);
    },
    jugar: function (m) {
      escenas.ger.reset(m);
      var d = m._ger, cs = $$('.g-c', m);
      for (var i = 0; i < GER.ticks; i++) {
        (function (i) {
          var base = 900 + i * 1100;
          // Entra un lead nuevo
          t(function () { d.tot += 1; $('.g-tot', m).textContent = d.tot; destello($('.g-tot', m)); }, base);
          // Se contacta a tiempo: sube el total, baja el tiempo de respuesta y crece la barra de hoy
          t(function () {
            d.ok += 1; d.tmp -= 3; d.h = Math.min(1, d.h + 0.05);
            $('.g-ok', m).textContent = d.ok; destello($('.g-ok', m));
            $('.g-tmp', m).textContent = tiempo(d.tmp);
            $('.ger-barras .hoy', m).style.setProperty('--h', d.h);
          }, base + 550);
          // Un asesor suma una cita: Carlos en los ticks impares (+4), Diana en los pares desde el 2 (+3)
          var k = i % 2 === 1 ? 0 : (i >= 2 ? 1 : -1);
          if (k >= 0) t(function () { d.citas[k] += 1; cs[k].textContent = d.citas[k] + ' citas'; destello(cs[k]); }, base + 800);
        })(i);
      }
      t(function () { escenas.ger.jugar(m); }, 900 + GER.ticks * 1100 + 3500);
    },
    fijo: function () {}
  };

  /* ---------- Control de escenas ---------- */
  function activo() { return mocks.filter(function (x) { return x.classList.contains('is-on'); })[0]; }

  function arrancar(m, nombre) {
    limpiar();
    corriendo = { m: m, n: nombre };
    if (reducir) { escenas[nombre].fijo(m); return; }
    m.classList.add('vivo');
    escenas[nombre].jugar(m);
  }
  function parar() { limpiar(); corriendo = null; }
  function sync() {
    var m = activo();
    var nombre = m && m.getAttribute('data-escena');
    if (corriendo && (!visible || !m || corriendo.m !== m)) parar();
    if (visible && m && nombre && escenas[nombre] && !corriendo) arrancar(m, nombre);
  }

  if ('MutationObserver' in window) {
    var mo = new MutationObserver(sync);
    mocks.forEach(function (m) { mo.observe(m, { attributes: true, attributeFilter: ['class'] }); });
  }
  if ('IntersectionObserver' in window && ventana) {
    new IntersectionObserver(function (es) {
      es.forEach(function (e) { visible = e.isIntersecting; sync(); });
    }, { threshold: 0.45 }).observe(ventana);
  } else {
    visible = true; sync();
  }

  /* ---------- Controles dentro de los paneles ---------- */
  var mLlam = $('#fl-m1'), mCrm = $('#fl-m3');

  if (mLlam) {
    mLlam.addEventListener('click', function (e) {
      var tab = e.target.closest('[data-tab]');
      if (tab) {
        mLlam.setAttribute('data-vista', tab.getAttribute('data-tab'));
        $$('.v-tabs [data-tab]', mLlam).forEach(function (b) { b.setAttribute('aria-selected', b === tab ? 'true' : 'false'); });
        return;
      }
      if (e.target.closest('.v-rep')) {
        limpiar();
        corriendo = { m: mLlam, n: 'llamada' };
        if (reducir) escenas.llamada.fijo(mLlam); else escenas.llamada.jugar(mLlam);
      }
    });
  }

  // Barra del calendario: se arrastra con el dedo o el mouse, y con las flechas del teclado
  var mCal = $('#fl-m5');
  if (mCal) {
    var ba = $('.cal-ba', mCal), asa = $('.cal-asa', mCal), arrastrando = false;
    var desde = function (x) {
      var r = ba.getBoundingClientRect();
      escenas.cal.poner(mCal, (x - r.left) / r.width * 100);
    };
    var tomar = function () { if (corriendo && corriendo.m === mCal) limpiar(); };
    $('.cal-seg', mCal).addEventListener('click', function (e) {
      var b = e.target.closest('.cal-sb');
      if (!b) return;
      tomar();
      deslizar(mCal, mCal._calp == null ? 50 : mCal._calp, b.getAttribute('data-v') === 'antes' ? 100 : 0, 700, 0);
    });
    ba.addEventListener('pointerdown', function (e) {
      if (e.button) return;
      tomar();
      arrastrando = true;
      ba.setPointerCapture(e.pointerId);
      desde(e.clientX);
    });
    ba.addEventListener('pointermove', function (e) { if (arrastrando) desde(e.clientX); });
    ['pointerup', 'pointercancel'].forEach(function (n) { ba.addEventListener(n, function () { arrastrando = false; }); });
    asa.addEventListener('keydown', function (e) {
      var p = parseFloat(asa.getAttribute('aria-valuenow')), paso = e.shiftKey ? 20 : 5, nuevo = null;
      if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') nuevo = p - paso;
      else if (e.key === 'ArrowRight' || e.key === 'ArrowUp') nuevo = p + paso;
      else if (e.key === 'Home') nuevo = 0;
      else if (e.key === 'End') nuevo = 100;
      if (nuevo === null) return;
      e.preventDefault();
      tomar();
      escenas.cal.poner(mCal, nuevo);
    });
  }

  if (mCrm) {
    mCrm.addEventListener('click', function (e) {
      escenas.crm.iniciar(mCrm);
      var fila = e.target.closest('.v-fb');
      if (fila) { escenas.crm.abrir(mCrm, parseInt(fila.getAttribute('data-i'), 10)); return; }
      if (e.target.closest('.v-atras')) escenas.crm.cerrar(mCrm);
    });
  }
})();
