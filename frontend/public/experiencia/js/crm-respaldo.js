// Corre justo después de /crm/api/quiz/<slug>/formulario.js (ver index.html). Si ese script no llegó (el slug no es
// de ninguna empresa, el CRM no respondió o la red falló), `GDF_CRM.listo` no existe: se abre el formulario de
// Machea de siempre, en vez de uno a medias que mandaría el match y el lead a una empresa que no existe.
(function () {
  'use strict';
  if (window.GDF_CRM && window.GDF_CRM.listo) return;
  if (window.GDF_CRM && window.console) {
    console.warn('[machea] el formulario "' + window.GDF_CRM.slug + '" no está disponible: se abre el de Machea.');
  }
  window.GDF_CRM = null;
})();
