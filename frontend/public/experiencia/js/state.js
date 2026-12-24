// Estado central + valores derivados + acciones. Equivalente vanilla del
// estado de hooks + "renderVals()" del prototipo React original.
(function () {
  'use strict';

  function createInitial() {
    return {
      // splash | escarapela | quiz | result | confirmacion
      // 'result' es la pantalla de SELECCIÓN de proyectos (ya sin la casa) y
      // 'confirmacion' es el cierre. Se conserva el nombre 'result' para no
      // renombrar acciones/CSS que ya funcionan.
      //
      // Ya no hay 'landing': esa era la portada clonada de Colsubsidio y se
      // borró con el resto. La app entra directa al splash.
      //
      // EMBEBIDA (`?embed=1`, ver index.html) entra una pantalla más adentro,
      // en la escarapela: quien llega ya pulsó "¡Empezar mi match!" y el
      // splash sería una segunda puerta. No se salta también la escarapela
      // porque es donde se piden nombre y teléfono; sin ella la confirmación
      // cierra con un lead sin contacto y nada lo delata.
      //
      // MACHEA tampoco tiene splash: el suyo es el genérico de las
      // constructoras y quien llega desde la landing ya pulsó "Probar
      // Machea". Entra al registro aunque falte `embed=1`.
      screen: window.GDF_EMBED || window.GDF_TENANT === 'machea' ? 'escarapela' : 'splash',
      // Sin pantalla de elegir personaje: 'x' (avatar neutro) por defecto.
      gender: 'x', // 'f' | 'm' | 'x'
      nombre: '',
      apellido: '',
      correo: '',
      telefono: '',
      afiliado: null,
      // id de la fila en `consultas` que guardó guardar_consulta() (ver
      // js/datos.js). Solo sirve para pasarlo a marcar_interes(); vacío
      // (Supabase sin configurar, o si falló al guardar) no bloquea nada.
      consultaId: null,
      consent: false,
      // Cuándo marcó la casilla del registro: va con la autorización que se guarda (js/datos.js).
      consentEn: null,
      // Casilla aparte «llámame ahora» (js/consentimiento.js): { version, texto, aceptadaEn } o null.
      llamadaAhora: null,
      // Hoja "Antes de llamarte" abierta (templates.js, permisoLlamada): { id, aceptado }.
      permiso: null,
      // Lo que autorizó en esa hoja, para la llamada (js/llamada.js): { version, texto } o null.
      autorizaCompartir: null,
      // Campos del registro que la persona ya dejó (blur): solo esos muestran
      // su error. Vive en el estado para que el error no se borre cuando un
      // clic (el consentimiento) repinta la pantalla.
      tocados: {},
      qi: 0,
      answers: {},
      // El barrio elegido en la pregunta de ubicacion. Vive FUERA de `answers`
      // a proposito (ver 'answerQuizZona' en main.js): dentro contaria como una
      // pregunta mas contestada en computeDerived y en las piezas que destapa
      // la escena. Pero tiene que estar declarado AQUI igualmente, porque
      // `restart` solo copia las claves de este objeto — si falta, reiniciar
      // arrastra el barrio de la partida anterior.
      zonaBarrio: null,
      // Los sectores elegidos, `[{localidad, barrio}, ...]`. Se pueden pedir
      // varios (ver `zonaSeleccion` en main.js). Vive fuera de `answers` por lo
      // mismo que `zonaBarrio`, y por lo mismo tiene que estar declarado AQUI:
      // `restart` solo copia las claves de este objeto, asi que sin esta linea
      // reiniciar arrastraria las zonas de la partida anterior.
      zonaSectores: [],
      matches: [],
      lead: null, // resultado de computeLeadQualification

      // Resultado de GET /api/arriendo (ver js/arriendo.js). Independiente
      // de `reco`: Arriendo no pasa por el modelo de compra, y mezclar los
      // dos shapes en un solo campo obligaría a los dos lados a entender el
      // contrato del otro para nada.
      arriendo: {
        estado: 'idle', // idle | cargando | listo | error
        items: [],
        error: null,
      },
      // Visor de fotos a pantalla completa (ver `visorFotos` en templates.js).
      // null = cerrado. Guarda la lista entera y en cuál va, para que las
      // flechas y el teclado puedan moverse sin volver a buscar el inmueble.
      visor: null, // | { id, nombre, fotos: [url], i }
      // Mismo rol que `recoPagina`, para la grilla de tarjetas de Arriendo
      // (ver `arriendoLista` en templates.js) -- un campo aparte porque
      // `reco`/`recoPagina` son de Compra y pueden tener su propia página
      // activa al mismo tiempo (aunque hoy nunca conviven en pantalla).
      arriendoPagina: 0,
      // Selección ÚNICA: guarda el `id` del view-model elegido (id_proyecto si
      // vino del backend). El contrato manda un solo `proyecto_elegido`, así
      // que marcar uno desmarca el anterior.
      chosen: null,
      // Pagina visible de la seleccion, 0..2. El modelo devuelve 18 proyectos
      // y la pantalla los reparte de seis en seis (ver `recoLista` en
      // templates.js). Vive aqui y no en el DOM para que marcar un proyecto
      // —que repinta la pantalla— no devuelva al usuario a la primera pagina.
      recoPagina: 0,

      // Paso 1 del contrato: POST /recomendaciones. Ver js/leads.js.
      // 'vacio' NO es un error: el backend respondió bien y no tiene proyectos
      // para esa zona; la pantalla lo dice distinto que un fallo de red.
      reco: {
        estado: 'idle', // idle | cargando | listo | vacio | error
        leadId: null,
        items: [],
        totalCatalogo: null,
        origenCatalogo: null,
        error: null,
        aproximado: false, // true = las tarjetas salen del motor local
      },

      // Paso 2 del contrato: la llamada de Manuela (ver js/llamada.js). Se
      // dispara al entrar a 'confirmacion', mismo patrón que 'reco' arriba.
      llamada: {
        estado: 'idle', // idle | cargando | lista | error
        mensaje: '',
      },

      // Paso 3: el resumen post-llamada (temperatura, resumen, recomendación
      // para el asesor). Solo arranca cuando 'llamada' resuelve con un envío
      // REAL — main.js hace polling corto contra /api/llamar/resultado hasta
      // que Dapta empuja el análisis, o hasta agotar los intentos.
      resumen: {
        estado: 'idle', // idle | esperando | listo | agotado
        datos: null,
      },

      // --- Desplegable de planos de cada tarjeta (ver detalleProyecto en
      // templates.js). Vive en el estado, y no solo en el DOM, porque marcar
      // un proyecto sí re-renderiza toda la lista: sin esto el desplegable se
      // cerraría y se perdería la tipología que el usuario estaba viendo.
      // Todos van indexados por NOMBRE de proyecto (no por posición, que
      // cambia si el clustering reordena la lista).
      detalleAbierto: {}, // nombre -> bool
      tipologiaActiva: {}, // nombre -> índice de la pestaña
      // El apartamento REAL que arma el quiz: qué plano oficial se está
      // montando y la geometría de sus piezas. Arranca con elegirApartamento
      // (sorteo estable por nombre) y se REELIGE con cada respuesta vía
      // ajustarPlanta -> planta.mejorApartamento.
      //
      // Converge hacia lo CONTESTADO, no hacia el proyecto ganador: sigue
      // siendo un ejemplo para enseñar cómo se construye una vivienda, no la
      // recomendación —esa la calcula matching.js al final y suele ser otro
      // proyecto, porque solo 8 de los 31 tienen plano utilizable.
      //
      // No es un valor derivado a propósito: el parcheo de DOM de main.js
      // necesita comparar lo que hay pintado contra lo que toca ahora.
      planta: null, // null | ver elegirApartamento() en js/planta.js
    };
  }

  // SÍ hay una pregunta condicional, y es la única: 'operacion' (Compra vs.
  // Arriendo, primera del recorrido) decide cuál de los dos arrays completos
  // devolver. No es un filtro parcial sobre QUESTIONS -- son dos recorridos
  // enteros distintos (ver QUESTIONS_COMPRA/QUESTIONS_ARRIENDO en data.js).
  // Antes de contestar 'operacion' (answers.operacion aún undefined) se
  // asume Compra, que es el recorrido de siempre.
  // Oficinas y Bodegas no tienen ni habitaciones ni "estilo de vida": son
  // las mismas preguntas de Vivienda (ver PREFERENCIAS_ARRIENDO/ESTILO_VIDA
  // en data.js) pensadas para una persona, no para un inmueble comercial.
  // Por eso ese recorrido se corta ahí, pero SÍ conserva 'zona' (el mapa de
  // localidades) -- es el mismo objeto de pregunta que usa Compra/Vivienda,
  // en la misma posición (QUESTIONS_ARRIENDO[2]), así que entra tal cual.
  // Elegir una zona ahí es lo que le da a `/api/arriendo` un `localidad` con
  // el que ordenar los resultados por cercanía (ver `arriendo.js` y el
  // endpoint en backend/api/app.py) -- sin zona, se listan sin ordenar por
  // cercanía. Después de 'zona' salta directo a 'result'.
  var TIPOS_PROPIEDAD_SIN_PREGUNTAS = { Oficinas: true, Bodegas: true };

  function qListFor(answers) {
    var d = window.GDF.data;
    if (answers && answers.operacion === 'arriendo') {
      if (answers.tipo_propiedad && TIPOS_PROPIEDAD_SIN_PREGUNTAS[answers.tipo_propiedad]) {
        // OPERACION, TIPO_PROPIEDAD, ZONA
        return d.QUESTIONS_ARRIENDO.slice(0, 3);
      }
      return d.QUESTIONS_ARRIENDO;
    }
    return d.QUESTIONS_COMPRA || d.QUESTIONS;
  }

  /**
   * Tramo final compartido por CUALQUIER forma de contestar una pregunta del
   * quiz: decide si sigue una pregunta más o si se cierra a 'result', y
   * reajusta el plano. `selectOption` (la respuesta genérica) y las dos
   * acciones de Arriendo que escriben más de una clave de `answers` a la vez
   * (`answerPreferencias`, `answerEstiloVida`) terminan aquí por igual.
   *
   * `calificar` es opcional: Arriendo lo omite porque nunca pasa por
   * matching.js (el motor y el catálogo son 100% de compra) -- ver
   * docs/... o el plan de esta entrega.
   */
  function avanzarQuiz(state, nextAnswers, calificar) {
    var list = qListFor(nextAnswers);
    var ni = state.qi + 1;
    state.answers = nextAnswers;
    if (ni >= list.length) {
      // Terminó el quiz -> pantalla de selección de proyectos, en estado
      // 'cargando'. Las recomendaciones ya NO se calculan aquí: las pide
      // main.js al backend (paso 1 del contrato). Ver js/recommender.js.
      state.screen = 'result';
      state.reco = {
        estado: 'cargando', leadId: null, items: [], totalCatalogo: null,
        origenCatalogo: null, error: null, aproximado: false,
      };
      state.chosen = null;
      if (calificar) {
        // La calificación del lead SÍ se calcula ya: es lógica de negocio y
        // no debe depender de una llamada de red. Se apoya en el motor local
        // solo para saber qué tan bien calza el mejor proyecto disponible.
        var mejores = window.GDF.matching.computeMatches(nextAnswers, 1);
        state.lead = window.GDF.qualification.computeLeadQualification(
          nextAnswers,
          mejores[0] ? mejores[0].score : 0
        );
      } else {
        state.lead = null;
      }
    } else {
      state.qi = ni;
    }
    // El plano se reajusta con CADA respuesta, no solo con la de alcobas:
    // es lo que hace que la escena reaccione a todo lo que se contesta.
    //
    // El cambio es barato de ver porque todas las plantas del sorteo son
    // rectangulares y se trocean igual (12 celdas, c0..c11): las piezas ya
    // puestas no mueren, se reacomodan y cambian de imagen.
    //
    // Se mide cuantas piezas habia ANTES de cambiar para pasarselas como
    // suelo al plano nuevo; si no, cambiar de plano podia restar piezas.
    ajustarPlanta(
      state,
      list.filter(function (x) { return nextAnswers[x.id] !== undefined; }).length,
      window.GDF.scene.celdasVisibles(state.answers, list, state.planta)
    );
  }

  function computeDerived(state) {
    var scene = window.GDF.scene;
    var qList = qListFor(state.answers);
    var q = qList[state.qi];

    var answeredQs = qList.filter(function (x) {
      return state.answers[x.id] !== undefined;
    });
    var answered = answeredQs.length;
    // Ya no es un número fijo con excepciones: las siete preguntas se hacen
    // siempre (zona, tipo, ingresos, personas, habitaciones, entorno_deseado,
    // edad), así que el total es la lista misma. Ese orden lo fija data.js y no
    // es arbitrario: la última tiene que ser la que menos mueva la
    // recomendación, porque al contestarla se salta a resultados. El porqué
    // completo, incluido por qué `zona` va primera, está en la cabecera de
    // data.js.
    var stepTotal = qList.length;

    var nHab = state.answers.habitaciones === '3+' ? 3 : parseInt(state.answers.habitaciones || '2', 10);
    var nPers = state.answers.personas === '4+' ? 4 : parseInt(state.answers.personas || '0', 10);
    // El encaje con el catalogo, EN VIVO y de verdad: sale del mismo motor
    // que decide las recomendaciones (ver compatDe en matching.js). Antes
    // era `42 + (answered/stepTotal)*55`, o sea el progreso del quiz
    // disfrazado de match: subia igual contestaras lo que contestaras.
    var compat = window.GDF.matching.compatDe(state.answers);

    // El plano REAL que se está armando (ver js/planta.js); aquí solo se
    // decide cuántas de sus piezas se ven ya. La silueta y la losa existen
    // desde antes de la primera respuesta.
    var planta = state.planta;
    var showLote = !planta;
    var losaRevealed = !!planta;
    var visibles = scene.celdasVisibles(state.answers, qList, planta);
    var rooms = scene.buildRooms(planta, visibles);
    var huecos = scene.buildHuecos(planta);

    var a = state.answers;
    var perfilChips = [];
    // Cómo se lee una respuesta en el resumen: el `chip` de la opción en
    // data.js ("Mudanza en 1 mes"), no el valor que viaja al backend ("1_mes").
    function chipDe(id, v) {
      var preg = qList.filter(function (x) { return x.id === id; })[0];
      var op = preg && (preg.options || []).filter(function (o) { return o.v === v; })[0];
      return (op && op.chip) || v;
    }
    function cuenta(n, uno, varios) {
      return n + ' ' + (Number(n) === 1 ? uno : varios);
    }
    // Arriendo: además de 'ingresos' y 'zona(s)' (ya cubiertos abajo, mismas
    // claves que Compra), sus propias preguntas.
    if (a.operacion === 'arriendo') {
      if (a.tipo_propiedad) perfilChips.push({ text: chipDe('tipo_propiedad', a.tipo_propiedad), hi: true });
      if (a.presupuesto) perfilChips.push({ text: chipDe('presupuesto', a.presupuesto), hi: false });
      if (a.mudanza) perfilChips.push({ text: chipDe('mudanza', a.mudanza), hi: false });
      if (a.preferencias) {
        var p = a.preferencias;
        var partes = [cuenta(p.habitaciones, 'habitación', 'habitaciones'), cuenta(p.banos, 'baño', 'baños')];
        if (Number(p.parqueaderos) > 0) partes.push(cuenta(p.parqueaderos, 'parqueadero', 'parqueaderos'));
        if (p.estrato) partes.push('Estrato ' + p.estrato);
        perfilChips.push({ text: partes.join(' · '), hi: false });
      }
    }
    if (a.tipo) perfilChips.push({ text: chipDe('tipo', a.tipo), hi: true });
    if (a.ingresos) perfilChips.push({ text: chipDe('ingresos', a.ingresos), hi: false });
    if (a.habitaciones && a.operacion !== 'arriendo') perfilChips.push({ text: chipDe('habitaciones', a.habitaciones), hi: false });
    // UN CHIP POR ZONA, no solo la primera. `a.zona` es unicamente la inicial;
    // en el mapa se pueden marcar varios sectores y el resumen mostraba una
    // sola, dando a entender que se recomendo sobre ella nada mas. No es asi:
    // los dos motores puntuan contra la lista entera (matching.js y el
    // `Localidad` multiple del contrato), y el resumen tiene que decirlo.
    // Por encima de tres se resume, para no romper la linea de chips.
    var zonasChip = (a.zonas && a.zonas.length) ? a.zonas : (a.zona ? [a.zona] : []);
    zonasChip.slice(0, 3).forEach(function (z) {
      perfilChips.push({ text: z, hi: false });
    });
    if (zonasChip.length > 3) {
      perfilChips.push({ text: '+' + (zonasChip.length - 3) + ' zonas', hi: false });
    }
    if (a.afiliado === 'Sí') perfilChips.push({ text: 'Afiliado', hi: true });

    return {
      qList: qList,
      q: q,
      answered: answered,
      stepTotal: stepTotal,
      showLote: showLote,
      losaRevealed: losaRevealed,
      rooms: rooms,
      huecos: huecos,
      // El apartamento que se está armando: de aquí salen el rótulo y la
      // relación de aspecto de la losa.
      planta: planta,
      nHab: nHab,
      nPers: nPers,
      compat: compat,
      perfilChips: perfilChips,
    };
  }

  /**
   * Reelige el plano segun TODO lo contestado hasta ahora.
   *
   * Se llama en CADA respuesta, no solo en la de alcobas. `mejorApartamento`
   * (planta.js) devuelve null cuando el que ya esta puesto sigue siendo el
   * mejor, o cuando el candidato no gana por el margen minimo — asi el plano
   * no salta de un lado a otro entre preguntas contiguas.
   *
   * `ajustada` queda en true SIEMPRE que se conteste, cambie el plano o no, y
   * main.js lo lee para animar. Es a proposito: si la misma accion unas veces
   * mueve el plano y otras no hace nada, se lee como que la app se colgo. Lo
   * que la animacion comunica es "tu plano quedo ajustado a lo que pediste", y
   * eso es cierto en los dos casos.
   *
   * EL SUELO DE PIEZAS (`minimo`/`minimoDesde`) es lo que impide que el
   * apartamento ENCOJA al cambiar de plano. Cada plano trae su propio reparto
   * `vis[]`, monotono dentro de si mismo pero no entre planos distintos: pasar
   * de uno de 12 celdas a uno de 9 restaba piezas y el usuario veia MENOS
   * apartamento despues de contestar. Con el suelo, la bola reordena y nunca
   * resta. Se guarda desde que pregunta aplica para que `goBack` siga restando
   * como siempre.
   */
  function ajustarPlanta(state, respondidas, visiblesAntes) {
    var actual = state.planta;
    var nueva = window.GDF.planta.mejorApartamento(state);
    if (!nueva) {
      // El que esta puesto sigue siendo el mejor: no hay nada que cambiar,
      // pero la respuesta igual tiene que producir una reaccion.
      if (actual) actual.ajustada = true;
      return;
    }
    nueva.ajustada = true;
    if (actual) {
      nueva.minimo = visiblesAntes;
      nueva.minimoDesde = respondidas;
    }
    state.planta = nueva;
  }

  function applyAction(state, action, ds) {
    switch (action) {
      case 'goSplash':
        // El splash NO EXISTE en la version embebida: el modal entra directo a
        // la escarapela. Se bloquea aqui ademas de esconder el boton que lleva
        // a el (ver escarapela en templates.js), porque esta accion la puede
        // despachar cualquier otro camino y el fallo no se veria roto — se
        // veria como una pantalla de bienvenida que aparece a destiempo.
        if (window.GDF_EMBED) return false;
        state.screen = 'splash';
        break;

      case 'goEscarapela':
        state.screen = 'escarapela';
        break;

      case 'setAfiliado':
        state.afiliado = ds.value;
        break;

      case 'toggleConsent':
        state.consent = !state.consent;
        state.consentEn = state.consent ? new Date().toISOString() : null;
        break;

      case 'toggleLlamadaAhora': {
        var CA = window.GDF.consentimiento;
        if (!CA || !CA.llamadaAhoraActiva()) return false;
        if (state.llamadaAhora) {
          state.llamadaAhora = null;
        } else {
          var ca = CA.llamadaAhora();
          state.llamadaAhora = { version: ca.version, texto: ca.texto, aceptadaEn: new Date().toISOString() };
        }
        break;
      }

      case 'startQuiz': {
        // La cédula ya no se pide (decisión de Diego, 2026-10-04): la persona
        // se identifica con su teléfono y su correo.
        if (!validarRegistro(state).ok) return false;
        arrancarPreguntas(state);
        break;
      }

      // Demo pública (js/demo.js): a las preguntas sin registro. Sin nombre ni
      // contacto no hay lead que guardar ni teléfono al que llamar.
      case 'empezarDemoPublica':
        if (!window.GDF_DEMO_PUBLICA) return false;
        arrancarPreguntas(state);
        break;

      case 'selectOption': {
        var qid = ds.qid;
        var value = ds.value;
        var nextAnswers = Object.assign({}, state.answers);
        nextAnswers[qid] = value;
        // Calificar el lead (matching.js) solo tiene sentido en Compra: el
        // motor y el catálogo son 100% de compra (VIS, crédito, subsidio) y
        // Arriendo nunca termina el quiz por esta acción de todos modos (su
        // última pregunta usa 'answerEstiloVida', más abajo) -- pero
        // `nextAnswers.operacion` ya decide bien igual si algo cambiara.
        avanzarQuiz(state, nextAnswers, nextAnswers.operacion !== 'arriendo');
        break;
      }

      // Arriendo: el bloque de 4 contadores (Habitaciones/Baños/Parqueaderos/
      // Estrato) de una sola pregunta (ver data.js, id 'habitaciones' con
      // type:'contador'). Escribe DOS claves: el detalle completo, y un
      // valor compatible en 'habitaciones' para que plano3d/perfil.js
      // reaccione exactamente como en Compra (ver ETAPAS ahí).
      case 'answerPreferencias': {
        var prefs = ds.value || {};
        var nextAnswersP = Object.assign({}, state.answers);
        nextAnswersP.preferencias = prefs;
        nextAnswersP[ds.qid] = prefs.habitaciones >= 3 ? '3+' : String(prefs.habitaciones || 1);
        avanzarQuiz(state, nextAnswersP, false);
        break;
      }

      // Arriendo: estilo de vida, selección múltiple con mínimo 3 (ver
      // data.js). Reusa el id 'entorno_deseado' -- pero el VALOR real
      // (answers.estilo_vida) y el que entiende plano3d/entorno.js
      // (answers.entorno_deseado, solo el subconjunto con amenidad
      // equivalente) son distintos, así que necesita su propia acción.
      case 'answerEstiloVida': {
        var elegidos = ds.value || [];
        var mapaAmenidad = (window.GDF.data && window.GDF.data.ESTILO_A_AMENIDAD) || {};
        var mapeados = elegidos.filter(function (v) { return mapaAmenidad[v]; })
          .map(function (v) { return mapaAmenidad[v]; });
        var nextAnswersE = Object.assign({}, state.answers);
        nextAnswersE.estilo_vida = elegidos;
        nextAnswersE[ds.qid] = mapeados;
        avanzarQuiz(state, nextAnswersE, false);
        break;
      }

      // Resultado del paso 1 (POST /recomendaciones). Lo despacha main.js
      // cuando resuelve la promesa; `ds` ES el objeto que arma recommender.js.
      case 'recoResuelta':
        state.reco = {
          estado: ds.estado,
          leadId: ds.leadId || null,
          items: ds.items || [],
          totalCatalogo: ds.totalCatalogo || null,
          origenCatalogo: ds.origenCatalogo || null,
          error: ds.error || null,
          aproximado: !!ds.aproximado,
        };
        // Si la lista cambió, la selección anterior puede ya no existir.
        if (state.chosen && !state.reco.items.some(function (x) { return x.id === state.chosen; })) {
          state.chosen = null;
        }
        break;

      case 'recoCargando':
        state.reco.estado = 'cargando';
        state.reco.error = null;
        break;

      // GET /api/arriendo (ver js/arriendo.js y cargarArriendo() en main.js).
      // Mismo patrón que 'recoCargando'/'recoResuelta', en su propio campo.
      case 'arriendoCargando':
        state.arriendo = { estado: 'cargando', items: [], error: null };
        // Una búsqueda nueva vuelve a la página 1 -- si no, un segundo
        // intento con menos resultados podía dejar la vista en una página
        // que ya no existe.
        state.arriendoPagina = 0;
        break;

      case 'arriendoResuelta':
        state.arriendo = {
          estado: ds.estado,
          items: ds.items || [],
          error: ds.error || null,
        };
        break;

      // Paso 2: resultado de POST /api/llamar (ver js/llamada.js). `ds` es
      // el objeto que arma llamada.js: { estado, mensaje }.
      case 'llamadaCargando':
        state.llamada = { estado: 'cargando', mensaje: '' };
        break;

      case 'llamadaResuelta':
        state.llamada = { estado: ds.estado, mensaje: ds.mensaje || '' };
        break;

      // Botón "Reintentar" de la pantalla de cierre tras un error. main.js
      // detecta esta acción y vuelve a llamar a llamada.disparar().
      case 'reintentarLlamada':
        state.llamada = { estado: 'cargando', mensaje: '' };
        state.resumen = { estado: 'idle', datos: null };
        break;

      // Paso 3: ciclo de polling de /api/llamar/resultado (ver js/llamada.js
      // y main.js). `ds` en 'resumenListo' es el cuerpo que devolvió el
      // backend cuando `listo: true`.
      case 'resumenEsperando':
        state.resumen = { estado: 'esperando', datos: null };
        break;

      case 'resumenListo':
        state.resumen = { estado: 'listo', datos: ds };
        break;

      case 'resumenAgotado':
        state.resumen = { estado: 'agotado', datos: null };
        break;

      // Botón "Buscar resumen" tras agotar los intentos automáticos. Vuelve
      // a 'esperando' para que main.js relance el ciclo de polling.
      case 'reintentarResumen':
        state.resumen = { estado: 'esperando', datos: null };
        break;

      case 'goBack': {
        // En la primera pregunta no hay a dónde retroceder dentro del quiz:
        // regresa a escarapela (el paso anterior en el flujo completo).
        if (state.qi === 0) {
          // La demo pública no tiene registro: no se retrocede a él.
          if (window.GDF_DEMO_PUBLICA) return false;
          state.screen = 'escarapela';
          break;
        }
        var qList = qListFor(state.answers);
        var prev = qList[state.qi - 1];
        // Lo que se había elegido, SOLO para pintarlo marcado al volver (ver
        // quizPanel en templates.js). La respuesta sí se deshace —el 3D y el
        // matching retroceden con ella—; esto es memoria visual, nada lo lee
        // para calcular.
        state.respuestaPrevia = { qid: prev.id, v: state.answers[prev.id] };
        var nextAnswers2 = Object.assign({}, state.answers);
        delete nextAnswers2[prev.id];
        state.qi = state.qi - 1;
        state.answers = nextAnswers2;
        // El barrio vive fuera de `answers` (ver 'answerQuizZona' en main.js),
        // así que el delete de arriba no lo alcanza: si no se borra aquí,
        // al volver sobre la pregunta de ubicación seguiría anunciando el
        // barrio de la respuesta que se acaba de deshacer.
        //
        // `zonas` SI vive dentro de `answers` —es lo que leen matching.js y
        // machea.js— pero el delete de arriba solo quita la llave de la
        // pregunta (`zona`), así que hay que quitarla a mano o la respuesta
        // quedaría medio deshecha: sin `zona` pero con las localidades.
        //
        // `zonaSectores` NO se borra a propósito: es lo que se acaba de
        // elegir, y al volver aquí se recupera para poder corregirlo (ver
        // attachInputListeners). Deshacer la respuesta no es tirar el trabajo.
        if (prev.id === 'zona') {
          state.zonaBarrio = null;
          delete state.answers.zonas;
        }
        // El apartamento NO se pierde al retroceder, ni siquiera hasta la
        // primera pregunta: se queda sin piezas y en pantalla sigue la silueta.
        // Eso es lo que evita tener que reconstruir la escena por innerHTML.
        if (state.planta) state.planta.ajustada = false;
        break;
      }

      // Tocar "Llamar" en una tarjeta ES elegir el proyecto: el contrato manda
      // un solo `proyecto_elegido`, y aquí queda fijado en el mismo gesto que
      // lleva al cierre. Ya no hay un paso previo de marcar la tarjeta.
      case 'llamarProyecto': {
        if (!ds.value) return false;
        // Si el proyecto es de otra empresa, antes de llamar se pide permiso para compartirle los datos
        // (hoja "Antes de llamarte", js/consentimiento.js). Sin dueño conocido se llama como siempre.
        // En la demo pública no hay llamada ni datos que compartir: no se pide permiso.
        var C = window.GDF.consentimiento;
        if (!window.GDF_DEMO_PUBLICA && C && C.requierePermiso(C.duenoDeElegido(state, ds.value))) {
          state.permiso = { id: ds.value, aceptado: false };
          break;
        }
        state.chosen = ds.value;
        state.autorizaCompartir = null;
        state.screen = 'confirmacion';
        break;
      }

      case 'togglePermiso':
        if (!state.permiso) return false;
        state.permiso.aceptado = !state.permiso.aceptado;
        break;

      // La llamada sale solo con la casilla marcada: el botón sin marcar no hace nada.
      case 'confirmarPermiso': {
        if (!state.permiso || !state.permiso.aceptado) return false;
        var Cp = window.GDF.consentimiento;
        var aut = Cp.compartir(Cp.duenoDeElegido(state, state.permiso.id));
        state.chosen = state.permiso.id;
        state.autorizaCompartir = { version: aut.version, texto: aut.texto };
        state.permiso = null;
        state.screen = 'confirmacion';
        break;
      }

      case 'cancelarPermiso':
        if (!state.permiso) return false;
        state.permiso = null;
        break;

      // Las 3 acciones del desplegable de planos solo guardan la preferencia:
      // el repintado lo hace main.js por DOM directo (ver dispatch), porque
      // re-renderizar aquí cerraría el <details> y recargaría los planos.
      case 'setDetalleAbierto':
        state.detalleAbierto[ds.proyecto] = ds.valor === '1';
        break;

      case 'verTipologia':
        state.tipologiaActiva[ds.proyecto] = parseInt(ds.idx, 10) || 0;
        break;

      case 'goSeleccion':
        state.screen = 'result';
        break;

      case 'irAPagina': {
        // El destino llega como texto desde `data-pagina`. Se acota contra el
        // numero real de proyectos —no contra un 3 fijo— porque una tanda con
        // menos de 18 tiene menos paginas, y las flechas de los extremos van
        // deshabilitadas pero un teclado puede llegar igual.
        var porPag = window.GDF.recommender.POR_PAGINA || 6;
        var cuantas = Math.max(1, Math.ceil(((state.reco.items || []).length) / porPag));
        var destino = Number(ds && ds.pagina);
        if (isNaN(destino)) return false;
        destino = Math.min(Math.max(destino, 0), cuantas - 1);
        if (destino === state.recoPagina) return false;
        state.recoPagina = destino;
        break;
      }

      // --- Visor de fotos de Arriendo -----------------------------------
      case 'abrirVisor': {
        var inmVisor = (state.arriendo.items || []).filter(function (r) {
          return String(r.id_inmueble) === String(ds.inmueble);
        })[0];
        var fotos = (inmVisor && inmVisor.imagenes) || [];
        if (!fotos.length) return false;
        var desde = parseInt(ds.idx, 10) || 0;
        state.visor = {
          id: String(ds.inmueble),
          nombre: inmVisor.nombre || '',
          fotos: fotos,
          i: Math.min(Math.max(desde, 0), fotos.length - 1),
        };
        break;
      }

      case 'cerrarVisor':
        if (!state.visor) return false;
        state.visor = null;
        break;

      case 'visorMover': {
        if (!state.visor) return false;
        // Circular: desde la última se vuelve a la primera. Con 20 fotos,
        // toparse con una flecha muerta se siente como que algo falló.
        var total = state.visor.fotos.length;
        var paso = parseInt(ds.paso, 10) || 1;
        state.visor.i = (state.visor.i + paso + total) % total;
        break;
      }

      // Mismo patrón que 'irAPagina', para la grilla de Arriendo
      // (`state.arriendo.items` en vez de `state.reco.items`).
      case 'irAPaginaArriendo': {
        var porPagA = window.GDF.recommender.POR_PAGINA || 6;
        var cuantasA = Math.max(1, Math.ceil(((state.arriendo.items || []).length) / porPagA));
        var destinoA = Number(ds && ds.pagina);
        if (isNaN(destinoA)) return false;
        destinoA = Math.min(Math.max(destinoA, 0), cuantasA - 1);
        if (destinoA === state.arriendoPagina) return false;
        state.arriendoPagina = destinoA;
        break;
      }

      case 'restart': {
        var fresh = createInitial();
        Object.keys(fresh).forEach(function (k) {
          state[k] = fresh[k];
        });
        // "Empezar de nuevo" vuelve a la entrada. Cual es la entrada ya lo
        // decide `createInitial()` —splash suelta, escarapela embebida— asi
        // que aqui NO se fija a mano: escribir 'splash' devolvia al modal la
        // pantalla de bienvenida que precisamente se salta al abrirlo.
        state.screen = fresh.screen;
        // La demo pública no tiene registro: "Empezar de nuevo" vuelve a la primera pregunta.
        if (window.GDF_DEMO_PUBLICA) arrancarPreguntas(state);
        break;
      }

      default:
        return false;
    }
    return true;
  }

  /**
   * EL ÚNICO criterio del registro. Lo usan la plantilla, la validación en
   * vivo de main.js y 'startQuiz'; antes eran cuatro copias de la misma
   * condición. Devuelve cada campo por separado (para pintar su error) y `ok`.
   *
   * Machea (T4b) exige formato: nombre y apellidos de 2 letras o más, correo
   * con dominio (nombre@dominio.com) y un celular de 10 dígitos. Las
   * constructoras siguen con la regla de siempre (campos no vacíos y correo
   * con @ y punto), para no cambiarles el comportamiento.
   */
  // Paso del registro (o de la entrada de la demo pública) a la primera pregunta.
  function arrancarPreguntas(state) {
    state.answers = { afiliado: state.afiliado };
    state.qi = 0;
    state.screen = 'quiz';
    // El apartamento se elige AQUÍ y ya no cambia. Sale del nombre y el
    // apellido que se acaban de escribir, así que la misma persona ve
    // siempre el mismo plano y dos personas seguidas en un stand ven
    // planos distintos.
    state.planta = window.GDF.planta.elegirApartamento(state);
  }

  function validarRegistro(state) {
    var estricto = (window.GDF_MARCA || {}).slug === 'machea';
    var nombre = state.nombre.trim();
    var apellido = state.apellido.trim();
    var correo = state.correo.trim();
    var digitos = state.telefono.replace(/\D/g, '');
    var v = estricto
      ? {
          nombre: nombre.length >= 2,
          apellido: apellido.length >= 2,
          correo: /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(correo),
          telefono: digitos.length === 10,
        }
      : {
          nombre: !!nombre,
          apellido: !!apellido,
          correo: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo),
          telefono: !!state.telefono.trim(),
        };
    v.consent = !!state.consent;
    v.ok = v.nombre && v.apellido && v.correo && v.telefono && v.consent;
    return v;
  }

  window.GDF = window.GDF || {};
  window.GDF.state = {
    validarRegistro: validarRegistro,
    createInitial: createInitial,
    computeDerived: computeDerived,
    applyAction: applyAction,
    // Expuesto para findQuestionById() en main.js: necesita saber cuál
    // recorrido está activo (Compra/Arriendo) para resolver la pregunta
    // correcta por id -- ver el comentario de qListFor arriba.
    qListFor: qListFor,
  };
})();
