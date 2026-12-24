/* La ciudad que amanece: fondo de la presentación y de la página de inscripción. Sin librerías.
   ciudad(lienzo de 1920x1080, {meta: función que devuelve 0 (noche) a 1 (amanecer), inicio, paso, fijo}). */
window.ciudad = function (lienzo, opciones) {
  'use strict';
  var g = lienzo.getContext('2d'), sem = 7, R = function (a, b) { sem = (sem * 16807) % 2147483647; return a + sem / 2147483647 * (b - a); };
  var CIELO = [['#060b18', '#0d1830', '#22304f'], ['#10142c', '#33244a', '#8a3d4d'], ['#1c2c50', '#8a4658', '#ff9a68']];
  var hex = function (h) { return [1, 3, 5].map(function (i) { return parseInt(h.substr(i, 2), 16); }); };
  function mez(i, t) { var k = t < .5 ? 0 : 1, u = (t - k * .5) * 2, a = hex(CIELO[k][i]), b = hex(CIELO[k + 1][i]); return 'rgb(' + a.map(function (x, j) { return Math.round(x + (b[j] - x) * u); }) + ')'; }
  var capas = [[.35, 230, 400, 46, 84], [.65, 170, 330, 60, 110], [1, 90, 240, 84, 150]].map(function (c, n) {
    var x = -60, ed = [];
    while (x < 2080) { var w = R(c[3], c[4]), h = R(c[1], c[2]), v = []; for (var yy = 18; yy < h - 14; yy += 23) for (var xx = 11; xx < w - 15; xx += 19) v.push([xx, yy, R(0, 1), R(0, 6)]); ed.push({ x: x, w: w, h: h, v: v }); x += w + R(3, 20); }
    return { z: c[0], ed: ed, n: n };
  });
  var estrellas = Array.from({ length: 130 }, function () { return [R(0, 1920), R(0, 620), R(.6, 2), R(0, 6)]; });
  var luces = Array.from({ length: 11 }, function () { return { t: R(0, 1), v: R(.0016, .004), x: R(-200, 1900), dx: R(240, 760), y: R(120, 560) }; });
  var T = 0, am = opciones.inicio || 0;
  function fondo() {
    T += .033; am += (opciones.meta() - am) * (opciones.fijo ? 1 : opciones.paso || .03);
    var gr = g.createLinearGradient(0, 0, 0, 1080); gr.addColorStop(0, mez(0, am)); gr.addColorStop(.55, mez(1, am)); gr.addColorStop(.95, mez(2, am)); g.fillStyle = gr; g.fillRect(0, 0, 1920, 1080);
    if (am < .8) { g.fillStyle = '#fff'; estrellas.forEach(function (e) { g.globalAlpha = (1 - am / .8) * (.35 + .4 * Math.abs(Math.sin(T + e[3]))); g.beginPath(); g.arc(e[0], e[1], e[2], 0, 6.3); g.fill(); }); g.globalAlpha = 1; }
    var sy = 1010 - am * 260, s = g.createRadialGradient(960, sy, 0, 960, sy, 760); s.addColorStop(0, 'rgba(255,190,130,' + (.12 + am * .6) + ')'); s.addColorStop(1, 'rgba(255,120,90,0)'); g.fillStyle = s; g.fillRect(0, 0, 1920, 1080);
    capas.forEach(function (c) {
      var dx = Math.sin(T * .06) * 16 * c.z - am * 70 * c.z;
      c.ed.forEach(function (e) {
        var y = 1080 - e.h; g.fillStyle = ['#1d2b48', '#14203a', '#0b1427'][c.n]; g.fillRect(e.x + dx, y, e.w, e.h);
        g.fillStyle = 'rgba(255,170,130,' + (.1 + am * .3) + ')'; g.fillRect(e.x + dx, y, e.w, 2);
        e.v.forEach(function (v) { if (v[2] < .07 + am * .68) { g.globalAlpha = (.35 + .55 * c.z) * (.78 + .22 * Math.sin(T * .8 + v[3])); g.fillStyle = v[2] % .1 < .03 ? '#ff7d66' : '#ffd79c'; } else { g.globalAlpha = .5; g.fillStyle = '#0a1122'; } g.fillRect(e.x + dx + v[0], y + v[1], 8, 11); });
        g.globalAlpha = 1;
      });
    });
    /* leads que llegan: luces que viajan hasta una ventana */
    luces.forEach(function (l) {
      l.t += l.v; if (l.t > 1.15) { l.t = 0; l.x = R(-200, 1900); l.dx = R(240, 760); l.y = R(120, 560); }
      for (var i = 0; i < 16; i++) { var u = l.t - i * .011; if (u < 0 || u > 1) continue; g.globalAlpha = (1 - i / 16) * .75; g.fillStyle = i ? '#ff8468' : '#fff2de'; g.beginPath(); g.arc(l.x + l.dx * u, 960 - Math.sin(u * Math.PI) * l.y, 4.5 - i * .22, 0, 6.3); g.fill(); }
    });
    g.globalAlpha = 1;
  }

  (function bucle() { if (!opciones.pausa || !opciones.pausa()) fondo(); if (!opciones.fijo) setTimeout(bucle, 33); })();
  if (opciones.fijo) setInterval(fondo, 400);
};
