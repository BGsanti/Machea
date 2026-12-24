(function () {
  "use strict";
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var base = window.__BASE__ || "";

  /* Tema claro / oscuro */
  $(".tema").addEventListener("click", function () {
    var h = document.documentElement;
    var n = h.dataset.theme === "light" ? "dark" : "light";
    h.dataset.theme = n;
    try { localStorage.setItem("machea-docs-tema", n); } catch (e) {}
  });

  /* Menú en móvil */
  var capa = $(".capa"), burger = $(".burger");
  function menu(abrir) {
    document.body.classList.toggle("menu", abrir);
    capa.hidden = !abrir;
    burger.setAttribute("aria-expanded", String(abrir));
  }
  burger.addEventListener("click", function () { menu(!document.body.classList.contains("menu")); });
  capa.addEventListener("click", function () { menu(false); });

  /* Tablas con desplazamiento propio y botón de copiar en el código */
  $$("article table").forEach(function (t) {
    var w = document.createElement("div");
    w.className = "tabla";
    t.parentNode.insertBefore(w, t);
    w.appendChild(t);
  });
  $$(".codehilite").forEach(function (bloque) {
    var b = document.createElement("button");
    b.type = "button"; b.className = "copiar"; b.textContent = "Copiar";
    b.addEventListener("click", function () {
      var texto = $("pre", bloque).innerText;
      var listo = function () { b.textContent = "Copiado"; b.classList.add("ok"); setTimeout(function () { b.textContent = "Copiar"; b.classList.remove("ok"); }, 1600); };
      if (navigator.clipboard) navigator.clipboard.writeText(texto).then(listo, function () {});
      else { var a = document.createElement("textarea"); a.value = texto; document.body.appendChild(a); a.select(); try { document.execCommand("copy"); listo(); } catch (e) {} a.remove(); }
    });
    bloque.appendChild(b);
  });

  /* Índice lateral: marca la sección visible */
  var enlaces = $$(".der a");
  if (enlaces.length && "IntersectionObserver" in window) {
    var mapa = {};
    enlaces.forEach(function (a) { mapa[a.getAttribute("href").slice(1)] = a; });
    var vistos = {};
    var obs = new IntersectionObserver(function (entradas) {
      entradas.forEach(function (e) { vistos[e.target.id] = e.isIntersecting; });
      var primero = null;
      Object.keys(mapa).forEach(function (id) { if (!primero && vistos[id]) primero = id; });
      if (primero) { enlaces.forEach(function (a) { a.classList.remove("on"); }); mapa[primero].classList.add("on"); }
    }, { rootMargin: "-70px 0px -65% 0px" });
    Object.keys(mapa).forEach(function (id) { var el = document.getElementById(id); if (el) obs.observe(el); });
  }

  /* Buscador */
  var modal = $(".modal"), campo = $(".modal input"), lista = $(".res"), indice = window.__DOCS_INDEX__ || [], sel = 0;
  function sinTildes(s) { return s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase(); }
  function esc(s) { return s.replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function abrir() { modal.hidden = false; campo.value = ""; pintar(""); campo.focus(); }
  function cerrar() { modal.hidden = true; }
  function resaltar(texto, palabras) {
    var seguro = esc(texto);
    palabras.forEach(function (p) {
      if (!p) return;
      var re = new RegExp("(" + p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + ")", "ig");
      seguro = seguro.replace(re, "<mark>$1</mark>");
    });
    return seguro;
  }
  function fragmento(pagina, palabras) {
    var plano = sinTildes(pagina.x), pos = -1;
    for (var i = 0; i < palabras.length && pos < 0; i++) pos = plano.indexOf(palabras[i]);
    if (pos < 0) return pagina.x.slice(0, 110);
    var ini = Math.max(0, pos - 40);
    return (ini ? "…" : "") + pagina.x.slice(ini, ini + 130) + "…";
  }
  function pintar(q) {
    var palabras = sinTildes(q).split(/\s+/).filter(Boolean), res = [];
    if (!palabras.length) {
      res = indice.slice(0, 8).map(function (p) { return { p: p, n: 0 }; });
    } else {
      indice.forEach(function (p) {
        var t = sinTildes(p.t), x = sinTildes(p.x), n = 0, todas = true;
        palabras.forEach(function (w) {
          var s = (t.indexOf(w) >= 0 ? 5 : 0) + (x.indexOf(w) >= 0 ? 1 : 0);
          if (!s) todas = false; n += s;
        });
        if (todas) res.push({ p: p, n: n });
      });
      res.sort(function (a, b) { return b.n - a.n; });
    }
    sel = 0;
    lista.innerHTML = res.length ? res.slice(0, 9).map(function (r, i) {
      var p = r.p;
      return '<li><a href="' + base + p.u + '" class="' + (i === 0 ? "on" : "") + '"><b>' + resaltar(p.t, palabras) + "</b><small>" + esc(p.s) + "</small>" +
        (palabras.length ? "<em>" + resaltar(fragmento(p, palabras), palabras) + "</em>" : "") + "</a></li>";
    }).join("") : '<li class="vacio">Nada para «' + esc(q) + "». Prueba con otra palabra.</li>";
  }
  function mover(d) {
    var a = $$("a", lista); if (!a.length) return;
    a[sel].classList.remove("on"); sel = (sel + d + a.length) % a.length; a[sel].classList.add("on"); a[sel].scrollIntoView({ block: "nearest" });
  }
  $(".buscar").addEventListener("click", abrir);
  modal.addEventListener("click", function (e) { if (e.target === modal) cerrar(); });
  campo.addEventListener("input", function () { pintar(campo.value); });
  campo.addEventListener("keydown", function (e) {
    if (e.key === "ArrowDown") { e.preventDefault(); mover(1); }
    else if (e.key === "ArrowUp") { e.preventDefault(); mover(-1); }
    else if (e.key === "Enter") { var a = $$("a", lista)[sel]; if (a) location.href = a.href; }
  });
  document.addEventListener("keydown", function (e) {
    var escribiendo = /INPUT|TEXTAREA/.test((document.activeElement || {}).tagName || "");
    if (e.key === "Escape") { cerrar(); menu(false); }
    else if ((e.key === "/" && !escribiendo) || ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k")) { e.preventDefault(); abrir(); }
  });
})();
