// Panel de la ficha y contenido de las gasolineras: precios, analisis, grafico y servicios.
(function (root) {
  'use strict';
  const { el, svg, precio, centimos, signo, importe, distancia, porciento, fechaCorta, nombreDia, sello, taza, abierta, ajustes, servicio } = Util;
  const panel = document.getElementById('ficha');
  const LITROS = 50;

  let est = null, ctx = null, comb = null, datos = null, turno = 0;
  let zPuesto, zParada, zTabla, zAnalisis, zGrafico, zServicios, zPie, zCargador;
  const info = (id) => Datos.CARBURANTES.find((c) => c.id === id);
  const poner = (zona, ...hijos) => zona.replaceChildren(...hijos.filter(Boolean));

  // Traduce las probabilidades del modelo a una lectura prudente.
  function lectura(p) {
    if (!p) return null;
    if (p.sube >= 0.5) return { sentido: 'sube', icono: '▲', prob: p.sube, titular: 'Mañana es probable que suba' };
    if (p.baja >= 0.5) return { sentido: 'baja', icono: '▼', prob: p.baja, titular: 'Mañana es probable que baje' };
    if (p.sube >= 0.28 && p.sube > p.baja * 1.5) return { sentido: 'sube', icono: '▲', prob: p.sube, titular: 'Mañana podría subir' };
    if (p.baja >= 0.28 && p.baja > p.sube * 1.5) return { sentido: 'baja', icono: '▼', prob: p.baja, titular: 'Mañana podría bajar' };
    if (p.igual < 0.55) return { sentido: 'cambia', icono: '◆', prob: 1 - p.igual, titular: 'Mañana puede cambiar, sin un sentido claro' };
    return { sentido: 'igual', icono: '=', prob: p.igual, titular: 'Lo más probable es que mañana siga igual' };
  }
  const VERBO = { sube: 'sube', baja: 'baja', cambia: 'cambia', igual: 'igual' };

  function diferencia(antes, ahora) {
    if (!antes) return el('span', { class: 'nd' }, '–');
    const d = ahora - antes;
    if (!d) return el('span', { class: 'dif' }, 'igual');
    return el('span', { class: 'dif ' + (d > 0 ? 'sube' : 'baja') }, signo(d) + centimos(d));
  }

  // ---------- Tabla de precios ----------

  function pintarTabla() {
    const filas = Datos.CARBURANTES.filter((c) => est.p[c.id]).map((c) => {
      const d = datos && datos.combustibles[c.id], l = d && lectura(d.prevision);
      return el('tr', { class: c.id === comb ? 'activa' : '' },
        el('th', { scope: 'row' }, el('button', {
          type: 'button', 'aria-pressed': String(c.id === comb), onclick: () => mostrarCombustible(c.id),
        }, sello(c), el('span', {}, c.nombre))),
        el('td', { class: 'hoy' }, precio(est.p[c.id]), c.unidad ? el('small', {}, ' €/' + c.unidad) : null),
        el('td', {}, d ? [el('span', {}, d.ayer ? precio(d.ayer) : '–'), diferencia(d.ayer, est.p[c.id])] : cargandoCelda()),
        el('td', {}, d ? diferencia(d.semana, est.p[c.id]) : cargandoCelda()),
        el('td', { class: 'manana' }, l
          ? el('span', { class: 'prev ' + l.sentido }, el('i', { 'aria-hidden': 'true' }, l.icono), `${VERBO[l.sentido]} ${porciento(l.prob)}`)
          : d || datos === false ? el('span', { class: 'nd' }, '–') : cargandoCelda()));
    });
    zTabla.replaceChildren(el('table', {},
      el('thead', {}, el('tr', {}, ['€/litro', 'Hoy', 'Ayer', '7 días', 'Mañana'].map((t) => el('th', { scope: 'col' }, t)))),
      el('tbody', {}, filas)));
  }
  const cargandoCelda = () => (datos === false ? el('span', { class: 'nd' }, '–') : el('span', { class: 'hueso' }));

  // ---------- Analisis ----------

  const ordinal = (n) => (n === 1 ? '' : n + '.ª ');

  function comparacion() {
    const p = Datos.provincias.get(est.prov);
    let lista = p.estaciones.filter((e) => e.idMun === est.idMun && e.p[comb]), lugar = est.municipio;
    if (lista.length < 4) {
      lista = p.estaciones.filter((e) => e.p[comb] && Datos.metros(e, est) < 25000);
      lugar = '25 km a la redonda';
    }
    if (lista.length < 3) return null;
    const v = est.p[comb], media = lista.reduce((a, e) => a + e.p[comb], 0) / lista.length;
    return { lugar, media, n: lista.length, dif: v - media,
      barata: lista.filter((e) => e.p[comb] < v).length + 1, cara: lista.filter((e) => e.p[comb] > v).length + 1 };
  }

  function pintarAnalisis() {
    const c = info(comb), v = est.p[comb], frases = [], uni = c.unidad || 'litro';
    const cmp = comparacion();
    if (cmp) {
      const donde = cmp.lugar.startsWith('25') ? 'de las gasolineras a ' + cmp.lugar : 'de ' + cmp.lugar;
      const d = Math.round(cmp.dif), ahorro = Math.abs(cmp.dif) / 1000 * LITROS;
      frases.push([el('b', {}, 'Frente a la zona. '), Math.abs(d) < 3
        ? `Está en la media ${donde} (${precio(cmp.media)} €/${uni}).`
        : `Está ${centimos(d)} por ${d < 0 ? 'debajo' : 'encima'} de la media ${donde}`
          + (c.unidad || c.id === 'adb' ? '.' : `: llenar ${LITROS} litros sale ${importe(ahorro)} más ${d < 0 ? 'barato' : 'caro'}.`),
      ` Es la ${cmp.barata <= cmp.cara ? ordinal(cmp.barata) + 'más barata' : ordinal(cmp.cara) + 'más cara'} de ${cmp.n}.`]);
    }

    const d = datos && datos.combustibles[comb], l = d && lectura(d.prevision);
    let titular = 'Análisis de ' + c.nombre;
    if (d) {
      const s = d.serie.slice(-8).filter(Boolean);
      let cambios = 0;
      for (let i = 1; i < s.length; i++) if (s[i] !== s[i - 1]) cambios++;
      const veces = cambios === 1 ? 'un cambio' : cambios + ' cambios';
      if (d.semana) {
        const t = v - d.semana;
        const mitad = d.serie[d.serie.length - 4] || v, reciente = v - mitad;
        const matiz = t && reciente && Math.sign(t) !== Math.sign(reciente)
          ? ` En los últimos 3 días, en cambio, ${reciente > 0 ? 'sube' : 'baja'} ${centimos(reciente)}.` : '';
        frases.push([el('b', {}, 'Última semana. '), !cambios ? 'No ha cambiado de precio.'
          : t ? `Ha ${t > 0 ? 'subido' : 'bajado'} ${centimos(t)}, con ${veces}.${matiz}` : `Está igual que hace 7 días, con ${veces} entre medias.`]);
      }
      if (l) {
        titular = l.titular;
        const p = d.prevision;
        const tam = p.cambioTipico ? ` Sus cambios suelen ser de unos ${centimos(p.cambioTipico)}.` : '';
        const consejo = l.prob < 0.5 ? '' : l.sentido === 'sube' ? ' Si necesitas repostar, mejor hoy.'
          : l.sentido === 'baja' ? ' Si no te urge, puede compensar esperar.' : '';
        frases.push([el('b', {}, 'Mañana. '),
          `Subir ${porciento(p.sube)}, bajar ${porciento(p.baja)}, seguir igual ${porciento(p.igual)}.${tam}${consejo}`]);
      } else frases.push([el('b', {}, 'Mañana. '), 'No hay histórico suficiente de este carburante para hacer una previsión.']);
    }

    poner(zAnalisis,
      el('h3', { class: l ? l.sentido : '' }, titular),
      el('p', { class: 'sub' }, c.nombre),
      l ? barraPrevision(d.prevision) : null,
      el('ul', {}, frases.map((f) => el('li', {}, ...f))),
      datos === false ? el('p', { class: 'error' }, 'No se ha podido cargar el histórico. ',
        el('button', { type: 'button', onclick: cargarHistorico }, 'Reintentar')) : null,
      datos === null ? el('p', { class: 'sub' }, 'Consultando los últimos 14 días…') : null,
      l ? el('p', { class: 'nota' }, 'Estimación a partir del histórico oficial, no una garantía. En las pruebas, cuando dio un cambio por probable, acertó entre 5 y 6 de cada 10 veces.') : null);
  }

  function barraPrevision(p) {
    const partes = [['baja', 'Baja', p.baja], ['igual', 'Igual', p.igual], ['sube', 'Sube', p.sube]];
    return el('div', { class: 'reparto', role: 'img', 'aria-label': partes.map((x) => `${x[1]} ${porciento(x[2])}`).join(', ') },
      el('div', { class: 'barra' }, partes.map(([k, , v]) => el('i', { class: k, style: `flex-grow:${Math.max(v, 0.01)}` }))),
      el('div', { class: 'pies' }, partes.map(([k, t, v]) => el('span', {}, el('i', { class: k }), `${t} `, el('b', {}, porciento(v))))));
  }

  // ---------- Grafico de 14 dias ----------

  function pintarGrafico() {
    const d = datos && datos.combustibles[comb];
    if (!d || d.serie.filter(Boolean).length < 2) { zGrafico.replaceChildren(); return; }
    const dias = datos.dias, W = Math.max(280, zGrafico.clientWidth), H = 176;
    const hayMedia = d.media.filter(Boolean).length > 7;
    const m = { i: 44, d: 46, a: 12, b: 24 };
    const todos = d.serie.concat(hayMedia ? d.media : []).filter(Boolean);
    let min = Math.min(...todos), max = Math.max(...todos);
    const paso = [5, 10, 20, 50, 100, 200, 500].find((s) => (max - min) / s <= 3) || 1000;
    min = Math.floor((min - paso * 0.2) / paso) * paso; max = Math.ceil((max + paso * 0.2) / paso) * paso;
    const x = (i) => m.i + (i / (dias.length - 1)) * (W - m.i - m.d);
    const y = (v) => m.a + (1 - (v - min) / (max - min)) * (H - m.a - m.b);

    // El precio se mantiene hasta que cambia: linea en escalones.
    const escalones = (s) => {
      let r = '', previo = null;
      s.forEach((v, i) => {
        if (!v) return;
        r += previo === null ? `M${x(i).toFixed(1)} ${y(v).toFixed(1)}` : `H${x(i).toFixed(1)}V${y(v).toFixed(1)}`;
        previo = v;
      });
      return r;
    };
    const lineal = (s) => s.map((v, i) => (v ? [x(i).toFixed(1), y(v).toFixed(1)] : null)).filter(Boolean)
      .map((p, i) => (i ? 'L' : 'M') + p.join(' ')).join('');

    const g = svg('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H, role: 'img', tabindex: '0',
      'aria-label': `Precio de ${info(comb).nombre} en los últimos ${dias.length - 1} días. Usa las flechas para recorrer los días.` });
    for (let v = min; v <= max; v += paso) {
      g.append(svg('line', { class: 'rejilla', x1: m.i, x2: W - m.d, y1: y(v), y2: y(v) }),
        svg('text', { class: 'eje', x: m.i - 8, y: y(v) + 4, 'text-anchor': 'end' }, precio(v)));
    }
    for (const i of [0, 7, dias.length - 1]) {
      g.append(svg('text', { class: 'eje', x: x(i), y: H - 6, 'text-anchor': i ? 'middle' : 'start' }, i === dias.length - 1 ? 'hoy' : fechaCorta(dias[i])));
    }
    if (hayMedia) g.append(svg('path', { class: 'media', d: lineal(d.media) }));
    g.append(svg('path', { class: 'serie', d: escalones(d.serie) }));
    const u = d.serie.length - 1;
    g.append(svg('circle', { class: 'punto', cx: x(u), cy: y(d.serie[u]), r: 4.5 }),
      svg('text', { class: 'valor', x: x(u) + 9, y: y(d.serie[u]) + 4 }, precio(d.serie[u])));
    const cruz = svg('g', { class: 'cruz', visibility: 'hidden' },
      svg('line', { y1: m.a, y2: H - m.b }), svg('circle', { class: 'punto', r: 4.5 }));
    g.append(cruz);

    const globo = el('div', { class: 'globo', hidden: true });
    let actual = u;
    const mostrar = (i) => {
      const v = d.serie[i];
      if (!v) return;
      actual = i;
      cruz.setAttribute('visibility', 'visible');
      cruz.firstChild.setAttribute('x1', x(i)); cruz.firstChild.setAttribute('x2', x(i));
      cruz.lastChild.setAttribute('cx', x(i)); cruz.lastChild.setAttribute('cy', y(v));
      globo.hidden = false;
      globo.replaceChildren(el('span', {}, `${nombreDia(dias[i])} ${fechaCorta(dias[i])}`),
        el('span', { class: 'k1' }, el('b', {}, precio(v)), ' esta gasolinera'),
        hayMedia && d.media[i] ? el('span', { class: 'k2' }, el('b', {}, precio(d.media[i])), ' media') : '');
      globo.style.left = Math.min(Math.max(x(i), 76), W - 76) + 'px';
    };
    const ocultar = () => { cruz.setAttribute('visibility', 'hidden'); globo.hidden = true; };
    g.addEventListener('pointermove', (e) => {
      const px = e.clientX - g.getBoundingClientRect().left;
      mostrar(Math.max(0, Math.min(u, Math.round((px - m.i) / (W - m.i - m.d) * u))));
    });
    g.addEventListener('pointerleave', ocultar);
    g.addEventListener('focus', () => mostrar(actual));
    g.addEventListener('blur', ocultar);
    g.addEventListener('keydown', (e) => {
      const p = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
      if (p) { e.preventDefault(); mostrar(Math.max(0, Math.min(u, actual + p))); }
    });

    const abierto = zGrafico.querySelector('details') && zGrafico.querySelector('details').open;
    poner(zGrafico,
      el('h4', {}, `${info(comb).nombre}, últimos 14 días`),
      hayMedia ? el('p', { class: 'leyenda' }, el('span', { class: 'k1' }, 'Esta gasolinera'), el('span', { class: 'k2' }, 'Media de ' + est.municipio)) : null,
      el('div', { class: 'lienzo' }, g, globo),
      el('details', { open: abierto || false }, el('summary', {}, 'Ver los precios día a día'),
        el('table', {}, el('thead', {}, el('tr', {}, ['Día', 'Precio', hayMedia ? 'Media' : null].filter(Boolean).map((t) => el('th', { scope: 'col' }, t)))),
          el('tbody', {}, dias.map((f, i) => el('tr', {}, el('th', { scope: 'row' }, `${nombreDia(f)} ${fechaCorta(f)}`),
            el('td', {}, d.serie[i] ? precio(d.serie[i]) : '–'), hayMedia ? el('td', {}, d.media[i] ? precio(d.media[i]) : '–') : null)).reverse()))));
  }

  // ---------- Servicios ----------

  const OPCIONES = {
    aire: [['', 'Sin datos'], ['gratis', 'Sí, gratis'], ['pago', 'Sí, de pago'], ['si', 'Sí, no consta si es gratis'], ['no', 'No tiene']],
    aseos: [['', 'Sin datos'], ['si', 'Sí'], ['gratis', 'Sí, gratis'], ['pago', 'Sí, de pago'], ['no', 'No tiene']],
    descanso: [['', 'Sin datos'], ['cafe', 'Sí, café o comida'], ['area', 'Sí, área de servicio'], ['tienda', 'Solo una tienda'], ['no', 'No hay nada']],
  };

  // "Restaurante El Cruce, a 40 m". El tipo sobra si ya va en el nombre.
  function textoSitio(s) {
    const nombre = !s.nombre || /^[aá]rea/i.test(s.nombre) ? s.clase : /^(bar|caf|rest|mes[oó]n|taberna|cervecer|asador|burger|pizz|hotel|hostal)/i.test(s.nombre) ? s.nombre
      : `${s.nombre} (${s.clase.toLowerCase()})`;
    return nombre + (s.d < 25 ? ', al lado' : `, a ${distancia(s.d)}`);
  }

  // Resumen para lo alto de la ficha. Si lo ha indicado la persona, manda eso.
  const PARADA = { cafe: 'Hay donde tomar algo', area: 'Está en un área de servicio', tienda: 'Hay tienda; no consta cafetería', no: 'Sin sitio para parar' };
  function pintarParada() {
    const s = servicio(est, 'descanso'), p = !s.tuyo && est.parada;
    zParada.hidden = !s.valor;
    if (!s.valor) return;
    zParada.className = 'parada ' + s.valor;
    zParada.replaceChildren(...(s.valor === 'cafe' ? [taza()] : []), el('span', {}, !p ? PARADA[s.valor]
      : [p.area, p.sitio ? textoSitio(p.sitio) : ''].filter(Boolean).join('. ')));
  }
  function corregir(clave, valor) {
    const todas = ajustes.leer('correcciones', {}), mia = { ...todas[est.id] };
    if (valor) mia[clave] = valor; else delete mia[clave];
    if (Object.keys(mia).length) todas[est.id] = mia; else delete todas[est.id];
    ajustes.guardar('correcciones', todas);
    pintarServicios();
    ctx.alCorregir();
  }
  function pintarServicios() {
    if (!est || est.ev) return;
    pintarParada();
    zServicios.replaceChildren(el('h3', {}, 'Servicios'),
      ...[['descanso', 'Café y descanso'], ['aire', 'Aire comprimido'], ['aseos', 'Aseos']].map(([clave, nombre]) => {
        const s = servicio(est, clave), id = 'servicio-' + clave;
        return el('div', { class: 'servicio ' + (s.valor || 'nada') },
          el('label', { for: id }, nombre, el('small', {}, s.tuyo ? 'Indicado por ti' : s.valor ? 'Según OpenStreetMap' : 'Nadie lo ha registrado todavía')),
          el('select', { id, onchange: (e) => corregir(clave, e.target.value) },
            OPCIONES[clave].map(([v, t]) => el('option', { value: v, selected: v === (s.valor || '') }, t))));
      }),
      el('p', { class: 'nota' }, 'El Ministerio no publica estos servicios. Si los conoces, elígelos aquí y se guardarán en este dispositivo. '
        + 'El café o la comida pueden estar en un local cercano, no en la propia gasolinera; mira en el mapa si queda al otro lado de la carretera.'));
  }

  // ---------- Montaje ----------

  // Puesto en el ranking de lo que se ve; cambia al mover el mapa.
  function pintarPuesto(p) {
    zPuesto.hidden = !p;
    if (p) zPuesto.replaceChildren(el('b', { class: 'puesto', style: `--c:${p.color};--t:${p.tinta}` }, p.n), `de ${p.de} a la vista`);
  }

  // Al renovar una ficha ya abierta se deja lo anterior hasta tener lo nuevo.
  async function cargarHistorico(renovar) {
    const mio = ++turno;
    if (renovar !== true) { datos = null; pintarTodo(); }
    let d;
    try { d = await Datos.analizar(est); } catch { d = false; }
    if (mio !== turno) return;
    datos = d;
    pintarTodo();
  }
  function pintarTodo() { pintarTabla(); pintarAnalisis(); pintarGrafico(); }

  function mostrarCombustible(id) {
    if (est && est.ev) { comb = id; return pintarCargador(); }
    if (!est || !est.p[id]) return;
    comb = id;
    const enTabla = zTabla.contains(document.activeElement);
    pintarTodo();
    if (enTabla) { const b = zTabla.querySelector('[aria-pressed=true]'); if (b) b.focus({ preventScroll: true }); }
  }

  function abrir(e, contexto) {
    est = e; ctx = contexto; comb = contexto.comb; datos = null; turno++;
    const a = e.horario ? abierta(e.horario, new Date()) : null, genero = e.ev ? 'o' : 'a';
    const horario = !e.horario ? 'Horario no indicado'
      : e.horario.replace(/^L-D: 24H$/i, `Abiert${genero} 24 horas`).replace(/24H/gi, '24 h');
    zPuesto = el('li');
    pintarPuesto(ctx.puesto);
    zParada = el('li', { hidden: true });
    zPie = el('p', { class: 'nota' });
    if (e.ev) zCargador = el('div', {});
    else {
      zTabla = el('section', { class: 'precios' });
      zAnalisis = el('section', { class: 'analisis' });
      zGrafico = el('section', { class: 'grafico' });
      zServicios = el('section', { class: 'servicios' });
    }
    panel.replaceChildren(
      el('div', { class: 'cab' },
        el('div', {},
          el('h2', { tabindex: '-1' }, e.marca),
          el('p', {}, [e.direccion, e.localidad].filter(Boolean).join(', '))),
        el('button', { type: 'button', class: 'cerrar', 'aria-label': 'Cerrar la ficha', onclick: cerrar },
          svg('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }, svg('path', { d: 'M6 6l12 12M18 6L6 18' })))),
      el('div', { class: 'cuerpo' },
        el('ul', { class: 'datos' },
          zPuesto,
          ctx.distancia !== null ? el('li', {}, `a ${distancia(ctx.distancia)} en línea recta`) : null,
          el('li', { class: a === false ? 'cerrada' : a ? 'abierta' : '' },
            a === null || /^Abiert/.test(horario) ? horario : `${a ? 'Abiert' : 'Cerrad'}${genero} ahora (${horario})`),
          e.ev ? el('li', {}, e.tomas === 1 ? '1 punto de recarga' : e.tomas + ' puntos de recarga') : zParada),
        el('a', { class: 'ir', target: '_blank', rel: 'noopener noreferrer', href: `https://www.google.com/maps/dir/?api=1&destination=${e.lat},${e.lon}` }, 'Cómo llegar'),
        ...(e.ev ? [zCargador] : [zTabla, zAnalisis, zGrafico, zServicios, zPie])));
    panel.hidden = false;
    panel.scrollTop = 0;
    panel.querySelector('h2').focus({ preventScroll: true });
    if (e.ev) return pintarCargador();
    pintarPie();
    pintarServicios();
    cargarHistorico();
  }
  const pintarCargador = () => zCargador.replaceChildren(...FichaEV.contenido(est, comb));
  function pintarPie() {
    const p = Datos.provincias.get(est.prov);
    fechaPintada = p.fecha;
    zPie.textContent = `Precios oficiales del Ministerio, actualizados a las ${p.hora || '--:--'} del ${fechaCorta(p.fecha)}.`;
  }

  // Han llegado datos nuevos mientras la ficha estaba abierta.
  let fechaPintada = '';
  function refrescar(e) {
    if (!est) return;
    const antes = est;
    est = e;
    if (e.ev) return pintarCargador();
    if (!e.p[comb]) comb = Object.keys(e.p)[0];
    const cambia = JSON.stringify(antes.p) !== JSON.stringify(e.p) || fechaPintada !== Datos.provincias.get(e.prov).fecha;
    pintarPie();
    if (cambia) cargarHistorico(true);
  }
  function cerrar() {
    if (!est) return;
    est = null; turno++;
    panel.hidden = true;
    ctx.alCerrar();
  }
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') cerrar(); });
  let ancho = 0;
  new ResizeObserver(() => {
    if (est && !est.ev && panel.clientWidth !== ancho) { ancho = panel.clientWidth; pintarGrafico(); }
  }).observe(panel);

  root.Ficha = { abrir, cerrar, refrescar, mostrarCombustible, pintarServicios, pintarPuesto };
})(window);
