// Contenido propio de la ficha de una electrolinera. El panel lo gestiona ficha.js.
(function (root) {
  'use strict';
  const { el, precio, centimos, importe, kw, fechaCorta, sello } = Util;

  const KWH = 40;            // carga de ejemplo para traducir el precio a euros
  const ZONA = 25000;        // metros a la redonda para comparar
  const PAGOS = { app: 'app del operador', rfid: 'tarjeta de recarga (RFID)', tarjeta: 'tarjeta bancaria' };
  // Codigos con los que REVE describe el sitio y lo que hay alrededor.
  const LUGAR = {
    PARKING_LOT: 'en un aparcamiento en superficie', ON_STREET: 'en la calle', PARKING_GARAGE: 'en un aparcamiento en altura',
    UNDERGROUND_GARAGE: 'en un aparcamiento subterráneo', ALONG_MOTORWAY: 'junto a la autopista', ON_DRIVEWAY: 'en la entrada de un edificio',
  };
  const ENTORNO = {
    CAFE: 'cafetería', RESTAURANT: 'restaurante', HOTEL: 'hotel', MALL: 'centro comercial', SUPERMARKET: 'supermercado',
    FUEL_STATION: 'gasolinera', SPORT: 'instalaciones deportivas', RECREATION_AREA: 'zona recreativa', NATURE: 'zona natural', MUSEUM: 'museo',
    TRAIN_STATION: 'estación de tren', METRO_STATION: 'metro', TRAM_STOP: 'tranvía', BUS_STOP: 'parada de autobús', TAXI_STAND: 'parada de taxis',
    AIRPORT: 'aeropuerto', BIKE_SHARING: 'bicicletas de alquiler', WIFI: 'wifi',
  };
  const lista = (v) => (v.length < 2 ? v.join('') : v.slice(0, -1).join(', ') + ' y ' + v[v.length - 1]);
  const fechaLarga = (iso) => (/^\d{4}-/.test(iso) ? fechaCorta(iso) + '/' + iso.slice(0, 4) : '');
  const reloj = (m) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  const nd = () => el('span', { class: 'nd' }, '–');

  const valores = (c) => (c.tarifa ? c.tarifa[0].map((f) => f[3]).filter(Boolean) : []);
  const varia = (c) => new Set(valores(c)).size > 1;

  // Lo que se paga ademas de la energia.
  function cargos(t) {
    if (!t) return [];
    const [, inicio, [hora, desdeH], [parado, desdeP], lleno] = t;
    const tras = (m) => (m > 1 ? ` a partir de ${m} minutos` : '');
    return [
      inicio && `${importe(inicio / 1000)} por iniciar la carga`,
      hora && `${importe(hora / 1000)} por hora de carga${tras(desdeH)}`,
      parado && `${importe(parado / 1000)} por hora si el coche sigue enchufado sin cargar${tras(desdeP)}`,
      lleno && 'un recargo si el sitio está lleno',
    ].filter(Boolean);
  }

  // Los conectores que se ven igual (mismo tipo, potencia y precio) van en una fila.
  function filas(est) {
    const r = new Map();
    for (const c of est.conectores) {
      const v = valores(c), k = [c.tipo, c.dc, c.kw, c.pr, Math.min(...v), Math.max(...v)].join('|');
      if (r.has(k)) r.get(k).n += c.n; else r.set(k, { ...c });
    }
    return [...r.values()];
  }

  function tabla(est, comb) {
    const tipo = Datos.opcion(comb).tipo, hayPrecio = est.conectores.some((c) => c.pr);
    return el('table', {},
      el('thead', {}, el('tr', {}, ['Conector', 'Potencia', 'Tomas'].concat(hayPrecio ? '€/kWh' : []).map((t) => el('th', { scope: 'col' }, t)))),
      el('tbody', {}, filas(est).map((c) => el('tr', { class: tipo && c.tipo === tipo ? 'activa' : '' },
        el('th', { scope: 'row' }, el('span', { class: 'conector' },
          sello(Datos.CARGADORES.find((k) => k.tipo === c.tipo) || { forma: 'hexagono', sello: '·' }),
          el('span', {}, Datos.TOMAS[c.tipo], el('small', {}, c.dc ? 'Corriente continua' : 'Corriente alterna')))),
        el('td', { class: 'hoy' }, c.kw ? kw(c.kw) : nd()),
        el('td', {}, c.n),
        hayPrecio ? el('td', { class: 'hoy' }, c.pr ? precio(c.pr) : nd(), varia(c) ? el('small', {}, 'ahora mismo') : null) : null))));
  }

  // El conector con el que se compara: el mas barato ahora de los que se buscan.
  const elegido = (est, comb) => Datos.tomasDe(est, comb).filter((c) => c.pr).sort((a, b) => a.pr - b.pr)[0]
    || est.conectores.filter((c) => c.pr).sort((a, b) => a.pr - b.pr)[0];

  function comparacion(est, c) {
    const v = [];
    for (const e of Datos.electrolineras.estaciones) {
      if (Math.abs(e.lat - est.lat) > 0.23 || !e.p['ev-' + c.tipo]) continue;
      // Solo tiene sentido comparar con cargadores de velocidad parecida.
      const p = e.conectores.filter((k) => k.pr && k.tipo === c.tipo && k.dc === c.dc && (k.kw >= 100) === (c.kw >= 100)).map((k) => k.pr);
      if (p.length && Datos.metros(e, est) < ZONA) v.push(Math.min(...p));
    }
    if (v.length < 3) return null;
    const media = v.reduce((a, b) => a + b, 0) / v.length;
    return { media, dif: c.pr - media, n: v.length, baratas: v.filter((x) => x < c.pr).length };
  }

  function franjasDeHoy(c) {
    const f = new Date(), dia = (f.getDay() + 6) % 7, min = f.getHours() * 60 + f.getMinutes();
    const hoy = c.tarifa[0].filter(([d]) => (d >> dia) & 1).sort((a, b) => a[1] - b[1]);
    return el('ul', { class: 'franjas' }, hoy.map((x) => el('li', { class: Datos.enFranja(x, dia, min) ? 'ahora' : '' },
      el('span', {}, `${reloj(x[1])} a ${x[2] === 1440 ? '24:00' : reloj(x[2])}`), el('b', {}, x[3] ? precio(x[3]) + ' €' : '0 €'))));
  }

  function analisis(est, comb) {
    const c = elegido(est, comb);
    if (!c) return sinPrecio(est);
    const cmp = comparacion(est, c), nombre = Datos.TOMAS[c.tipo] + (c.kw ? ' de ' + kw(c.kw) : ''), frases = [], extra = cargos(c.tarifa);
    frases.push([el('b', {}, `Cargar ${KWH} kWh. `), `Cuesta ${importe(c.pr * KWH / 1000)}${extra.length ? ', más los cargos de abajo' : ''}.`]);
    if (cmp) {
      frases.push([el('b', {}, 'Frente a la zona. '), Math.abs(cmp.dif) < 5 ? `Está en la media de los ${cmp.n} sitios parecidos a 25 km (${precio(cmp.media)} €/kWh).`
        : `Está ${centimos(cmp.dif)} por ${cmp.dif < 0 ? 'debajo' : 'encima'} de la media de los ${cmp.n} sitios parecidos a 25 km. `
          + (cmp.baratas ? `Hay ${cmp.baratas} más ${cmp.baratas === 1 ? 'barato' : 'baratos'}.` : 'Es el más barato.')]);
    }
    if (extra.length) frases.push([el('b', {}, 'Además cobra '), lista(extra) + '.']);
    if (c.tarifa[5]) frases.push([el('b', {}, 'IVA. '), 'El operador no lo indica; se ha sumado el 21 %, como en el mapa oficial.']);
    if (c.pr < 150) frases.push([el('b', {}, 'Ojo. '), 'Es un precio más bajo de lo normal. Confírmalo antes de ir.']);
    return el('section', { class: 'analisis' },
      el('h3', {}, `${precio(c.pr)} € por kWh ${varia(c) ? 'ahora mismo' : ''}`.trim()),
      el('p', { class: 'sub' }, nombre),
      varia(c) ? [el('p', { class: 'sub' }, 'El precio cambia con la hora. Hoy:'), franjasDeHoy(c)] : null,
      el('ul', {}, frases.map((f) => el('li', {}, ...f))),
      el('p', { class: 'nota' }, 'Precio con IVA que el operador comunica a REVE. Con su app o su tarjeta de socio puede ser otro. No se publica el histórico, así que no hay tendencia.'));
  }

  function sinPrecio(est) {
    const cero = est.conectores.some((c) => c.tarifa && c.tarifa[0].length && !valores(c).length);
    const extra = [...new Set(est.conectores.flatMap((c) => cargos(c.tarifa)))];
    return el('section', { class: 'sinprecio' },
      el('h3', {}, cero ? 'El operador declara 0 € por kWh' : 'Sin precio por kWh'),
      el('p', {}, extra.length ? `Cobra ${lista(extra)}. ` : cero ? 'Puede ser gratuito o que no haya puesto el precio, por eso no entra en el ranking. ' : 'El operador no ha comunicado su precio. ',
        'Compruébalo antes de ir en su app o en el ',
        el('a', { href: 'https://www.mapareve.es/mapa-puntos-recarga', target: '_blank', rel: 'noopener noreferrer' }, 'mapa REVE de Red Eléctrica'), '.'));
  }

  function detalles(est) {
    const lineas = [
      ['Nombre', est.nombre],
      ['Se activa con', lista(est.pagos.map((x) => PAGOS[x]).filter(Boolean))],
      ['Dónde está', LUGAR[est.lugar]],
      ['Alrededor hay', lista(est.entorno.map((x) => ENTORNO[x]).filter(Boolean))],
    ].filter((f) => f[1]);
    return lineas.length ? el('section', { class: 'detalles' }, el('h3', {}, 'Detalles'),
      el('dl', {}, lineas.map(([t, v]) => [el('dt', {}, t), el('dd', {}, v)]).flat())) : null;
  }

  function nota(est) {
    const dia = Datos.isoMadrid(new Date(Datos.electrolineras.fecha));
    return el('p', { class: 'nota' }, `Fuente: REVE, de Red Eléctrica. Datos descargados el ${fechaLarga(dia)}`
      + (est.registro ? `; el operador cambió los de este sitio por última vez el ${fechaLarga(est.registro)}. ` : '. ')
      + 'No indica si ahora mismo el cargador está libre, ocupado o averiado.');
  }

  root.FichaEV = {
    contenido: (est, comb) => [
      el('section', { class: 'precios cargador' }, tabla(est, comb)), analisis(est, comb), detalles(est), nota(est),
    ].filter(Boolean),
  };
})(window);
