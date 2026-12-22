/* Paso a paso: cambia el paso activo, la ventana de la derecha y el contador.
   Avanza solo una vez (1 a 4) cuando la sección está a la vista; se detiene si la persona toca algo o pasa el cursor. */
(function () {
  var g = document.getElementById('flujo');
  if (!g) return;

  var items = [].slice.call(g.querySelectorAll('.fl-item'));
  var mocks = [].slice.call(g.querySelectorAll('.fl-mock'));
  var cuenta = document.getElementById('flCuenta');
  var sig = document.getElementById('flSig');
  var n = items.length;
  var actual = 0;
  var reducir = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  var manual = false;

  g.classList.add('js');

  function reiniciarBarra() {
    g.classList.remove('auto');
    if (manual || reducir || !g.classList.contains('vista')) return;
    void g.offsetWidth; // reinicia la animación de la barra lateral
    g.classList.add('auto');
  }

  function ir(i) {
    actual = (i + n) % n;
    items.forEach(function (it, k) {
      var on = k === actual;
      it.classList.toggle('is-on', on);
      it.querySelector('.fl-btn').setAttribute('aria-expanded', on ? 'true' : 'false');
    });
    mocks.forEach(function (m, k) { m.classList.toggle('is-on', k === actual); });
    if (cuenta) cuenta.textContent = (actual + 1) + ' / ' + n;
    reiniciarBarra();
  }

  function tocar(i) {
    manual = true; // la persona manda: se apaga el avance automático
    g.classList.remove('auto');
    ir(i);
  }

  items.forEach(function (it, k) {
    it.querySelector('.fl-btn').addEventListener('click', function () { tocar(k); });
  });
  if (sig) sig.addEventListener('click', function () { tocar(actual + 1); });

  // La barra lateral termina: pasa al siguiente paso (sin volver al primero)
  g.addEventListener('animationend', function (e) {
    if (e.animationName !== 'flrail' || manual) return;
    if (actual < n - 1) ir(actual + 1);
  });

  // Si la persona toca algo dentro de la ventana (pestañas, repetir, un lead), se apaga el avance automático
  var vent = g.querySelector('.fl-ventana');
  if (vent) vent.addEventListener('click', function () { manual = true; g.classList.remove('auto'); });

  // Pausa mientras el cursor o el foco están dentro
  function pausa(on) { g.classList.toggle('pausa', on); }
  g.addEventListener('mouseenter', function () { pausa(true); });
  g.addEventListener('mouseleave', function () { pausa(false); });
  g.addEventListener('focusin', function () { pausa(true); });
  g.addEventListener('focusout', function () { pausa(false); });

  // Empieza cuando la sección se ve; pausa si sale de la pantalla
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(function (es) {
      es.forEach(function (e) {
        if (e.isIntersecting) {
          if (!g.classList.contains('vista')) { g.classList.add('vista'); reiniciarBarra(); }
          pausa(false);
        } else {
          pausa(true);
        }
      });
    }, { threshold: 0.4 }).observe(g);
  } else {
    g.classList.add('vista');
  }
})();
