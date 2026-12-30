// Fuentes de datos: precios del Ministerio, electrolineras de REVE y servicios de OpenStreetMap.
(function (root) {
  'use strict';

  // El Ministerio ha cambiado de dominio; el antiguo queda como reserva.
  const BASES = [
    'https://energia.serviciosmin.gob.es/ServiciosRESTCarburantes/PreciosCarburantes',
    'https://sedeaplicaciones.minetur.gob.es/ServiciosRESTCarburantes/PreciosCarburantes',
  ];
  const OVERPASS = 'https://overpass-api.de/api/interpreter';

  // "forma" y "sello" siguen el etiquetado europeo que llevan los surtidores:
  // circulo para gasolina, cuadrado para diesel y rombo para gases.
  const CARBURANTES = [
    { id: 'g95', campo: 'Precio Gasolina 95 E5', nombre: 'Gasolina 95', corto: '95', forma: 'circulo', sello: 'E5' },
    { id: 'g98', campo: 'Precio Gasolina 98 E5', nombre: 'Gasolina 98', corto: '98', forma: 'circulo', sello: 'E5' },
    { id: 'goa', campo: 'Precio Gasoleo A', nombre: 'Diésel', corto: 'Diésel', forma: 'cuadrado', sello: 'B7' },
    { id: 'gop', campo: 'Precio Gasoleo Premium', nombre: 'Diésel premium', corto: 'Diésel+', forma: 'cuadrado', sello: 'B7' },
    { id: 'glp', campo: 'Precio Gases licuados del petróleo', nombre: 'Autogás (GLP)', corto: 'GLP', forma: 'rombo', sello: 'LPG' },
    { id: 'g95p', campo: 'Precio Gasolina 95 E5 Premium', nombre: 'Gasolina 95 premium', corto: '95+', forma: 'circulo', sello: 'E5' },
    { id: 'e10', campo: 'Precio Gasolina 95 E10', nombre: 'Gasolina 95 E10', corto: '95 E10', forma: 'circulo', sello: 'E10' },
    { id: 'gre', campo: 'Precio Gasolina Renovable', nombre: 'Gasolina renovable', corto: 'Gas. ren.', forma: 'circulo', sello: 'REN' },
    { id: 'dre', campo: 'Precio Diésel Renovable', nombre: 'Diésel renovable', corto: 'Dié. ren.', forma: 'cuadrado', sello: 'XTL' },
    { id: 'gob', campo: 'Precio Gasoleo B', nombre: 'Gasóleo B (agrícola)', corto: 'Gasóleo B', forma: 'cuadrado', sello: 'B' },
    { id: 'gnc', campo: 'Precio Gas Natural Comprimido', nombre: 'Gas natural (GNC)', corto: 'GNC', forma: 'rombo', sello: 'CNG', unidad: 'kg' },
    { id: 'gnl', campo: 'Precio Gas Natural Licuado', nombre: 'Gas natural (GNL)', corto: 'GNL', forma: 'rombo', sello: 'LNG', unidad: 'kg' },
    { id: 'hid', campo: 'Precio Hidrogeno', nombre: 'Hidrógeno', corto: 'H₂', forma: 'rombo', sello: 'H2', unidad: 'kg' },
    { id: 'adb', campo: 'Precio Adblue', nombre: 'AdBlue', corto: 'AdBlue', forma: 'cuadrado', sello: 'AD' },
  ];

  // Las electrolineras se buscan por conector. El sello es el europeo de los
  // vehiculos electricos: un hexagono con la letra de la toma.
  const CARGADORES = [
    { id: 'ev', nombre: 'Todos los cargadores', corto: 'Todos', forma: 'hexagono', sello: 'EV', unidad: 'kWh', electrico: true },
    { id: 'ev-ccs', tipo: 'ccs', nombre: 'CCS (carga rápida)', corto: 'CCS', forma: 'hexagono', sello: 'KL', unidad: 'kWh', electrico: true },
    { id: 'ev-t2', tipo: 't2', nombre: 'Tipo 2 (Mennekes)', corto: 'Tipo 2', forma: 'hexagono', sello: 'C', unidad: 'kWh', electrico: true },
    { id: 'ev-cha', tipo: 'cha', nombre: 'CHAdeMO', corto: 'CHAdeMO', forma: 'hexagono', sello: 'MN', unidad: 'kWh', electrico: true },
  ];
  const TOMAS = { ccs: 'CCS', t2: 'Tipo 2', cha: 'CHAdeMO', sch: 'Schuko', t1: 'Tipo 1', tes: 'Tesla', otro: 'Otro' };
  const OPCIONES = new Map([...CARBURANTES, ...CARGADORES].map((c) => [c.id, c]));
  const opcion = (id) => OPCIONES.get(id);

  // Limites [oeste, sur, este, norte] de las gasolineras de cada provincia.
  const PROVINCIAS = {
    '01': [-3.12, 42.49, -2.31, 43.15], '02': [-2.75, 38.15, -0.94, 39.37], '03': [-1.05, 37.86, 0.19, 38.86],
    '04': [-3.00, 36.71, -1.66, 37.86], '05': [-5.52, 40.14, -4.33, 41.13], '06': [-7.17, 38.03, -4.95, 39.36],
    '07': [1.30, 38.71, 4.27, 40.01], '08': [1.40, 41.20, 2.76, 42.25], '09': [-4.25, 41.57, -2.70, 43.17],
    '10': [-7.30, 39.13, -5.20, 40.33], '11': [-6.43, 36.02, -5.16, 36.93], '12': [-0.70, 39.74, 0.48, 40.66],
    '13': [-4.97, 38.43, -2.69, 39.46], '14': [-5.44, 37.23, -4.10, 38.57], '15': [-9.27, 42.55, -7.85, 43.73],
    '16': [-3.08, 39.33, -1.27, 40.36], '17': [1.92, 41.68, 3.28, 42.46], '18': [-4.28, 36.70, -2.33, 37.98],
    '19': [-3.45, 40.30, -1.68, 41.21], '20': [-2.54, 42.95, -1.75, 43.36], '21': [-7.41, 37.02, -6.22, 38.14],
    '22': [-0.79, 41.41, 0.56, 42.77], '23': [-4.26, 37.41, -2.56, 38.41], '24': [-6.92, 42.08, -4.98, 43.01],
    '25': [0.39, 41.37, 1.85, 42.83], '26': [-3.01, 41.98, -1.73, 42.58], '27': [-7.93, 42.47, -7.02, 43.69],
    '28': [-4.48, 40.02, -3.11, 41.13], '29': [-5.34, 36.33, -3.88, 37.27], '30': [-1.97, 37.39, -0.71, 38.62],
    '31': [-2.40, 41.93, -0.94, 43.31], '32': [-8.25, 41.83, -6.98, 42.51], '33': [-7.15, 43.04, -4.56, 43.61],
    '34': [-4.97, 41.79, -4.08, 42.89], '35': [-15.80, 27.75, -13.46, 29.15], '36': [-8.88, 41.91, -7.94, 42.79],
    '37': [-6.82, 40.34, -5.20, 41.24], '38': [-18.01, 27.71, -16.21, 28.83], '39': [-4.61, 42.81, -3.15, 43.49],
    '40': [-4.70, 40.71, -3.38, 41.44], '41': [-6.32, 36.85, -4.68, 38.09], '42': [-3.19, 41.17, -1.93, 42.03],
    '43': [0.28, 40.53, 1.62, 41.54], '44': [-1.65, 40.06, 0.21, 41.22], '45': [-5.33, 39.38, -2.99, 40.24],
    '46': [-1.44, 38.74, -0.07, 40.13], '47': [-5.33, 41.18, -4.11, 42.16], '48': [-3.36, 42.99, -2.50, 43.42],
    '49': [-6.84, 41.17, -5.30, 42.09], '50': [-2.12, 41.12, 0.33, 42.49], '51': [-5.34, 35.88, -5.30, 35.89],
    '52': [-2.95, 35.27, -2.93, 35.30],
  };

  // ---------- Fechas (siempre en hora peninsular, como publica el Ministerio) ----------

  const isoMadrid = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(d);
  function sumarDias(iso, n) {
    const d = new Date(iso + 'T12:00:00Z');
    d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
  }
  const diaSemana = (iso) => new Date(iso + 'T12:00:00Z').getUTCDay();

  // ---------- Cache local (IndexedDB; si no esta disponible, solo memoria) ----------

  const memoria = new Map();
  const abrirBD = new Promise((ok) => {
    try {
      const r = indexedDB.open('gasolineras', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('cache');
      r.onsuccess = () => ok(r.result);
      r.onerror = () => ok(null);
    } catch { ok(null); }
  });
  async function almacen(modo, accion) {
    const bd = await abrirBD;
    if (!bd) return undefined;
    return new Promise((ok) => {
      try {
        const r = accion(bd.transaction('cache', modo).objectStore('cache'));
        r.onsuccess = () => ok(r.result);
        r.onerror = () => ok(undefined);
      } catch { ok(undefined); }
    });
  }
  async function leer(clave) {
    if (memoria.has(clave)) return memoria.get(clave);
    const v = await almacen('readonly', (s) => s.get(clave));
    if (v !== undefined) memoria.set(clave, v);
    return v;
  }
  function guardar(clave, valor) {
    memoria.set(clave, valor);
    almacen('readwrite', (s) => s.put(valor, clave));
  }
  async function limpiarAntiguos() {
    const limite = sumarDias(isoMadrid(new Date()), -20);
    const claves = (await almacen('readonly', (s) => s.getAllKeys())) || [];
    for (const c of claves) {
      const fecha = /\d{4}-\d\d-\d\d$/.exec(c);
      // Los servicios guardados como "osm:" son de antes de incluir las cafeterias.
      if ((fecha && fecha[0] < limite) || c.startsWith('osm:')) almacen('readwrite', (s) => s.delete(c));
    }
  }
  limpiarAntiguos();

  // ---------- Peticiones ----------

  let activas = 0;
  const cola = [];
  async function conTurno(tarea) {
    if (activas >= 6) await new Promise((r) => cola.push(r));
    activas++;
    try { return await tarea(); } finally { activas--; const s = cola.shift(); if (s) s(); }
  }

  let base = 0;
  // Devuelve null cuando el Ministerio no tiene datos para esa consulta.
  async function pedir(ruta) {
    let error;
    for (let i = 0; i < BASES.length; i++) {
      const b = (base + i) % BASES.length;
      try {
        const r = await fetch(BASES[b] + ruta, {
          headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(30000),
        });
        if (r.status === 400 || r.status === 404) return null;
        if (!r.ok) throw new Error('HTTP ' + r.status);
        const j = await r.json();
        base = b;
        return j.ListaEESSPrecio && j.ListaEESSPrecio.length ? j : null;
      } catch (e) { error = e; }
    }
    throw error;
  }

  const numero = (t) => parseFloat(String(t || '').replace(',', '.'));

  // Precios en milesimas de euro, solo de los productos que vende.
  function precios(e) {
    const p = {};
    for (const c of CARBURANTES) {
      const v = Math.round(numero(e[c.campo]) * 1000);
      if (v > 0) p[c.id] = v;
    }
    return p;
  }

  const MENORES = new Set(['de', 'del', 'la', 'las', 'el', 'los', 'y', 'e', 'en', 'a', 'con']);
  const SIGLAS = new Set(['bp', 'es', 'sl', 'sa', 'sn', 'km', 'pk', 'cc', 'ii', 'iii', 'iv', 'vi']);
  function legible(texto) {
    return String(texto || '').trim().replace(/\s+/g, ' ').toLowerCase().split(' ').map((w, i) => {
      if (/\d/.test(w) || SIGLAS.has(w.replace(/[^a-zñ]/g, '')) || !/[aeiouyáéíóúü]/.test(w)) return w.toUpperCase();
      if (i && MENORES.has(w)) return w;
      return w.replace(/(^|[-(/."'])([a-zñáéíóúü])/g, (m, s, l) => s + l.toUpperCase());
    }).join(' ');
  }

  // Los topónimos llegan con el artículo detrás: "GUADALPERALES (LOS)".
  const toponimo = (t) => legible(String(t || '').trim().replace(/^(.*?)\s*\((.+)\)$/, '$2 $1'));

  function leerEstacion(e) {
    const lat = numero(e.Latitud), lon = numero(e['Longitud (WGS84)']);
    // Hay fichas sin coordenadas o en (0, 0): no se pueden situar en el mapa.
    if (!(lat > 27 && lat < 44.5) || !(lon > -19 && lon < 5)) return null;
    const p = precios(e);
    if (!Object.keys(p).length) return null;
    return {
      id: e.IDEESS, lat, lon, p,
      marca: legible(e['Rótulo']) || 'Gasolinera',
      direccion: legible(e['Dirección']),
      localidad: toponimo(e.Localidad), municipio: toponimo(e.Municipio),
      cp: e['C.P.'], horario: (e.Horario || '').trim(),
      idMun: e.IDMunicipio, prov: e.IDProvincia,
      aire: null, aseos: null, descanso: null, parada: null,
    };
  }

  // ---------- Precios actuales ----------

  const provincias = new Map(); // id -> { estaciones, fecha, hora, cargada }

  async function cargarProvincia(id) {
    const j = await conTurno(() => pedir('/EstacionesTerrestres/FiltroProvincia/' + id));
    if (!j) throw new Error('El Ministerio no ha devuelto gasolineras');
    const m = /^(\d\d)\/(\d\d)\/(\d{4}) (\d{1,2}:\d\d)/.exec(j.Fecha || '');
    const datos = {
      estaciones: j.ListaEESSPrecio.map(leerEstacion).filter(Boolean),
      fecha: m ? `${m[3]}-${m[2]}-${m[1]}` : isoMadrid(new Date()),
      hora: m ? m[4] : '',
      cargada: Date.now(),
    };
    // Al renovar los precios se conservan los servicios ya conocidos.
    const antes = new Map(((provincias.get(id) || {}).estaciones || []).map((e) => [e.id, e]));
    for (const e of datos.estaciones) {
      const a = antes.get(e.id);
      if (a) for (const k of ['aire', 'aseos', 'descanso', 'parada']) e[k] = a[k];
    }
    provincias.set(id, datos);
    return datos;
  }

  function provinciasEn(o, s, e, n) {
    const m = 0.03;
    return Object.keys(PROVINCIAS).filter((id) => {
      const b = PROVINCIAS[id];
      return b[0] - m <= e && b[2] + m >= o && b[1] - m <= n && b[3] + m >= s;
    });
  }

  // ---------- Electrolineras (REVE, Red Electrica) ----------

  // actualizar-electrolineras.ps1 descarga los datos una vez al dia y los deja en
  // este archivo. Cada conector es [tipo, continua, kW, cuantos, 0, tarifa] y cada
  // tarifa [franjas, inicio, tiempo, aparcar, lleno, sinIva], en milesimas de euro
  // con IVA. Una franja es [dias (bit 0 = lunes), desde, hasta, precio por kWh].
  const electrolineras = { estaciones: [], fecha: null, consultada: 0 };

  const enFranja = ([dias, a, b], dia, min) => Boolean((dias >> dia) & 1) && min >= a && min < b;

  // Muchos cobran distinto segun la hora: se usa el precio de este momento y se
  // recalcula cuando cambia el minuto. Las tarifas a 0 no compiten por el puesto
  // de mas barata: unas son gratis de verdad y otras estan sin rellenar.
  let minutoPuesto = '';
  function ponerPrecios() {
    const f = new Date(), dia = (f.getDay() + 6) % 7, min = f.getHours() * 60 + f.getMinutes();
    if (minutoPuesto === dia + ':' + min) return;
    minutoPuesto = dia + ':' + min;
    for (const e of electrolineras.estaciones) {
      e.p = {};
      for (const c of e.conectores) {
        const franja = c.tarifa && c.tarifa[0].find((x) => enFranja(x, dia, min));
        c.pr = franja ? franja[3] : 0;
        if (!c.pr) continue;
        for (const id of ['ev', 'ev-' + c.tipo]) e.p[id] = Math.min(e.p[id] || Infinity, c.pr);
      }
    }
  }

  const EMPRESA = /[\s,]+(s\.?\s?l\.?\s?u?\.?|s\.?\s?a\.?\s?u?\.?|s\.?\s?l\.?\s?n\.?\s?e\.?|s\.?\s?coop\.?.*|sociedad (limitada|an[oó]nima).*|gmbh.*|sucursal en espa[ñn]a.*|unipersonal)$/i;
  // Marca que se ve en el cargador cuando la razon social la contiene o es otra.
  const MARCAS = ['Iberdrola', 'Endesa X', 'Repsol', 'Wenea', 'TotalEnergies', 'Zunder', 'EDP', 'Galp', 'Carrefour', 'Tesla', 'Ionity',
    'Allego', 'Acciona', 'Moeve', 'Cepsa', 'Atlante', 'Eranovum', 'Plenoil', 'Bonpreu', 'Etecnic', 'Qwello', 'El Corte Inglés'];
  const OTRAS = [[/^punto recargas/i, 'Powerdot'], [/^fenie energ/i, 'Feníe Energía']];
  function empresa(nombre) {
    let t = String(nombre || '').trim(), previo;
    const otra = OTRAS.find(([r]) => r.test(t));
    if (otra) return otra[1];
    const marca = MARCAS.find((m) => new RegExp('(^|\\W)' + m + '(\\W|$)', 'i').test(t));
    if (marca) return marca;
    do { previo = t; t = t.replace(EMPRESA, '').replace(/[\s,.]+$/, ''); } while (t !== previo);
    return legible(t) || 'Electrolinera';
  }

  async function cargarElectrolineras() {
    const r = await fetch('datos/electrolineras.json', { cache: 'no-cache', signal: AbortSignal.timeout(60000) });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const j = await r.json();
    electrolineras.consultada = Date.now();
    if (j.fecha === electrolineras.fecha) return false;
    const operadores = j.operadores.map(empresa);
    const tarifas = j.tarifas || [];   // el movil puede tener guardado un archivo de antes de haber precios
    // Un mismo aparcamiento puede tener varias altas del mismo operador en el
    // mismo punto: se juntan para no apilar marcadores.
    const sitios = new Map();
    for (const x of j.puntos) {
      const clave = [x[1].toFixed(4), x[2].toFixed(4), operadores[x[4]], x[8]].join('|'), s = sitios.get(clave);
      if (!s) { sitios.set(clave, x.slice()); continue; }
      s[9] += x[9];
      s[10] = s[10].concat(x[10]);
      s[11] = [...new Set((s[11] + ',' + x[11]).split(',').filter(Boolean))].join(',');
      if (x[14] > s[14]) s[14] = x[14];
    }
    electrolineras.estaciones = [...sitios.values()].map((x) => {
      const juntos = new Map();
      for (const [tipo, dc, kw, n, , t] of x[10]) {
        const k = [tipo, dc, kw, t].join('|'), c = juntos.get(k);
        if (c) c.n += n; else juntos.set(k, { tipo, dc: Boolean(dc), kw, n, pr: 0, tarifa: tarifas[t] || null });
      }
      return {
        id: 'ev:' + x[0], ev: true, lat: x[1], lon: x[2], p: {},
        conectores: [...juntos.values()].sort((a, b) => b.kw - a.kw),
        nombre: x[3], marca: operadores[x[4]], direccion: legible(x[5]).replace(/\s+,/g, ',').replace(/[\s,]+$/, ''),
        localidad: legible(x[6].split('/')[0]).replace(/^(.*), (.+)$/, '$2 $1'), cp: x[7],
        horario: x[8], tomas: x[9], pagos: x[11] ? x[11].split(',') : [], entorno: x[12] ? x[12].split(',') : [],
        lugar: x[13], registro: x[14],
      };
    });
    minutoPuesto = '';
    ponerPrecios();
    electrolineras.fecha = j.fecha;
    return true;
  }
  const esDeHoy = () => Boolean(electrolineras.fecha) && isoMadrid(new Date(electrolineras.fecha)) === isoMadrid(new Date());

  // Conectores que interesan segun lo que se busca, y si la estacion lo ofrece.
  const tomasDe = (e, id) => { const t = opcion(id).tipo; return t ? e.conectores.filter((c) => c.tipo === t) : e.conectores; };
  const potencia = (e, id) => tomasDe(e, id).reduce((m, c) => Math.max(m, c.kw), 0);
  const ofrece = (e, id) => (e.ev ? tomasDe(e, id).length > 0 : Boolean(e.p[id]));

  // Todas las estaciones cargadas del tipo que se busca.
  function* estaciones(id) {
    if (opcion(id).electrico) yield* electrolineras.estaciones;
    else for (const p of provincias.values()) yield* p.estaciones;
  }

  // ---------- Historico ----------

  // Los dias pasados no cambian, asi que solo se descargan una vez.
  async function historico(filtro, id, iso) {
    const clave = `${filtro}:${id}:${iso}`;
    const guardado = await leer(clave);
    if (guardado) return guardado;
    const [a, m, d] = iso.split('-');
    const j = await conTurno(() => pedir(`/EstacionesTerrestresHist/${filtro}/${d}-${m}-${a}/${id}`));
    if (!j) return null;
    const v = {};
    for (const e of j.ListaEESSPrecio) v[e.IDEESS] = precios(e);
    guardar(clave, v);
    return v;
  }

  // Movimiento de la provincia en el ultimo dia y en la ultima semana.
  function movimiento(actuales, ayer, semana, comb) {
    let n = 0, sube = 0, baja = 0, s1 = 0, n7 = 0, s7 = 0;
    for (const e of actuales) {
      const v = e.p[comb];
      if (!v) continue;
      const a = ayer[e.id] && ayer[e.id][comb], w = semana[e.id] && semana[e.id][comb];
      if (a) { n++; s1 += v - a; if (v > a) sube++; else if (v < a) baja++; }
      if (w) { n7++; s7 += v - w; }
    }
    if (!n || !n7) return null;
    return { sube: sube / n, baja: baja / n, m1: s1 / n, m7: s7 / n7 };
  }

  // Reune la serie de 15 dias de una gasolinera, la media de su municipio y la
  // prevision para mañana de cada carburante que vende.
  async function analizar(est) {
    const prov = provincias.get(est.prov);
    const hoy = prov.fecha;
    const dias = [];
    for (let i = Modelo.DIAS - 1; i >= 0; i--) dias.push(sumarDias(hoy, -i));
    const suave = (p) => p.catch(() => null);
    const [ayer, semana, ...mun] = await Promise.all([
      suave(historico('FiltroProvincia', est.prov, sumarDias(hoy, -1))),
      suave(historico('FiltroProvincia', est.prov, sumarDias(hoy, -7))),
      ...dias.slice(0, -1).map((d) => suave(historico('FiltroMunicipio', est.idMun, d))),
    ]);
    if (mun.every((d) => !d)) throw new Error('Sin histórico');

    const vecinas = prov.estaciones.filter((e) => e.idMun === est.idMun);
    const actual = {};
    for (const e of vecinas) actual[e.id] = e.p;
    const porDia = [...mun, actual];

    const res = {};
    for (const comb of Object.keys(est.p)) {
      const serie = porDia.map((d) => (d && d[est.id] && d[est.id][comb]) || 0);
      const media = porDia.map((d) => {
        const v = d ? Object.values(d).map((p) => p[comb]).filter(Boolean) : [];
        return v.length >= 3 ? v.reduce((a, b) => a + b, 0) / v.length : 0;
      });
      const zona = ayer && semana ? movimiento(prov.estaciones, ayer, semana, comb) : null;
      res[comb] = {
        serie, media,
        ayer: serie[serie.length - 2] || null,
        semana: serie[serie.length - 8] || null,
        prevision: zona ? Modelo.prever(serie, zona, diaSemana(sumarDias(hoy, 1))) : null,
      };
    }
    return { dias, combustibles: res };
  }

  // ---------- Aire, aseos y sitios para parar (OpenStreetMap) ----------

  function metros(a, b) {
    const r = Math.PI / 180, f = Math.cos(((a.lat + b.lat) / 2) * r);
    return 111320 * Math.hypot(a.lat - b.lat, (a.lon - b.lon) * f);
  }

  const estadoPago = (fee) => (fee === 'no' ? 'gratis' : fee && fee !== 'unknown' ? 'pago' : 'si');
  const PESO = { gratis: 3, pago: 3, si: 2, no: 1 };
  const mejor = (a, b) => ((PESO[b] || 0) > (PESO[a] || 0) ? b : a);

  function servicioDeEtiquetas(t, clave) {
    const v = t[clave];
    if (!v || v === 'unknown') return null;
    if (v === 'no') return 'no';
    return estadoPago(t[clave + ':fee'] || t['fee:' + clave]);
  }

  // Donde tomar algo. Se buscan junto a la gasolinera o dentro de su area de
  // servicio; las tiendas, solo pegadas a ella.
  const COMER = { cafe: 'Cafetería', restaurant: 'Restaurante', fast_food: 'Comida rápida', bar: 'Bar', pub: 'Bar' };
  const TIENDAS = ['convenience', 'kiosk', 'bakery'];
  const CERCA_COMER = 100, CERCA_TIENDA = 40;

  // Contorno del area con un margen. Si solo consta como un punto, mas amplio.
  function cajaDeArea(x) {
    const b = x.bounds || { minlat: x.lat, maxlat: x.lat, minlon: x.lon, maxlon: x.lon };
    const m = (x.bounds ? 30 : 150) / 111320, f = Math.cos(b.minlat * Math.PI / 180);
    return [b.minlon - m / f, b.minlat - m, b.maxlon + m / f, b.maxlat + m];
  }
  function nombreArea(t) {
    const clase = t.highway === 'rest_area' ? 'Área de descanso' : 'Área de servicio', n = (t.name || '').trim();
    return !n ? clase : /^[aá]rea/i.test(n) ? n : clase + ' ' + n;
  }
  const dentro = (c, p) => p.lon >= c[0] && p.lon <= c[2] && p.lat >= c[1] && p.lat <= c[3];

  async function cargarServicios(idProv) {
    const clave = 'osm2:' + idProv;
    let osm = await leer(clave);
    if (!osm || Date.now() - osm.t > 864e5) {
      try { osm = await pedirServicios(idProv); guardar(clave, osm); } catch (e) { if (!osm) throw e; }
    }
    cruzarServicios(provincias.get(idProv).estaciones, osm.puntos);
  }

  async function pedirServicios(idProv) {
    const [o, s, e, n] = PROVINCIAS[idProv];
    const caja = [s - 0.01, o - 0.01, n + 0.01, e + 0.01].map((x) => x.toFixed(3)).join(',');
    const comer = `nwr[amenity~"^(${Object.keys(COMER).join('|')})$"]`;
    const q = `[out:json][timeout:60];nwr[amenity=fuel](${caja})->.f;nwr[highway~"^(services|rest_area)$"](around.f:300)->.a;`
      + `(.f;nwr[amenity~"^(compressed_air|toilets)$"](around.f:80);${comer}(around.f:120);${comer}(around.a:60);`
      + `nwr[shop~"^(${TIENDAS.join('|')})$"](around.f:50););out center tags;.a out tags bb;`;
    const r = await fetch(OVERPASS, {
      method: 'POST', body: new URLSearchParams({ data: q }), signal: AbortSignal.timeout(65000),
    });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const j = await r.json();
    return {
      t: Date.now(),
      puntos: j.elements.map((x) => {
        const t = x.tags || {}, c = x.center || x;
        if (t.highway && t.amenity !== 'fuel') return { tipo: 'area', nombre: nombreArea(t), caja: cajaDeArea(x) };
        const base = { tipo: t.amenity, lat: c.lat, lon: c.lon };
        if (t.amenity === 'fuel') {
          base.marca = (t.brand || t.name || '').toLowerCase();
          base.aire = servicioDeEtiquetas(t, 'compressed_air');
          base.aseos = servicioDeEtiquetas(t, 'toilets');
          base.comer = Object.keys(COMER).find((k) => t[k] && t[k] !== 'no') || '';
          base.tienda = Boolean(t.shop) && !['no', 'gas'].includes(t.shop);
        } else if (COMER[t.amenity]) Object.assign(base, { tipo: 'comer', clase: COMER[t.amenity], nombre: t.name || '' });
        else if (t.amenity) base.estado = estadoPago(t.fee);
        else Object.assign(base, { tipo: 'tienda', nombre: t.name || '' });
        return base;
      }),
    };
  }

  // OpenStreetMap no guarda el codigo del Ministerio: se cruzan por cercania,
  // dando ventaja a la misma marca y sin usar dos veces el mismo punto.
  function cruzarServicios(estaciones, puntos) {
    for (const e of estaciones) { e.aire = null; e.aseos = null; }
    const surtidores = puntos.filter((p) => p.tipo === 'fuel');
    const pares = [];
    for (const e of estaciones) {
      const marca = e.marca.toLowerCase().split(' ')[0];
      for (const p of surtidores) {
        if (Math.abs(p.lat - e.lat) > 0.002 || Math.abs(p.lon - e.lon) > 0.003) continue;
        const d = metros(e, p), misma = marca.length > 1 && p.marca.includes(marca);
        if (d < (misma ? 180 : 90)) pares.push([d - (misma ? 80 : 0), e, p]);
      }
    }
    pares.sort((a, b) => a[0] - b[0]);
    const usadasE = new Map(), usadosP = new Set();
    for (const [, e, p] of pares) {
      if (usadasE.has(e) || usadosP.has(p)) continue;
      usadasE.set(e, p); usadosP.add(p);
      e.aire = mejor(e.aire, p.aire);
      e.aseos = mejor(e.aseos, p.aseos);
    }
    buscarParadas(estaciones, puntos, usadasE);
    for (const p of puntos) {
      if (p.tipo !== 'toilets' && p.tipo !== 'compressed_air') continue;
      let cerca = null, dmin = 70;
      for (const e of estaciones) {
        if (Math.abs(p.lat - e.lat) > 0.002) continue;
        const d = Math.min(metros(e, p), usadasE.has(e) ? metros(usadasE.get(e), p) : Infinity);
        if (d < dmin) { dmin = d; cerca = e; }
      }
      if (!cerca) continue;
      const campo = p.tipo === 'toilets' ? 'aseos' : 'aire';
      cerca[campo] = mejor(cerca[campo], p.estado);
    }
  }

  // Donde se puede parar en cada gasolinera: "cafe" si hay donde tomar algo,
  // "area" si solo consta el area de servicio y "tienda" si no hay mas que una
  // tienda. Un mismo bar puede servir a varias. Que no conste nada no quiere
  // decir que no lo haya: se queda sin datos.
  function buscarParadas(estaciones, puntos, parejas) {
    const de = (tipo) => puntos.filter((p) => p.tipo === tipo);
    const areas = de('area'), comer = de('comer'), tiendas = de('tienda');
    for (const e of estaciones) {
      const osm = parejas.get(e), aqui = osm ? [e, osm] : [e];
      const area = areas.find((a) => aqui.some((p) => dentro(a.caja, p)));
      const masCercano = (lista, limite) => {
        let mejorD = Infinity, r = null;
        for (const s of lista) {
          if (Math.abs(s.lat - e.lat) > 0.008) continue;
          const d = Math.min(...aqui.map((p) => metros(p, s)));
          if (d < mejorD && (d <= limite || (area && dentro(area.caja, s)))) { mejorD = d; r = { nombre: s.nombre, clase: s.clase, d }; }
        }
        return r;
      };
      const sitio = masCercano(comer, CERCA_COMER) || (osm && osm.comer ? { nombre: '', clase: COMER[osm.comer], d: 0 } : null);
      const tienda = !sitio && !area && ((osm && osm.tienda) || masCercano(tiendas, CERCA_TIENDA));
      e.descanso = sitio ? 'cafe' : area ? 'area' : tienda ? 'tienda' : null;
      e.parada = sitio || area ? { sitio, area: area ? area.nombre : null } : null;
    }
  }

  root.Datos = {
    CARBURANTES, CARGADORES, TOMAS, opcion, PROVINCIAS, provincias, provinciasEn, cargarProvincia, cargarServicios,
    electrolineras, cargarElectrolineras, ponerPrecios, enFranja, esDeHoy, estaciones, ofrece, tomasDe, potencia,
    analizar, historico, metros, sumarDias, diaSemana, isoMadrid,
  };
})(window);
