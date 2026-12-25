/* El video de la portada: horizontal en computador y vertical en celular. Está en Google Drive y solo se conecta
   con Google cuando la persona toca «reproducir». Los archivos se cambian en index.html (data-horizontal, data-vertical). */
(function () {
  "use strict";
  var marco = document.getElementById("videoMarco"), boton = marco && marco.querySelector(".vplay"), chico = matchMedia("(max-width: 760px)");
  if (!boton) return;
  boton.addEventListener("click", function () {
    var f = document.createElement("iframe");
    f.src = "https://drive.google.com/file/d/" + (chico.matches ? marco.dataset.vertical : marco.dataset.horizontal) + "/preview?autoplay=1";
    f.title = "Video de Machea"; f.allow = "autoplay; fullscreen"; f.allowFullscreen = true; f.referrerPolicy = "strict-origin-when-cross-origin";
    marco.classList.add("vreproduce"); marco.appendChild(f); boton.remove(); f.focus();
    // Mientras el video está a la vista, Machi se aparta para no tapar los controles
    if (window.IntersectionObserver) new IntersectionObserver(function (v) { document.documentElement.classList.toggle("video-a-la-vista", v[v.length - 1].isIntersecting); }, { threshold: .35 }).observe(marco);
  });
})();
