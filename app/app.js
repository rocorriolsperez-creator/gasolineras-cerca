// Mapa, ubicacion, marcadores y ranking.
(function () {
  'use strict';
  const { el, svg, precio, distancia, kw, fechaCorta, taza, ajustes, servicio } = Util;
  const $ = (id) => document.getElementById(id);

  const ZOOM_PRECIOS = 12.8;      // a partir de aqui se ven las tarjetas con precios
  const ZOOM_SERVICIOS = 10;      // y a partir de aqui se consultan aire, aseos y cafeterias
  const MAX_PROVINCIAS = 8;       // mas alla se pregunta antes de descargar
  const MAX_MARCADORES = 140;     // el resto se pinta como puntos de color
  const REFRESCO = 30 * 60e3;     // el Ministerio actualiza cada media hora
  const VACIO = { type: 'FeatureCollection', features: [] };

  const estado = {
    comb: ajustes.leer('combustible', 'g95'), // carburante o conector que se busca
    usuario: null,                // { lat, lon, precision, manual }
    siguiendo: false,
    marcando: false,              // esperando un toque para fijar la ubicacion
    todaEspana: false,
    seleccion: null,
  };
  if (!Datos.opcion(estado.comb)) estado.comb = 'g95';
  const combustible = () => Datos.opcion(estado.comb);
  const electrico = () => Boolean(combustible().electrico);

  // ---------- Mapa ----------

  const vista = ajustes.leer('vista', null);
  const mapa = new maplibregl.Map({
    container: 'mapa',
    style: 'https://tiles.openfreemap.org/styles/positron',
    center: vista ? vista.centro : [-3.9, 40.0],
    zoom: vista ? vista.zoom : 5.3,
    minZoom: 4, maxZoom: 18.5,
    dragRotate: false, pitchWithRotate: false, touchPitch: false,
    attributionControl: false,
  });
  mapa.touchZoomRotate.disableRotation();
  mapa.keyboard.disableRotation();
  mapa.addControl(new maplibregl.AttributionControl({
    compact: true,
    customAttribution: 'Precios: Ministerio (Geoportal de hidrocarburos). Electrolineras: REVE (Red Eléctrica)',
  }), 'bottom-left');

  // Los creditos se muestran al abrir y luego se pliegan en el boton (i).
  setTimeout(() => {
    const c = document.querySelector('.maplibregl-ctrl-attrib');
    if (c) { c.classList.remove('maplibregl-compact-show'); c.removeAttribute('open'); }
  }, 6000);

  let capasListas = false;
  // Basta con el estilo: no hay que esperar a que se dibuje todo el mapa.
  mapa.once('style.load', () => {
    // Nombres de lugares en español cuando existen.
    for (const c of mapa.getStyle().layers) {
      const t = c.type === 'symbol' && c.layout && c.layout['text-field'];
      if (t && JSON.stringify(t).includes('name')) {
        mapa.setLayoutProperty(c.id, 'text-field', ['coalesce', ['get', 'name:es'], ['get', 'name:latin'], ['get', 'name']]);
      }
    }
    mapa.addSource('precision', { type: 'geojson', data: VACIO });
    mapa.addSource('puntos', { type: 'geojson', data: VACIO });
    mapa.addLayer({ id: 'precision', type: 'fill', source: 'precision', paint: { 'fill-color': '#0b4fa8', 'fill-opacity': 0.1 } });
    mapa.addLayer({
      id: 'puntos', type: 'circle', source: 'puntos',
      layout: { 'circle-sort-key': ['get', 'orden'] },
      paint: {
        'circle-color': ['get', 'color'],
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 6, 3, 10, 5, 14, 7],
        'circle-stroke-color': '#fff', 'circle-stroke-width': 1.5,
      },
    });
    capasListas = true;
    pintarPrecision();
    actualizar();
  });
  mapa.on('click', 'puntos', (e) => { if (!estado.marcando) abrir(e.features[0].properties.id); });
  mapa.on('mouseenter', 'puntos', () => { mapa.getCanvas().style.cursor = 'pointer'; });
  mapa.on('mouseleave', 'puntos', () => { mapa.getCanvas().style.cursor = ''; });

  // ---------- Que se busca ----------

  function elegir(id) {
    const antes = electrico();
    estado.comb = id;
    ajustes.guardar('combustible', id);
    // Una gasolinera abierta no pinta nada entre electrolineras, y al reves.
    if (antes !== electrico()) Ficha.cerrar();
    actualizar();
    if (estado.seleccion) Ficha.mostrarCombustible(id);
  }

  // ---------- Ubicacion ----------

  const marcaUsuario = new maplibregl.Marker({
    element: el('div', { class: 'usuario', role: 'img', 'aria-label': 'Tu ubicación' }, el('i')),
  });

  function fijarUsuario(u) {
    const primera = !estado.usuario;
    estado.usuario = u;
    marcaUsuario.setLngLat([u.lon, u.lat]);
    if (primera) marcaUsuario.addTo(mapa);
    pintarPrecision();
    if (primera) {
      encuadrar = true;
      seguir(true);
      mapa.easeTo({ center: [u.lon, u.lat], zoom: 13.2, duration: 900 });
    } else if (estado.siguiendo) {
      mapa.easeTo({ center: [u.lon, u.lat], duration: 600 });
    } else if (capasListas) pintarMarcadores(); // las tarjetas se apartan de la persona
    pintarFlecha();
    pintarResumen();
  }

  // Abre el mapa lo justo para que se vean las estaciones mas proximas.
  let encuadrar = false;
  function verCercanas() {
    const u = estado.usuario || { lat: mapa.getCenter().lat, lon: mapa.getCenter().lng };
    const d = [];
    for (const e of Datos.estaciones(estado.comb)) if (Datos.ofrece(e, estado.comb)) d.push(Datos.metros(e, u));
    if (!d.length) return ampliar(-2);
    d.sort((a, b) => a - b);
    const c = mapa.getContainer(), radio = Math.min(c.clientWidth, c.clientHeight) / 2 - 110;
    const porPixel = d[Math.min(3, d.length - 1)] / Math.max(60, radio);
    const zoom = Math.log2(78271.5 * Math.cos(u.lat * Math.PI / 180) / porPixel);
    mapa.easeTo({ center: [u.lon, u.lat], zoom: Math.max(6, Math.min(13.2, zoom)), duration: 900 });
  }

  function pintarPrecision() {
    if (!capasListas) return;
    const u = estado.usuario;
    if (!u || !(u.precision > 15)) return mapa.getSource('precision').setData(VACIO);
    const anillo = [], dy = u.precision / 111320, dx = dy / Math.cos(u.lat * Math.PI / 180);
    for (let i = 0; i <= 48; i++) {
      const a = (i / 48) * 2 * Math.PI;
      anillo.push([u.lon + dx * Math.cos(a), u.lat + dy * Math.sin(a)]);
    }
    mapa.getSource('precision').setData({ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [anillo] } });
  }

  // Al seguir al usuario, el zoom se hace alrededor de el y nunca sale de la vista.
  function seguir(si) {
    estado.siguiendo = si;
    $('ubicar').setAttribute('aria-pressed', String(si));
    for (const g of [mapa.scrollZoom, mapa.touchZoomRotate]) {
      g.disable();
      g.enable(si ? { around: 'center' } : undefined);
    }
    mapa.touchZoomRotate.disableRotation();
  }
  mapa.on('dragstart', () => { if (estado.siguiendo) seguir(false); });

  let vigilancia = null;
  function pedirUbicacion() {
    if (!navigator.geolocation) return sinUbicacion('Este navegador no permite conocer tu ubicación.');
    if (vigilancia !== null) navigator.geolocation.clearWatch(vigilancia);
    if (!estado.usuario) avisar('ubicacion', 'Buscando tu ubicación…');
    vigilancia = navigator.geolocation.watchPosition((p) => {
      quitarAviso('ubicacion');
      fijarUsuario({ lat: p.coords.latitude, lon: p.coords.longitude, precision: p.coords.accuracy, manual: false });
    }, (e) => {
      if (estado.usuario) return; // se conserva la ultima posicion conocida
      sinUbicacion(e.code === 1
        ? 'No tengo permiso para ver tu ubicación. Actívalo en el navegador o márcala tú en el mapa.'
        : 'No se ha podido obtener tu ubicación. Prueba otra vez o márcala tú en el mapa.');
    }, { enableHighAccuracy: true, maximumAge: 10000, timeout: 20000 });
  }
  function sinUbicacion(texto) {
    avisar('ubicacion', texto, [['Marcar en el mapa', marcarEnMapa], ['Reintentar', pedirUbicacion]]);
  }
  function marcarEnMapa() {
    estado.marcando = true;
    document.body.classList.add('marcando');
    avisar('ubicacion', 'Toca el mapa en el punto donde estás.', [['Cancelar', () => { terminarMarcado(); quitarAviso('ubicacion'); }]]);
  }
  function terminarMarcado() {
    estado.marcando = false;
    document.body.classList.remove('marcando');
  }
  mapa.on('click', (e) => {
    if (!estado.marcando) return;
    if (vigilancia !== null) { navigator.geolocation.clearWatch(vigilancia); vigilancia = null; }
    terminarMarcado();
    quitarAviso('ubicacion');
    fijarUsuario({ lat: e.lngLat.lat, lon: e.lngLat.lng, precision: 0, manual: true });
  });

  function volverAMi() {
    if (!estado.usuario) return pedirUbicacion();
    seguir(true);
    mapa.easeTo({ center: [estado.usuario.lon, estado.usuario.lat], zoom: Math.max(mapa.getZoom(), 11), duration: 700 });
  }
  $('ubicar').addEventListener('click', volverAMi);
  $('flecha').addEventListener('click', volverAMi);
  let zoomMeta = 0;
  function ampliar(paso) {
    const u = estado.usuario;
    // Las pulsaciones seguidas se acumulan aunque la animacion no haya terminado.
    zoomMeta = Math.min(18, Math.max(4, Math.round((mapa.isEasing() && zoomMeta ? zoomMeta : mapa.getZoom()) + paso)));
    mapa.easeTo({ zoom: zoomMeta, duration: 300, ...(estado.siguiendo && u ? { center: [u.lon, u.lat] } : {}) });
  }
  $('acercar').addEventListener('click', () => ampliar(1));
  $('alejar').addEventListener('click', () => ampliar(-1));

  // Si la persona queda fuera de la vista, una flecha en el borde indica donde esta.
  function pintarFlecha() {
    const f = $('flecha'), u = estado.usuario;
    if (!u) { f.hidden = true; return; }
    const r = zonaVisible(), p = mapa.project([u.lon, u.lat]), ficha = $('ficha').getBoundingClientRect();
    if (ficha.width) { if (ficha.left > 0) r.x1 = ficha.left; else r.y1 = ficha.top; }
    if (p.x >= r.x0 && p.x <= r.x1 && p.y >= r.y0 && p.y <= r.y1) { f.hidden = true; return; }
    r.x1 -= 60; // sitio de los botones
    const cx = (r.x0 + r.x1) / 2, cy = (r.y0 + r.y1) / 2, dx = p.x - cx, dy = p.y - cy;
    const k = Math.min((r.x1 - r.x0 - 160) / 2 / Math.abs(dx || 1e-6), (r.y1 - r.y0 - 60) / 2 / Math.abs(dy || 1e-6));
    f.hidden = false;
    f.style.transform = `translate(${cx + dx * k}px, ${cy + dy * k}px) translate(-50%, -50%)`;
    f.querySelector('svg').style.transform = `rotate(${Math.atan2(dx, -dy)}rad)`;
  }
  mapa.on('move', pintarFlecha);

  // ---------- Avisos ----------

  // Solo se muestra un aviso a la vez: el primero de esta lista que este activo.
  const PRIORIDAD = ['precios', 'cargadores', 'ubicacion', 'zona', 'carga', 'vacio', 'instalar'];
  const SIN_RED = 'No hay conexión a internet. Los precios se cargarán en cuanto vuelva.';
  const avisos = new Map();
  function avisar(clave, texto, acciones) { avisos.set(clave, { texto, acciones: acciones || [] }); pintarAviso(); }
  function quitarAviso(clave) { if (avisos.delete(clave)) pintarAviso(); }
  function pintarAviso() {
    const a = avisos.get(PRIORIDAD.find((k) => avisos.has(k)));
    $('aviso').hidden = !a;
    if (!a) return;
    $('aviso').querySelector('p').textContent = a.texto;
    $('aviso').querySelector('.acciones').replaceChildren(...a.acciones.map(([t, f]) => el('button', { type: 'button', onclick: f }, t)));
  }

  // En el movil los botones se colocan encima de lo que ocupe el pie.
  new ResizeObserver(() => {
    document.documentElement.style.setProperty('--pie', $('pie').offsetHeight + 'px');
    if (capasListas) pintarMarcadores();
  }).observe($('pie'));

  // ---------- Carga de provincias a la vista ----------

  const cargando = new Set(), falladas = new Map(), serviciosPedidos = new Set();

  function cargarVista() {
    if (electrico()) {
      for (const k of ['zona', 'precios', 'carga']) quitarAviso(k);
      cargarElectrolineras();
      return true;
    }
    quitarAviso('cargadores');
    const b = mapa.getBounds();
    const ids = Datos.provinciasEn(b.getWest(), b.getSouth(), b.getEast(), b.getNorth());
    if (ids.length > MAX_PROVINCIAS && !estado.todaEspana) {
      avisar('zona', 'Acerca el mapa para comparar las gasolineras de tu zona.', [['Cargar toda España (12 MB)', () => {
        estado.todaEspana = true;
        cargarVista();
      }]]);
      return false;
    }
    quitarAviso('zona');
    const caducada = (p) => p && Date.now() - p.cargada > REFRESCO;
    for (const id of ids) {
      const p = Datos.provincias.get(id);
      if ((!p || caducada(p)) && !cargando.has(id) && !(falladas.get(id) > Date.now())) cargar(id);
      if (p && mapa.getZoom() >= ZOOM_SERVICIOS) cargarServicios(id);
    }
    return true;
  }

  async function cargar(id) {
    cargando.add(id);
    if (!Datos.provincias.has(id)) avisar('carga', 'Cargando precios…');
    try {
      await Datos.cargarProvincia(id);
      serviciosPedidos.delete(id);
      falladas.delete(id);
      quitarAviso('precios');
      refrescarSeleccion();
    } catch {
      falladas.set(id, Date.now() + 60e3);
      if (!electrico()) avisar('precios', navigator.onLine ? 'El servicio de precios del Ministerio no responde.' : SIN_RED, [['Reintentar', () => {
        falladas.clear(); quitarAviso('precios'); cargarVista();
      }]]);
    } finally {
      cargando.delete(id);
      if (!cargando.size) quitarAviso('carga');
      actualizar();
    }
  }

  async function cargarServicios(id) {
    if (serviciosPedidos.has(id)) return;
    serviciosPedidos.add(id);
    try {
      await Datos.cargarServicios(id);
      actualizar();
      if (estado.seleccion && estado.seleccion.prov === id) Ficha.pintarServicios();
    } catch {
      setTimeout(() => serviciosPedidos.delete(id), 120e3); // los precios siguen funcionando
    }
  }

  // Los datos de electrolineras vienen enteros en un archivo que se renueva cada
  // dia. Si aun no es el de hoy se vuelve a mirar: enseguida en este ordenador,
  // donde el servidor local lo esta bajando, y con mas calma en la web publicada.
  const LOCAL = ['localhost', '127.0.0.1'].includes(location.hostname);
  const ESPERA = LOCAL ? 60e3 : 30 * 60e3;
  let pidiendo = false, reintento = null;
  async function cargarElectrolineras() {
    const E = Datos.electrolineras, hace = Date.now() - E.consultada;
    if (pidiendo || hace < (!E.fecha ? 5e3 : Datos.esDeHoy() ? 60 * 60e3 : ESPERA)) return;
    pidiendo = true;
    if (!E.fecha) avisar('cargadores', 'Cargando electrolineras…');
    let nuevo = false;
    try { nuevo = await Datos.cargarElectrolineras(); } catch { E.consultada = Date.now(); }
    pidiendo = false;
    clearTimeout(reintento);
    if (!E.fecha || !Datos.esDeHoy()) {
      reintento = setTimeout(() => { if (electrico() && !document.hidden) cargarVista(); }, E.fecha ? ESPERA + 30e3 : 15e3);
    }
    if (nuevo) refrescarSeleccion();
    if (!electrico()) return;
    if (E.fecha) quitarAviso('cargadores');
    else avisar('cargadores', !navigator.onLine ? SIN_RED : LOCAL ? 'El registro de electrolineras todavía no está descargado. La primera vez tarda unos minutos.'
      : 'No se ha podido cargar el registro de electrolineras. Se vuelve a intentar enseguida.');
    if (nuevo) actualizar();
  }

  // Tras renovar los datos, la ficha abierta pasa a mostrar los nuevos.
  function refrescarSeleccion() {
    const e = estado.seleccion && buscar(estado.seleccion.id);
    if (e && e !== estado.seleccion) { estado.seleccion = e; Ficha.refrescar(e); }
  }

  setInterval(() => { if (!document.hidden) cargarVista(); }, 5 * 60e3);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) cargarVista(); });
  addEventListener('online', () => { falladas.clear(); cargarVista(); });

  // ---------- Ranking de lo que se ve ----------

  function zonaVisible() {
    const c = mapa.getContainer(), cab = $('cabecera').getBoundingClientRect(), pie = $('pie').getBoundingClientRect();
    return { x0: 0, x1: c.clientWidth, y0: Math.min(cab.bottom, c.clientHeight / 3), y1: pie.height ? pie.top : c.clientHeight };
  }

  const VERDE = '#15803d', ROJO = '#c81e1e', GRIS = '#8b95a1', TINTA = '#12202f';
  const RAMPA = [[247, 214, 72], [245, 166, 35], [234, 106, 26]]; // amarillo, ambar, naranja
  function colorIntermedio(t) {
    const x = Math.min(0.9999, Math.max(0, t)) * 2, i = Math.floor(x), f = x - i;
    return `rgb(${RAMPA[i].map((v, k) => Math.round(v + (RAMPA[i + 1][k] - v) * f)).join(',')})`;
  }

  // Ordena por precio las estaciones a la vista que venden lo que se busca. Con
  // precios iguales va antes la mas cercana, y las empatadas con la mas barata o
  // la mas cara comparten su color. Las electrolineras sin precio publicado no
  // tienen puesto ni color de precio: van en un tono neutro, por cercania.
  function clasificar() {
    const r = zonaVisible(), comb = estado.comb, u = estado.usuario, ev = electrico(), con = [], sin = [];
    if (ev) Datos.ponerPrecios();
    const [no, se] = [mapa.unproject([r.x0, r.y0]), mapa.unproject([r.x1, r.y1])];
    for (const e of Datos.estaciones(comb)) {
      if (e.lon < no.lng || e.lon > se.lng || e.lat > no.lat || e.lat < se.lat) continue;
      if (ev && !Datos.ofrece(e, comb)) continue;
      (e.p[comb] ? con : sin).push({ e, v: e.p[comb], d: u ? Datos.metros(e, u) : 0, kw: ev ? Datos.potencia(e, comb) : 0 });
    }
    const porId = (a, b) => (a.e.id < b.e.id ? -1 : 1);
    con.sort((a, b) => a.v - b.v || a.d - b.d || porId(a, b));
    if (ev) sin.sort((a, b) => a.d - b.d || b.kw - a.kw || porId(a, b));
    const n = con.length, min = n && con[0].v, max = n && con[n - 1].v;
    con.forEach((x, i) => {
      x.puesto = i + 1;
      x.color = x.v === min ? VERDE : x.v === max ? ROJO : colorIntermedio(n > 3 ? (i - 1) / (n - 3) : 0.5);
      x.tinta = x.v === min || x.v === max ? '#fff' : '#1c1405';
    });
    for (const x of sin) { x.puesto = 0; x.color = ev ? TINTA : GRIS; x.tinta = '#fff'; }
    return { con, sin, min, max };
  }

  // ---------- Marcadores ----------

  const marcadores = new Map(); // id -> { marca, firma }
  let ranking = { con: [], sin: [] };

  // Lineas de la tarjeta: precio de cada carburante o potencia de cada conector.
  const PRINCIPALES = ['g95', 'g98', 'goa', 'gop'];
  function filasTarjeta(e) {
    if (e.ev) {
      const tipos = new Map(), buscado = combustible().tipo;
      for (const c of e.conectores) {
        const t = tipos.get(c.tipo) || { kw: 0, pr: 0 };
        // Con precio, la potencia que se indica es la del conector que lo cobra.
        if (c.pr && (!t.pr || c.pr < t.pr || (c.pr === t.pr && c.kw > t.kw))) { t.pr = c.pr; t.kw = c.kw; }
        else if (!t.pr) t.kw = Math.max(t.kw, c.kw);
        tipos.set(c.tipo, t);
      }
      return [...tipos].sort((a, b) => (b[0] === buscado) - (a[0] === buscado)).slice(0, 3).map(([tipo, t]) => ({
        activa: tipo === buscado, nombre: Datos.TOMAS[tipo], kw: t.pr && t.kw && ['ccs', 't2'].includes(tipo) ? kw(Math.round(t.kw)) : '',
        valor: t.pr ? precio(t.pr) : t.kw ? kw(t.kw) : '–', unidad: t.pr ? ' euros por kWh' : '',
      }));
    }
    const ids = PRINCIPALES.filter((c) => e.p[c]);
    if (e.p[estado.comb] && !ids.includes(estado.comb)) ids.unshift(estado.comb);
    if (!ids.length) ids.push(...Object.keys(e.p).slice(0, 3));
    return ids.map((c) => ({ activa: c === estado.comb, nombre: Datos.opcion(c).corto, valor: precio(e.p[c]), unidad: ' euros' }));
  }

  // Pastillas del pie de la tarjeta.
  const TEXTO_AIRE = { gratis: 'Aire gratis', pago: 'Aire de pago', si: 'Aire' };
  function extrasTarjeta(e) {
    if (e.ev) return [[e.tomas === 1 ? '1 punto' : e.tomas + ' puntos', ''], ...(e.horario === 'L-D: 24H' ? [['24 h', '']] : []),
      ...(e.entorno.some((x) => x === 'CAFE' || x === 'RESTAURANT') ? [['', 'cafe', 'café o comida cerca']] : [])];
    const aire = servicio(e, 'aire').valor, aseos = servicio(e, 'aseos').valor;
    const parada = servicio(e, 'descanso').valor;
    const otros = Object.keys(e.p).length - filasTarjeta(e).length;
    const r = [
      parada === 'cafe' ? ['', 'cafe', 'café o comida cerca'] : parada === 'area' && ['Área', '', 'área de servicio'],
      TEXTO_AIRE[aire] && [TEXTO_AIRE[aire], aire === 'gratis' ? 'gratis' : ''],
      aseos && aseos !== 'no' && ['WC', '', 'aseos'],
    ].filter(Boolean);
    // Cuantos carburantes mas vende solo se indica si queda sitio.
    if (otros > 0 && r.length < 3) r.push(['+' + otros, 'mas', otros === 1 ? '1 carburante más' : otros + ' carburantes más']);
    return r;
  }

  function crearTarjeta(x, ancla) {
    const { e } = x, filas = filasTarjeta(e), extras = extrasTarjeta(e);
    return el('button', {
      type: 'button', class: 'tarjeta', 'data-ancla': ancla, style: `--c:${x.color};--t:${x.tinta}`,
      'aria-label': [e.marca, ...filas.map((f) => `${f.nombre}${f.kw ? ' de ' + f.kw : ''} ${f.valor}${f.unidad}`), ...extras.map(([t, , voz]) => voz || t)].join(', '),
    },
    el('span', { class: 'marca' }, x.puesto ? el('b', {}, x.puesto) : null, el('span', {}, e.marca)),
    filas.map((f) => el('span', { class: 'fila' + (f.activa ? ' activa' : '') }, el('span', {}, f.nombre, f.kw ? el('small', {}, f.kw) : null), el('span', {}, f.valor))),
    extras.length ? el('span', { class: 'extras' }, extras.map(([t, c]) => el('span', { class: c }, c === 'cafe' ? taza() : t))) : null);
  }
  const crearNumero = (x) => el('button', {
    type: 'button', class: 'numero' + (x.puesto > 999 ? ' largo' : ''), style: `--c:${x.color};--t:${x.tinta}`,
    'aria-label': `Puesto ${x.puesto}: ${x.e.marca}, ${precio(x.v)} euros`,
  }, String(x.puesto));
  const potenciaTexto = (x) => (x.kw ? kw(x.kw) : 'potencia no indicada');
  const crearRayo = (x) => el('button', {
    type: 'button', class: 'rayo', style: `--c:${x.color};--t:${x.tinta}`, 'aria-label': `Electrolinera ${x.e.marca}, ${potenciaTexto(x)}`,
  }, svg('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }, svg('path', { d: 'M13.5 2 5 13.5h5.5L9.5 22 19 10h-6z' })));
  const crearEtiqueta = (x) => el('button', {
    type: 'button', class: 'etiqueta', style: `--c:${x.color};--t:${x.tinta}`,
    'aria-label': `${x.e.marca}, ${x.v ? precio(x.v) + ' euros' : potenciaTexto(x)}`,
  }, x.v ? precio(x.v) : kw(x.kw));
  const CREAR = { tarjeta: crearTarjeta, numero: crearNumero, rayo: crearRayo, etiqueta: crearEtiqueta };

  const choca = (a, lista) => lista.some((b) => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0);
  const caja = (x0, y0, w, h) => ({ x0, y0, x1: x0 + w, y1: y0 + h });

  // Coloca cada estacion sin tapar a las demas ni a la persona. La que no cabe
  // pasa a un formato mas pequeño: tarjeta -> etiqueta (precio o kW) -> punto.
  function distribuir() {
    const conPrecios = mapa.getZoom() >= ZOOM_PRECIOS, ev = electrico(), puestos = [];
    const ocupado = ['cabecera', 'controles', 'resumen', 'ficha'].map((id) => {
      const r = $(id).getBoundingClientRect();
      return caja(r.left, r.top, r.width, r.height);
    }).filter((c) => c.x1 > c.x0);
    if (estado.usuario) {
      const p = mapa.project([estado.usuario.lon, estado.usuario.lat]);
      ocupado.push(caja(p.x - 13, p.y - 13, 26, 26));
    }
    const { con, sin } = ranking, n = con.length;
    // Primero la elegida, la mas barata y la mas cara; despues, por precio.
    const orden = [...new Set([...con, ...sin].filter((x) => estado.seleccion && x.e.id === estado.seleccion.id)
      .concat(con.slice(0, 1), n > 1 ? con[n - 1] : [], con, conPrecios || ev ? sin : []))];
    const puntos = conPrecios || ev ? [] : sin.slice();
    for (const x of orden) x.p = mapa.project([x.e.lon, x.e.lat]);
    const tapadas = (c, x) => orden.filter((o) => o !== x && o.p.x > c.x0 - 4 && o.p.x < c.x1 + 4 && o.p.y > c.y0 - 4 && o.p.y < c.y1 + 4).length;
    for (const x of orden) {
      const p = x.p, elegida = estado.seleccion && x.e.id === estado.seleccion.id;
      let hecho = null;
      if (puestos.length < MAX_MARCADORES) {
        if (conPrecios) {
          const h = 27 + filasTarjeta(x.e).length * 19 + (extrasTarjeta(x.e).length ? 21 : 4), w = 116, s = 9;
          const opciones = {
            arriba: caja(p.x - w / 2, p.y - h - s, w, h + s), derecha: caja(p.x, p.y - h / 2, w + s, h),
            izquierda: caja(p.x - w - s, p.y - h / 2, w + s, h), abajo: caja(p.x - w / 2, p.y, w, h + s),
          };
          // De los lados libres, el que menos estaciones vecinas tape.
          let menos = Infinity;
          for (const a in opciones) {
            if (choca(opciones[a], ocupado)) continue;
            const t = tapadas(opciones[a], x);
            if (t < menos) { menos = t; hecho = ['tarjeta', a, opciones[a]]; }
          }
          if (menos > 0 && !elegida && (x.puesto || x.kw)) {
            const w2 = x.v ? 50 : 62, c = caja(p.x - w2 / 2, p.y - 12, w2, 24);
            if (!choca(c, ocupado)) hecho = ['etiqueta', 'centro', c];
          }
        } else {
          const c = caja(p.x - 15, p.y - 15, 30, 30);
          if (!choca(c, ocupado)) hecho = [x.puesto ? 'numero' : 'rayo', 'centro', c];
        }
      }
      if (hecho) { ocupado.push(hecho[2]); puestos.push([x, hecho[0], hecho[1]]); } else puntos.push(x);
    }
    return { puestos, puntos };
  }

  const ANCLAS = { arriba: 'bottom', abajo: 'top', izquierda: 'right', derecha: 'left', centro: 'center' };
  function pintarMarcadores() {
    const { puestos, puntos } = distribuir(), vivos = new Set();
    for (const [x, tipo, ancla] of puestos) {
      const { e } = x;
      vivos.add(e.id);
      // La firma recoge todo lo que se ve: si cambia algo, se vuelve a crear.
      const firma = [tipo, ancla, x.puesto, x.color, estado.comb, x.v, x.kw]
        .concat(tipo === 'tarjeta' ? [filasTarjeta(e).map((f) => f.valor + f.kw), extrasTarjeta(e)] : []).join('|');
      let m = marcadores.get(e.id);
      if (!m || m.firma !== firma) {
        if (m) m.marca.remove();
        const nodo = CREAR[tipo](x, ancla);
        nodo.addEventListener('click', (ev) => { if (!estado.marcando) { ev.stopPropagation(); abrir(e.id); } });
        m = { firma, nodo, marca: new maplibregl.Marker({ element: nodo, anchor: ANCLAS[ancla] }).setLngLat([e.lon, e.lat]).addTo(mapa) };
        nodo.removeAttribute('role');
        marcadores.set(e.id, m);
      }
      m.nodo.classList.toggle('elegida', Boolean(estado.seleccion && estado.seleccion.id === e.id));
    }
    for (const [id, m] of marcadores) if (!vivos.has(id)) { m.marca.remove(); marcadores.delete(id); }
    mapa.getSource('puntos').setData({
      type: 'FeatureCollection',
      features: puntos.map((x) => ({
        type: 'Feature', geometry: { type: 'Point', coordinates: [x.e.lon, x.e.lat] },
        properties: { id: x.e.id, color: x.color, orden: x.puesto ? -x.puesto : -1e6 },
      })),
    });
  }

  // De cuando son los datos que se estan viendo.
  function textoFecha() {
    const hoy = Datos.isoMadrid(new Date());
    if (electrico()) {
      const f = Datos.electrolineras.fecha, dia = f && Datos.isoMadrid(new Date(f));
      const que = ranking.con.length ? 'Precios' : 'Registro';
      return !f ? '' : dia === hoy ? que + ' de hoy' : `${que} del ${fechaCorta(dia)}`;
    }
    const clave = (p) => p.fecha + p.hora.padStart(5, '0');
    const p = [...new Set(ranking.con.map((x) => x.e.prov))].map((id) => Datos.provincias.get(id)).filter(Boolean)
      .sort((a, b) => (clave(a) < clave(b) ? -1 : 1))[0];
    return !p ? '' : `Precios ${p.fecha === hoy ? 'de hoy' : `del ${fechaCorta(p.fecha)}`}, ${p.hora}`;
  }

  function pintarResumen() {
    const { con, sin } = ranking, b = $('resumen'), ev = electrico(), u = estado.usuario;
    const total = con.length + (ev ? sin.length : 0);
    b.hidden = !total;
    if (!total) return;
    const x = con[0] || sin[0];
    b.replaceChildren(
      el('span', { class: 'cuenta' }, `${total} a la vista`, con.length ? el('i', { 'aria-hidden': 'true' }) : null),
      el('span', { class: 'destacada' },
        el('span', { class: 'barata' },
          el('span', {}, `${con.length ? 'Más barata' : u ? 'Más cercana' : 'Más potente'}: ${x.e.marca}`),
          el('b', {}, x.v ? `${precio(x.v)} €${ev ? '/kWh' : ''}` : x.kw ? kw(x.kw) : ''),
          u ? el('span', {}, 'a ' + distancia(Datos.metros(x.e, u))) : null),
        el('small', {}, textoFecha() + (ev && !con.length ? ', sin precios publicados' : ''))));
    b.onclick = () => abrir(x.e.id);
  }

  let zoomPintado = 0;
  function repintar(comparar) {
    zoomPintado = mapa.getZoom();
    ranking = comparar ? clasificar() : { con: [], sin: [] };
    pintarMarcadores();
    pintarResumen();
    if (estado.seleccion) Ficha.pintarPuesto(puestoDe(estado.seleccion.id));
  }
  function puestoDe(id) {
    const x = ranking.con.find((k) => k.e.id === id);
    return x ? { n: x.puesto, de: ranking.con.length, color: x.color, tinta: x.tinta } : null;
  }
  // Durante el gesto de zoom se recolocan los marcadores sin descargar nada.
  mapa.on('zoom', () => {
    if (capasListas && ranking.con.length + ranking.sin.length && Math.abs(mapa.getZoom() - zoomPintado) > 0.35) repintar(true);
  });

  function actualizar() {
    if (!capasListas) return;
    const comparar = cargarVista(), ev = electrico();
    repintar(comparar);
    const hay = ranking.con.length + (ev ? ranking.sin.length : 0);
    const listo = ev ? Datos.electrolineras.fecha : !cargando.size && !falladas.size;
    if (comparar && listo && !hay) {
      avisar('vacio', ev ? `No hay electrolineras${combustible().tipo ? ' con ' + combustible().corto : ''} en esta parte del mapa.`
        : ranking.sin.length ? `Ninguna gasolinera a la vista vende ${combustible().nombre}.`
          : 'No hay gasolineras en esta parte del mapa.', [['Ver las más cercanas', verCercanas]]);
      if (encuadrar && !mapa.isMoving()) { encuadrar = false; verCercanas(); }
    } else {
      quitarAviso('vacio');
      if (hay && !mapa.isMoving()) encuadrar = false;
    }
  }
  mapa.on('moveend', () => {
    const c = mapa.getCenter();
    ajustes.guardar('vista', { centro: [c.lng, c.lat], zoom: mapa.getZoom() });
    actualizar();
  });
  mapa.on('resize', () => actualizar());

  // ---------- Ficha ----------

  function buscar(id) {
    if (String(id).startsWith('ev:')) return Datos.electrolineras.estaciones.find((x) => x.id === id) || null;
    for (const { estaciones } of Datos.provincias.values()) {
      const e = estaciones.find((x) => x.id === id);
      if (e) return e;
    }
    return null;
  }
  function abrir(id) {
    const e = buscar(id);
    if (!e) return;
    estado.seleccion = e;
    seguir(false);
    Ficha.abrir(e, {
      comb: e.ev || e.p[estado.comb] ? estado.comb : Object.keys(e.p)[0],
      distancia: estado.usuario ? Datos.metros(e, estado.usuario) : null,
      puesto: puestoDe(id),
      alCorregir: actualizar,
      alCerrar: () => {
        estado.seleccion = null;
        pintarMarcadores();
        pintarFlecha();
        const m = marcadores.get(id);
        if (m) m.nodo.focus({ preventScroll: true });
      },
    });
    // Deja la estacion en la parte del mapa que no tapa la ficha.
    const f = $('ficha').getBoundingClientRect(), c = mapa.getContainer(), abajo = f.width > c.clientWidth * 0.8;
    const p = mapa.project([e.lon, e.lat]), r = zonaVisible();
    const libre = { x0: r.x0 + 70, x1: (abajo ? r.x1 : f.left) - 70, y0: r.y0 + 110, y1: (abajo ? f.top : r.y1) - 20 };
    if (p.x < libre.x0 || p.x > libre.x1 || p.y < libre.y0 || p.y > libre.y1) {
      mapa.panBy([p.x - (libre.x0 + libre.x1) / 2, p.y - (libre.y0 + libre.y1) / 2], { duration: 500 });
    } else { pintarMarcadores(); pintarFlecha(); }
  }

  // ---------- Instalacion en el movil ----------

  // Android avisa de que se puede instalar y deja hacerlo con un boton. En el
  // iPhone solo se puede desde el menu Compartir, asi que se explica. Quien lo
  // descarta no vuelve a verlo.
  const instalada = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  const ofrecer = (texto, acciones) => {
    if (instalada || ajustes.leer('sinInstalar', false)) return;
    avisar('instalar', texto, acciones);
  };
  const descartar = () => { ajustes.guardar('sinInstalar', true); quitarAviso('instalar'); };
  addEventListener('beforeinstallprompt', (e) => {
    if (!matchMedia('(pointer: coarse)').matches) return; // en el ordenador basta el icono del navegador
    e.preventDefault();
    ofrecer('Puedes instalar la app en este móvil.', [
      ['Instalar', () => { quitarAviso('instalar'); e.prompt(); }], ['Ahora no', descartar],
    ]);
  });
  addEventListener('appinstalled', () => quitarAviso('instalar'));
  if (/iPhone|iPad/.test(navigator.userAgent)) {
    ofrecer('Para instalarla, toca Compartir y luego «Añadir a pantalla de inicio».', [['Entendido', descartar]]);
  }
  // En el ordenador la app deja de funcionar al cerrar el servidor local, asi que
  // la copia para abrir sin cobertura solo se guarda en la web publicada.
  if (!LOCAL && 'serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});

  Menu.iniciar(estado.comb, elegir);
  seguir(false);
  pedirUbicacion();
})();
