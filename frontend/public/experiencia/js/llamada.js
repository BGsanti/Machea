// PASO 2 del contrato, de vuelta: la llamada de Manuela.
//
// Este archivo reemplaza al POST /leads que main.js documenta como
// eliminado ("AQUI SE ENVIABA EL LEAD"). No es el mismo contrato — no
// registra un lead_id, dispara una llamada real vía api.py -> Dapta — pero
// se engancha exactamente en el mismo punto: al entrar a 'confirmacion',
// una vez por partida, con el mismo patrón que cargarRecomendaciones() en
// main.js (cargando -> resuelto).
//
// POR QUÉ NO VA CONTRA MACHEA_BASE. Ese servicio (servicio_machea.py) solo
// sabe de recomendaciones y no conoce a Dapta ni tiene su API key. api.py sí
// la tiene, guardada en el servidor — nunca puede bajar al navegador — así
// que esta llamada va siempre contra DAPTA_LLAMADA_BASE (config.js),
// aunque SIN_BACKEND:true tenga las recomendaciones corriendo en local.
(function () {
  'use strict';

  function labelDe(qid, valor) {
    var q = (window.GDF.data.QUESTIONS || []).filter(function (x) { return x.id === qid; })[0];
    if (!q) return valor || '';
    var opt = (q.options || []).filter(function (o) { return o.v === valor; })[0];
    return opt ? opt.label : valor || '';
  }

  // entorno_deseado guarda un array de slugs ('piscina', 'zona kid'); Manuela
  // necesita texto legible, no el vocabulario interno del modelo.
  function entornoLegible(state) {
    var slugs = state.answers.entorno_deseado || [];
    var q = (window.GDF.data.QUESTIONS || []).filter(function (x) { return x.id === 'entorno_deseado'; })[0];
    var porSlug = {};
    (q ? q.options : []).forEach(function (o) { porSlug[o.v] = o.label; });
    return slugs.map(function (s) { return porSlug[s] || s; }).join(', ');
  }

  function personasNumero(state) {
    var v = state.answers.personas;
    if (v === '4+') return 4;
    var n = parseInt(v, 10);
    return isNaN(n) ? 0 : n;
  }

  // El inmueble de Arriendo que se eligió, o null. Es una lista aparte
  // (`state.arriendo.items`) con otro contrato: lo que allá es `precioCop` y
  // `vis`, aquí es un canon mensual y un tipo de inmueble.
  function elegidoArriendo(state) {
    var items = (state.arriendo && state.arriendo.items) || [];
    for (var i = 0; i < items.length; i++) {
      if (String(items[i].id_inmueble) === String(state.chosen)) return items[i];
    }
    return null;
  }

  // El texto que Manuela usa para decir QUÉ está ofreciendo. En compra es la
  // categoría legal (VIS / No VIS); en arriendo esa categoría no existe.
  var TIPO_LEGIBLE = { vivienda: 'Vivienda en arriendo', oficina: 'Oficina en arriendo',
                       bodega: 'Bodega en arriendo' };

  function construirPayloadArriendo(state) {
    var elegido = elegidoArriendo(state);
    if (!elegido) return null;
    return {
      nombre: [state.nombre, state.apellido].filter(Boolean).join(' ').trim(),
      telefono: state.telefono.trim(),
      afiliado: false,
      rango_ingreso: labelDe('ingresos', state.answers.ingresos),
      // `edad` se omite a propósito: el recorrido de Arriendo no la pregunta
      // y el backend la acepta ausente (ver SolicitudLlamada en api/app.py).
      personas_a_cargo: personasNumero(state),
      entorno_deseado: (state.answers.estilo_vida || []).join(', '),
      tipo_operacion: 'arriendo',
      tipo_inmueble: elegido.tipo_inmueble || 'vivienda',
      apartamento: {
        nombre_proyecto: elegido.nombre || '',
        // Con el id, el backend sabe de qué inmobiliaria es el inmueble (CRM de cada empresa).
        id_proyecto: elegido.id_inmueble != null ? String(elegido.id_inmueble) : undefined,
        localidad: elegido.localidad_nombre || '',
        tipo_vivienda: TIPO_LEGIBLE[elegido.tipo_inmueble] || 'Arriendo',
        // El canon mensual. El backend sabe que en arriendo este número es el
        // pago mensual y no el valor del inmueble.
        precio_desde_cop: elegido.precio_canon_cop || 0,
        aplica_subsidio_caja: false,
      },
    };
  }

  function construirPayload(state) {
    if (state.answers.operacion === 'arriendo') return construirPayloadArriendo(state);

    var elegido = null;
    state.reco.items.forEach(function (vm) {
      if (vm.id === state.chosen) elegido = vm;
    });
    if (!elegido) return null;

    var apartamento = {
      nombre_proyecto: elegido.nombre,
      // Con el id, el backend sabe de qué constructora es el proyecto (CRM de cada empresa). El motor
      // local no tiene ids (usa el nombre): entonces no se manda.
      id_proyecto: /^\d+$/.test(String(elegido.id)) ? String(elegido.id) : undefined,
      localidad: elegido.localidad || '',
      tipo_vivienda: elegido.vis ? 'VIS' : 'No VIS',
      precio_desde_cop: elegido.precioCop || 0,
      aplica_subsidio_caja: !!elegido.subsidio,
    };
    // Opcional en el contrato de api.py: el motor local (SIN_BACKEND) no lo
    // calcula, así que solo se manda cuando existe — nunca un 0 disfrazado.
    if (elegido.cuotaMensual) apartamento.cuota_mensual_estimada_cop = elegido.cuotaMensual;

    return {
      nombre: [state.nombre, state.apellido].filter(Boolean).join(' ').trim(),
      telefono: state.telefono.trim(),
      afiliado: state.afiliado === 'Sí',
      rango_ingreso: labelDe('ingresos', state.answers.ingresos),
      edad: parseInt(state.answers.edad, 10) || 0,
      personas_a_cargo: personasNumero(state),
      entorno_deseado: entornoLegible(state),
      apartamento: apartamento,
    };
  }

  /**
   * Dispara la llamada. `cb` recibe siempre { estado: 'lista' | 'error',
   * mensaje, real, telefono }, igual de forma que recommender.recomendar.
   * 'lista' cubre tanto un envío real (status "enviado") como el modo mock
   * del backend (status "mock_enqueued", cuando DAPTA_FLOW_WEBHOOK_URL no
   * está puesta en Render) — en los dos casos el POST llegó bien; lo que
   * cambia es `real`: solo con un envío real tiene sentido esperar un
   * resumen de verdad (ver verificarResultado más abajo).
   */
  function disparar(state, cb) {
    // Formulario con la marca de una empresa sin acuerdo: demostración, no se llama a nadie.
    if (window.GDF.consentimiento && window.GDF.consentimiento.esDemoDeMarca()) {
      cb({ estado: 'lista', real: false, mensaje: 'Demostración: desde este formulario no se hace ninguna llamada.' });
      return;
    }
    // Formulario de una empresa del CRM: la llamada la pide su CRM (POST <GDF_CRM.base>/llamar), que busca el
    // proyecto en su catálogo y se la pasa al backend con los mismos topes y horario (crm/src/crm/quiz/match.ts).
    var crm = window.GDF_CRM;
    var base = (window.GDF_CONFIG || {}).DAPTA_LLAMADA_BASE;
    if (!base && !crm) {
      cb({ estado: 'error', mensaje: 'Falta window.GDF_CONFIG.DAPTA_LLAMADA_BASE (ver js/config.js).' });
      return;
    }

    var payload = construirPayload(state);
    if (!payload) {
      cb({ estado: 'error', mensaje: 'No se pudo armar la llamada: falta el proyecto elegido.' });
      return;
    }
    // Los ids del catálogo de una empresa del CRM no son números: se mandan tal cual y el CRM los valida. Con el
    // motor local la tarjeta se identifica por nombre: el id sale de su proyecto del catálogo (`vm.local`).
    if (crm && state.answers.operacion !== 'arriendo') {
      var vm = (state.reco.items || []).filter(function (x) { return x.id === state.chosen; })[0];
      var idCrm = (vm && vm.local && vm.local.id) || state.chosen;
      if (idCrm) payload.apartamento.id_proyecto = String(idCrm);
    }
    // De qué formulario viene el lead y, si es una demo con marca, el token firmado: el
    // servidor lo verifica; uno falso o vencido se ignora y Manuela habla como Machea.
    payload.marca = (window.GDF_MARCA || {}).slug || 'machea';
    // Si autorizó compartir sus datos con la dueña del proyecto (hoja "Antes de llamarte", js/consentimiento.js),
    // va con la llamada: sin eso, el lead no le llega a esa empresa.
    if (state.autorizaCompartir) {
      payload.autoriza_compartir = true;
      payload.version_autorizacion = state.autorizaCompartir.version;
    }
    // La casilla aparte «llámame ahora»: va con la prueba (versión, texto y hora). El servidor decide si la acepta.
    if (state.llamadaAhora) {
      payload.autoriza_llamada_inmediata = true;
      payload.version_autorizacion_llamada = state.llamadaAhora.version;
      payload.texto_autorizacion_llamada = state.llamadaAhora.texto;
      payload.autorizacion_llamada_en = state.llamadaAhora.aceptadaEn;
    }
    if (window.GDF_DEMO && window.GDF_DEMO.token) payload.demo = window.GDF_DEMO.token;

    var url = crm ? crm.base + '/llamar' : base.replace(/\/$/, '') + '/api/llamar';
    fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })
      .then(function (res) {
        return res.json().then(function (d) {
          if (!res.ok) {
            console.error('[GDF/llamada] ' + url + ' respondió ' + res.status + ':', d);
            cb({ estado: 'error', mensaje: d.detail || 'No pudimos iniciar la llamada.' });
            return;
          }
          if (d.status === 'mock_enqueued') {
            console.warn('[GDF/llamada] modo mock — DAPTA_FLOW_WEBHOOK_URL no configurada en el backend.', d);
          }
          // Fuera del horario de la Ley 2300 el backend la programa y dice cuándo llama (api/programados.py).
          // real: false, porque todavía no hay resumen que esperar.
          if (d.status === 'programada') {
            cb({ estado: 'lista', real: false, telefono: d.telefono || null, mensaje: d.detalle });
            return;
          }
          cb({
            estado: 'lista',
            real: d.status === 'enviado',
            telefono: d.telefono || null,
            mensaje: d.status === 'enviado'
              ? '¡Manuela te está llamando! Contesta en los próximos segundos.'
              : 'Simulado — el backend no tiene el webhook de Dapta configurado.',
          });
        });
      })
      .catch(function (err) {
        console.error('[GDF/llamada] fallo de red contra ' + url, err);
        cb({ estado: 'error', mensaje: 'No pudimos conectar con el servidor de llamadas.' });
      });
  }

  /**
   * Un solo chequeo de si ya llegó el resumen post-llamada (ver el receptor
   * del webhook en api.py, /webhooks/dapta/resultado). `cb` recibe el cuerpo
   * tal cual lo devuelve el backend: { listo: false } mientras no llega, o
   * { listo: true, temperatura_lead, resumen_llamada, recomendacion_asesor,
   * ... } una vez Dapta empuja el análisis. main.js decide el intervalo y
   * cuándo dejar de intentar — esta función solo hace UN chequeo.
   */
  function verificarResultado(telefono, cb) {
    var base = (window.GDF_CONFIG || {}).DAPTA_LLAMADA_BASE;
    if (!base || !telefono) {
      cb({ listo: false });
      return;
    }
    fetch(base.replace(/\/$/, '') + '/api/llamar/resultado?telefono=' + encodeURIComponent(telefono))
      .then(function (res) { return res.ok ? res.json() : { listo: false }; })
      .then(cb)
      .catch(function (err) {
        console.error('[GDF/llamada] fallo consultando el resultado', err);
        cb({ listo: false });
      });
  }

  window.GDF = window.GDF || {};
  window.GDF.llamada = { disparar: disparar, verificarResultado: verificarResultado };
})();
