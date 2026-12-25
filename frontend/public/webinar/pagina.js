/* Página del webinar: inscripción (y pedido de piloto con ?quiero=piloto), calendario y calculadora. Sin librerías. */
(function () {
  'use strict';
  var $ = function (s, r) { return (r || document).querySelector(s); }, $$ = function (s, r) { return [].slice.call((r || document).querySelectorAll(s)); };
  var W = window.WEBINAR, LOCAL = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
  var API = LOCAL ? (new URLSearchParams(location.search).get('api') === 'local' ? 'http://127.0.0.1:8100' : '') : 'https://machea-api.onrender.com';
  /* Clave pública (anon) de la base, la misma de la portada: solo puede llamar a solicitar_demo, no leer datos. */
  var BD = 'https://ndfsrstnzttbmcxukixw.supabase.co', ANON = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im5kZnNyc3RuenR0Ym1jeHVraXh3Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTEzMDU2NzcsImV4cCI6MjEwNjg4MTY3N30.rs6s2sgh6a7v6PiNqlcmpyATmf9_byjK_ilshg6qBGQ';
  var dias = W.dias.map(function (d) { return new Date(d); }), fin = new Date(+dias[1] + W.minutos * 6e4);
  var piloto = new URLSearchParams(location.search).get('quiero') === 'piloto' || Date.now() > +fin;
  var quieto = matchMedia('(prefers-reduced-motion:reduce)').matches;

  /* ---------- ciudad ---------- */
  var luz = piloto ? .8 : .42, visible = true;
  window.ciudad($('#cielo'), { meta: function () { return luz; }, inicio: quieto ? luz : 0, paso: .008, fijo: quieto, pausa: function () { return !visible; } });
  if (window.IntersectionObserver) new IntersectionObserver(function (e) { visible = e[0].isIntersecting; }).observe($('.hero'));

  /* ---------- fechas ---------- */
  var ZONA = { timeZone: 'America/Bogota' };
  function f(d, o) { return d.toLocaleString('es-CO', Object.assign({}, ZONA, o)); }
  $$('[data-dia]').forEach(function (e) { e.textContent = f(dias[+e.dataset.dia], { weekday: 'long' }) + ' ' + f(dias[+e.dataset.dia], { day: 'numeric', month: 'long' }); });
  $$('[data-hora]').forEach(function (e) { var i = +e.dataset.hora; e.textContent = f(dias[i], { hour: 'numeric', minute: '2-digit' }) + ', hora de Colombia · ' + W.minutos + ' min'; });
  function falta() {
    var s = Math.floor((dias[0] - Date.now()) / 1000), d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60);
    $('#falta').innerHTML = s > 0 ? 'Empieza en <b>' + (d ? d + (d === 1 ? ' día, ' : ' días, ') : '') + h + ' h y ' + m + ' min</b>' : '<b>Estamos en vivo estos días.</b> Inscríbete y te llega el enlace.';
  }
  falta(); setInterval(falta, 30000);

  /* ---------- modo piloto ---------- */
  if (piloto) {
    $$('[data-modo]').forEach(function (e) { e.hidden = e.dataset.modo !== 'piloto'; });
    document.title = 'Pide tu piloto de 25 días · Machea';
    $('#tform').textContent = 'Pide tu piloto'; $('#sform').textContent = 'Te contactamos en horario hábil para acordar el inicio.'; $('#enviar').textContent = 'Pedir mi piloto';
    $('#tacepto').firstChild.textContent = 'Autorizo a Machea a usar mis datos y a contactarme para el piloto, según la ';
    $('#tfin').innerHTML = 'Compruébalo <em>con tus leads</em>'; $('#bfin').textContent = 'Pedir mi piloto';
  }

  /* ---------- inscripción ---------- */
  var form = $('form'), error = $('#error');
  function mal(campo, texto) { error.textContent = texto; error.hidden = false; if (campo) { campo.setAttribute('aria-invalid', 'true'); campo.focus(); } return null; }
  function leer() {
    $$('[aria-invalid]', form).forEach(function (i) { i.removeAttribute('aria-invalid'); }); error.hidden = true;
    var v = function (n) { return form.elements[n].value.trim(); }, tel = v('telefono').replace(/\D/g, '').replace(/^57(?=3\d{9}$)/, '');
    if (v('nombre').length < 2) return mal(form.elements.nombre, 'Escribe tu nombre.');
    if (v('empresa').length < 2) return mal(form.elements.empresa, 'Escribe el nombre de tu empresa.');
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v('correo'))) return mal(form.elements.correo, 'Revisa tu correo, por ejemplo laura@tuempresa.com.');
    if (!/^3\d{9}$/.test(tel)) return mal(form.elements.telefono, 'Escribe tu celular de 10 dígitos, empieza por 3.');
    if (!form.elements.acepto.checked) return mal(form.elements.acepto, 'Marca la autorización para poder ' + (piloto ? 'contactarte.' : 'inscribirte.'));
    var o = { pagina: '/webinar/' }; new URLSearchParams(location.search).forEach(function (x, k) { if (/^utm_/.test(k)) o[k] = x.slice(0, 80); });
    return { nombre: v('nombre'), empresa: v('empresa'), sector: v('sector'), correo: v('correo').toLowerCase(), telefono: tel, quiere: piloto ? 'piloto' : 'webinar', acepto: true, acepta_contacto: piloto || form.elements.acepta_contacto.checked, origen: o, website: form.elements.website.value };
  }
  function pedir(url, cuerpo, ms, cab) {
    var c = new AbortController(), t = setTimeout(function () { c.abort(); }, ms);
    return fetch(url, { method: 'POST', signal: c.signal, headers: Object.assign({ 'Content-Type': 'application/json' }, cab), body: JSON.stringify(cuerpo) }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) { var e = new Error(typeof j.detail === 'string' ? j.detail : 'HTTP ' + r.status); e.http = r.status; throw e; } return j; });
    }).finally(function () { clearTimeout(t); });
  }
  /* Primero el servidor (guarda y envía el correo). Si no responde, el camino de la portada: la inscripción no se pierde. */
  function guardar(d) {
    if (LOCAL && !API) return new Promise(function (ok) { setTimeout(function () { ok({ correo: true }); }, 500); });
    return pedir(API + '/api/webinar/inscripcion', d, 14000).catch(function (e) {
      if (e.http === 400 || e.http === 422 || e.http === 429 || LOCAL) throw e;
      return pedir(BD + '/rest/v1/rpc/solicitar_demo', { p_nombre: d.nombre, p_telefono: d.telefono, p_correo: d.correo, p_empresa: d.empresa, p_tipo_empresa: d.sector,
        p_problema: d.quiere === 'piloto' ? 'Pidió el piloto desde el webinar' : 'Inscripción al webinar ' + W.edicion,
        p_origen: Object.assign({}, d.origen, { quiere: d.quiere, acepta_contacto: d.acepta_contacto }) }, 14000, { apikey: ANON, Authorization: 'Bearer ' + ANON }).then(function () { return { correo: false }; }, function (x) { x.http = 0; throw x; });
    });
  }
  var despierto = false;
  form.addEventListener('focusin', function () { if (!despierto && API) { despierto = true; fetch(API + '/api/health', { mode: 'no-cors' }).catch(function () {}); } });
  form.addEventListener('submit', function (ev) {
    ev.preventDefault(); var b = $('#enviar'), d = leer(); if (!d || b.disabled) return;
    var antes = b.textContent; b.disabled = true; b.textContent = 'Guardando…';
    guardar(d).then(function (r) { listo(d, r.correo); }, function (e) { b.disabled = false; b.textContent = antes; mal(null, e.http ? e.message : 'No pudimos guardar tus datos. Intenta otra vez o escríbenos a direccion@machea.co.'); });
  });
  function listo(d, correo) {
    luz = 1; form.hidden = true;
    $('#tlisto').textContent = 'Listo, ' + d.nombre.split(/\s+/)[0] + '.';
    $('#plisto').textContent = piloto ? 'Recibimos el pedido de ' + d.empresa + '. Te contactamos en horario hábil para acordar el inicio.' : correo ? 'Tu cupo está apartado. Te enviamos la confirmación a ' + d.correo + '. Si no la ves, revisa la carpeta de no deseados.' : 'Tu cupo está apartado. Agrega las dos sesiones a tu calendario para que no se te pasen.';
    $('#acciones').hidden = piloto; $('#listo').hidden = false; $('#listo').focus();
  }

  /* ---------- calendario e invitación ---------- */
  function z(d) { return d.toISOString().replace(/[-:]|\.\d{3}/g, ''); }
  $('#ics').addEventListener('click', function () {
    var sala = W.sala || 'https://www.machea.co/webinar/', l = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Machea//Webinar//ES', 'METHOD:PUBLISH'];
    dias.forEach(function (d, i) { l.push('BEGIN:VEVENT', 'UID:webinar-' + W.edicion + '-' + (i + 1) + '@machea.co', 'DTSTAMP:' + z(new Date()), 'DTSTART:' + z(d), 'DTEND:' + z(new Date(+d + W.minutos * 6e4)), 'SUMMARY:Del lead al cierre · Día ' + (i + 1) + ' (Machea)', 'DESCRIPTION:Webinar en vivo. Enlace: ' + sala, 'LOCATION:' + sala, 'BEGIN:VALARM', 'TRIGGER:-PT15M', 'ACTION:DISPLAY', 'DESCRIPTION:Empieza en 15 minutos', 'END:VALARM', 'END:VEVENT'); });
    l.push('END:VCALENDAR');
    var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([l.join('\r\n')], { type: 'text/calendar' })); a.download = 'webinar-machea.ics'; a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 5000);
  });
  $('#invitar').href = 'https://wa.me/?text=' + encodeURIComponent('Me inscribí a este webinar gratis de Machea para vender más vivienda con IA. Son dos días en vivo, ¿vamos juntos? https://www.machea.co/webinar/');

  /* ---------- programa por sector ---------- */
  function sector(s) { $$('.conm button').forEach(function (b) { b.setAttribute('aria-pressed', b.dataset.s === s); }); $$('.jor p[data-c]').forEach(function (p) { p.textContent = p.dataset[s]; }); }
  $$('.conm button').forEach(function (b) { b.addEventListener('click', function () { sector(b.dataset.s); }); });
  $$('[name=sector]').forEach(function (r) { r.addEventListener('change', function () { sector(r.value === 'inmobiliaria' ? 'm' : 'c'); }); });

  /* ---------- calculadora ---------- */
  var NOM = ['Leads', 'Contactados', 'Calificados', 'Visitas', 'Ventas'], PASO = ['contactar más leads', 'traer leads que sí califiquen', 'lograr que lleguen a la visita', 'cerrar mejor después de la visita'];
  $('#barras').innerHTML = NOM.map(function () { return '<div><i></i><span></span></div>'; }).join('');
  function n(x) { return x.toLocaleString('es-CO', { maximumFractionDigits: x < 10 ? 1 : 0 }); }
  function calcular() {
    var v = {}; $$('.calc input').forEach(function (i) { v[i.dataset.k] = +i.value; $('output', i.parentNode).textContent = i.dataset.k === 'leads' ? n(+i.value) : i.value + ' %'; });
    var a = [v.leads], mayor = 0; for (var k = 0; k < 4; k++) { a.push(a[k] * v[k] / 100); if (a[k] - a[k + 1] > a[mayor] - a[mayor + 1]) mayor = k; }
    $$('#barras div').forEach(function (d, i) { $('i', d).style.width = 28 + 72 * Math.sqrt(a[i] / v.leads) + '%'; $('span', d).textContent = NOM[i] + ': ' + n(a[i]); });
    var mult = 1; for (k = 0; k < 4; k++) mult *= Math.min(1, v[k] * 1.2 / 100) / (v[k] / 100);
    $('#halla').innerHTML = 'Empieza por aquí: <b>' + PASO[mayor] + '</b>. Si cada paso mejorara un 20 %, pasarías de ' + n(a[4]) + ' a <b>' + n(a[4] * mult) + ' ventas</b> con los mismos leads.';
  }
  $$('.calc input').forEach(function (i) { i.addEventListener('input', calcular); }); calcular();
})();
