// Contenido propio de la ficha de una electrolinera. El panel lo gestiona ficha.js.
(function (root) {
  'use strict';
  const { el, precio, kw, fechaCorta, sello } = Util;

  const PAGOS = { app: 'app del operador', rfid: 'tarjeta de recarga (RFID)', tarjeta: 'tarjeta bancaria' };
  // Textos tal como los publica el registro.
  const LUGAR = {
    'APARCAMIENTO EN SUPERFICIE': 'en un aparcamiento en superficie', 'EN LA CALLE': 'en la calle',
    'APARCAMIENTO ÁEREO': 'en un aparcamiento en altura', 'GARAJE SUBTERRÁNEO': 'en un aparcamiento subterráneo',
    'A LO LARGO DE LA AUTOPISTA': 'junto a la autopista', 'ENTRADA DE EDIFICIO': 'en la entrada de un edificio',
  };
  const lista = (v) => (v.length < 2 ? v.join('') : v.slice(0, -1).join(', ') + ' y ' + v[v.length - 1]);
  const fechaLarga = (iso) => (/^\d{4}-/.test(iso) ? fechaCorta(iso) + '/' + iso.slice(0, 4) : '');

  function tabla(est, comb) {
    const tipo = Datos.opcion(comb).tipo, hayPrecio = Object.keys(est.p).length > 0;
    return el('table', {},
      el('thead', {}, el('tr', {}, ['Conector', 'Potencia', 'Tomas'].concat(hayPrecio ? '€/kWh' : []).map((t) => el('th', { scope: 'col' }, t)))),
      el('tbody', {}, est.conectores.map((c) => el('tr', { class: tipo && c.tipo === tipo ? 'activa' : '' },
        el('th', { scope: 'row' }, el('span', { class: 'conector' },
          sello(Datos.CARGADORES.find((k) => k.tipo === c.tipo) || { forma: 'hexagono', sello: '·' }),
          el('span', {}, Datos.TOMAS[c.tipo], el('small', {}, c.dc ? 'Corriente continua' : 'Corriente alterna')))),
        el('td', { class: 'hoy' }, c.kw ? kw(c.kw) : el('span', { class: 'nd' }, '–')),
        el('td', {}, c.n),
        hayPrecio ? el('td', { class: 'hoy' }, c.pr ? precio(c.pr) : el('span', { class: 'nd' }, '–')) : null))));
  }

  function precios(est) {
    if (Object.keys(est.p).length) return null;
    return el('section', { class: 'sinprecio' },
      el('h3', {}, 'Sin precio publicado'),
      el('p', {}, 'El registro oficial de electrolineras no incluye lo que cuesta recargar, así que aquí no se puede comparar ni calcular la tendencia. Consúltalo antes de ir en la app del operador o en el ',
        el('a', { href: 'https://www.mapareve.es/mapa-puntos-recarga', target: '_blank', rel: 'noopener noreferrer' }, 'mapa REVE de Red Eléctrica'), '.'));
  }

  function detalles(est) {
    const entorno = est.entorno.filter((x) => x !== 'aparcamiento');
    const filas = [
      ['Nombre', est.nombre],
      ['Se activa con', lista(est.pagos.map((x) => PAGOS[x]).filter(Boolean))],
      ['Dónde está', LUGAR[est.lugar]],
      ['Alrededor hay', lista(entorno)],
    ].filter((f) => f[1]);
    return filas.length ? el('section', { class: 'detalles' }, el('h3', {}, 'Detalles'),
      el('dl', {}, filas.map(([t, v]) => [el('dt', {}, t), el('dd', {}, v)]).flat())) : null;
  }

  function nota() {
    const f = new Date(Datos.electrolineras.fecha), dia = Datos.isoMadrid(f);
    return el('p', { class: 'nota' }, `Registro oficial de puntos de recarga del Ministerio (RIPREE), descargado el ${fechaLarga(dia)}. `
      + 'No indica si ahora mismo el cargador está libre, ocupado o averiado.');
  }

  root.FichaEV = {
    contenido: (est, comb) => [
      el('section', { class: 'precios cargador' }, tabla(est, comb)), precios(est), detalles(est),
      est.registro ? el('p', { class: 'nota' }, `El operador actualizó estos datos por última vez el ${fechaLarga(est.registro)}.`) : null, nota(),
    ].filter(Boolean),
  };
})(window);
