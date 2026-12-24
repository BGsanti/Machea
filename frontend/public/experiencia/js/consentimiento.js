// Textos de autorización del formulario (design/crm/CONSENTIMIENTO.md en la rama crm/multiempresa).
//
// Son textos legales: no salen del copy de cada marca (tenants/<slug>/marca.js), salen de aquí. Diego eligió
// los cortos (D5, 2026-10-18). Cada cambio de un texto SUBE SU VERSIÓN: la versión y el texto exacto se
// guardan con la consulta (consultas.autorizacion) y con la llamada (solicitudes_llamada), y son la prueba de
// lo que la persona aceptó.
//
// Dos momentos:
//   1. registro(): la casilla del registro. En el formulario de Machea autoriza a Machea; en uno con marca,
//      a esa empresa (Machea opera el formulario en su nombre).
//   2. compartir(): la hoja "Antes de llamarte". Al tocar "Hablar con un asesor" en un proyecto que es de otra
//      empresa (en Machea, de cualquiera), la llamada solo sale si la persona autoriza compartir sus datos con
//      esa empresa. Sin dueño conocido o en una demo con marca, no se pide y no se comparte.
(function () {
  'use strict';

  var RUTA_PRIVACIDAD = '/privacidad/';
  var VERSION = {
    registroMachea: 'registro-machea-v1',
    registroMarca: 'registro-marca-v1',
    compartir: 'compartir-v1',
    llamadaAhora: 'llamada-ahora-v1',
    demoMarca: 'demo-marca-v1',
  };
  // Nombre para mostrar de las constructoras del catálogo (proyectos_bogota.json trae el slug).
  var CONSTRUCTORAS = {
    amarilo: 'Amarilo',
    bolivar: 'Constructora Bolívar',
    colsubsidio: 'Colsubsidio',
    cusezar: 'Cusezar',
  };

  function esc(str) {
    if (str == null) return '';
    return String(str).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function marca() {
    return window.GDF_MARCA || {};
  }

  function esFormularioMachea() {
    // El formulario de una empresa del CRM (js/crm-respaldo.js) va con el tenant de Machea, pero los datos son de
    // esa empresa (es cliente de Machea, con cuenta): se autoriza a ella y Machea opera en su nombre.
    if (window.GDF_CRM) return false;
    return (marca().slug || 'machea') === 'machea';
  }

  function config() {
    return window.GDF_CONFIG || {};
  }

  /**
   * ¿Es el formulario con la marca de una empresa sin acuerdo firmado? Entonces es solo una demostración: no
   * guarda datos, no llama y lo dice (Ariel, mensaje 4: nombrar como responsable a una empresa sin acuerdo es un
   * riesgo alto). La lista de empresas con acuerdo está en config.js (MARCAS_CON_ACUERDO).
   */
  function esDemoDeMarca() {
    if (window.GDF_CRM) return false;
    if (esFormularioMachea()) return false;
    return (config().MARCAS_CON_ACUERDO || []).indexOf(marca().slug) === -1;
  }

  function nombreMarca() {
    return (marca().identidad && marca().identidad.nombre) || 'Machea';
  }

  // El enlace va dentro de la etiqueta de la casilla: `abrirEnlace` hace que main.js lo deje abrirse sin
  // marcar ni desmarcar la casilla.
  function enlace(texto, url) {
    return ' <a href="' + esc(url) + '" target="_blank" rel="noopener" data-action="abrirEnlace">' + esc(texto) + '</a>';
  }

  /** La casilla del registro: { version, texto, html }. */
  function registro() {
    if (esDemoDeMarca()) {
      var nd = nombreMarca();
      var textoDemo =
        'Entiendo que este es un formulario de demostración de Machea: no es un formulario oficial de ' + nd +
        ', mis datos no se guardan ni se envían a ' + nd + ' y no se hará ninguna llamada.';
      return { version: VERSION.demoMarca, texto: textoDemo, html: esc(textoDemo) };
    }
    if (esFormularioMachea()) {
      var texto =
        'Autorizo a Machea a usar mis datos (nombre, correo, teléfono y mis respuestas) para recomendarme ' +
        'vivienda, llamarme con su asistente virtual y escribirme sobre los proyectos que me interesen. ' +
        'Puedo consultar, corregir o borrar mis datos cuando quiera.';
      return { version: VERSION.registroMachea, texto: texto, html: esc(texto) + enlace('Política de privacidad', RUTA_PRIVACIDAD) };
    }
    var n = nombreMarca();
    var textoMarca =
      'Autorizo a ' + n + ' a usar mis datos (nombre, correo, teléfono y mis respuestas) para contactarme sobre ' +
      'sus proyectos de vivienda. Machea opera este formulario y la llamada en nombre de ' + n + '.';
    var politica = (marca().identidad && marca().identidad.privacidad) || RUTA_PRIVACIDAD;
    return {
      version: VERSION.registroMarca,
      texto: textoMarca,
      html: esc(textoMarca) + enlace('Política de privacidad', politica),
    };
  }

  /** ¿Se muestra la casilla «llámame ahora»? Solo con el interruptor encendido y nunca en una demostración. */
  function llamadaAhoraActiva() {
    return !!config().LLAMADA_INMEDIATA && !esDemoDeMarca() && !window.GDF_DEMO_PUBLICA;
  }

  /**
   * La casilla APARTE y opcional de la llamada inmediata: { version, texto, html }. No va mezclada con la del
   * registro: la ley pide que la autorización para otro horario sea un documento separado.
   */
  function llamadaAhora() {
    var n = esFormularioMachea() ? 'Machea' : nombreMarca();
    var texto =
      'Autorizo a ' + n + (esFormularioMachea() ? '' : ' y a Machea, su asistente virtual de voz,') +
      ' a llamarme ahora mismo, también fuera del horario habitual, al número que dejé y a grabar la llamada.';
    return { version: VERSION.llamadaAhora, texto: texto, html: esc(texto) + ' <span class="gdf-opcional">(Opcional)</span>' };
  }

  function titulo(slug) {
    return String(slug || '')
      .split(/[-_\s]+/)
      .filter(Boolean)
      .map(function (p) { return p.charAt(0).toUpperCase() + p.slice(1); })
      .join(' ');
  }

  /**
   * De quién es lo que la persona eligió: { tipo, slug, nombre, proyecto } o null.
   * Compra: la constructora del proyecto (vm.constructoras, del catálogo). Arriendo: la inmobiliaria que
   * publica el inmueble. El backend lo vuelve a sacar del catálogo por id: esto es solo para mostrarlo.
   */
  function duenoDeElegido(state, id) {
    if (state.answers && state.answers.operacion === 'arriendo') {
      var inm = ((state.arriendo && state.arriendo.items) || []).filter(function (r) {
        return String(r.id_inmueble) === String(id);
      })[0];
      var pub = inm && String(inm.inmobiliaria_publicadora || '').trim();
      if (!pub) return null;
      return { tipo: 'inmobiliaria', slug: null, nombre: pub, proyecto: inm.nombre || 'el inmueble' };
    }
    var vm = ((state.reco && state.reco.items) || []).filter(function (p) { return p.id === id; })[0];
    var slug = vm && vm.constructoras && vm.constructoras[0];
    if (!slug) return null;
    return { tipo: 'constructora', slug: slug, nombre: CONSTRUCTORAS[slug] || titulo(slug), proyecto: vm.nombre };
  }

  /** ¿Hay que pedir permiso antes de llamar? Solo si el dueño es otra empresa y no es una demo. */
  function requierePermiso(dueno) {
    // Apagado hasta que haya empresas clientes con acuerdo (config.js, COMPARTIR_CON_DUENOS).
    if (!config().COMPARTIR_CON_DUENOS) return false;
    if (!dueno) return false;
    if (window.GDF_DEMO && window.GDF_DEMO.token) return false;
    var propia = marca().constructora;
    return !(propia && dueno.tipo === 'constructora' && dueno.slug === propia);
  }

  /** La casilla de la hoja "Antes de llamarte": { version, texto, html }. */
  function compartir(dueno) {
    var quien = (dueno.tipo === 'inmobiliaria' ? 'la inmobiliaria ' : '') + dueno.nombre;
    var texto =
      'Autorizo a Machea a compartir con ' + quien + ' mi nombre, correo, teléfono, mis respuestas y el ' +
      'resultado de la llamada, para que me contacten sobre ' + dueno.proyecto + '.';
    return {
      version: VERSION.compartir,
      texto: texto,
      html:
        'Autorizo a Machea a compartir con <b>' + esc(quien) + '</b> mi nombre, correo, teléfono, mis respuestas ' +
        'y el resultado de la llamada, para que me contacten sobre <b>' + esc(dueno.proyecto) + '</b>.' +
        enlace('Política de privacidad', RUTA_PRIVACIDAD),
    };
  }

  window.GDF = window.GDF || {};
  window.GDF.consentimiento = {
    VERSION: VERSION,
    esDemoDeMarca: esDemoDeMarca,
    registro: registro,
    llamadaAhoraActiva: llamadaAhoraActiva,
    llamadaAhora: llamadaAhora,
    duenoDeElegido: duenoDeElegido,
    requierePermiso: requierePermiso,
    compartir: compartir,
  };
})();
