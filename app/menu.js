// Boton "Buscar por" y su desplegable, con manejo completo por teclado.
(function (root) {
  'use strict';
  const { el, svg, sello } = Util;
  const boton = document.getElementById('buscar-por'), lista = document.getElementById('menu-buscar');

  const GRUPOS = [
    ['Gasolina', ['g95', 'g98', 'g95p', 'e10', 'gre']],
    ['Diésel', ['goa', 'gop', 'dre', 'gob']],
    ['Electrolineras', ['ev', 'ev-ccs', 'ev-t2', 'ev-cha']],
    ['Gas e hidrógeno', ['glp', 'gnc', 'gnl', 'hid']],
    ['Otros', ['adb']],
  ];
  let actual = null, alElegir = null;
  const opciones = () => [...lista.querySelectorAll('[role=option]')];

  function pintarBoton() {
    const c = Datos.opcion(actual);
    boton.replaceChildren(
      el('span', { class: 'rotulo' }, 'Buscar por'),
      el('span', { class: 'actual' }, sello(c), el('span', {}, c.electrico && c.tipo ? 'Cargadores ' + c.corto : c.nombre)),
      svg('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }, svg('path', { d: 'M6 9l6 6 6-6' })));
  }

  function abrir() {
    // Las columnas van en una capa interior: con ellas en la que se desplaza, lo
    // que no cabe a lo alto se iria hacia la derecha.
    lista.replaceChildren(el('div', { class: 'columnas', role: 'presentation' },
      GRUPOS.map(([titulo, ids]) => el('div', { role: 'group', 'aria-label': titulo },
        el('p', { 'aria-hidden': 'true' }, titulo),
        ids.map((id) => {
          const c = Datos.opcion(id);
          return el('button', {
            type: 'button', role: 'option', tabindex: '-1', 'data-id': id, 'aria-selected': String(id === actual), onclick: () => elegir(id),
          }, sello(c), c.nombre);
        })))));
    const r = boton.getBoundingClientRect();
    lista.style.top = r.bottom + 6 + 'px';
    lista.style.left = r.left + 'px';
    lista.style.maxWidth = innerWidth - r.left - 10 + 'px';
    lista.hidden = false;
    boton.setAttribute('aria-expanded', 'true');
    lista.querySelector('[aria-selected=true]').focus();
  }
  function cerrar(devolverFoco) {
    if (lista.hidden) return;
    lista.hidden = true;
    boton.setAttribute('aria-expanded', 'false');
    if (devolverFoco) boton.focus({ preventScroll: true });
  }
  function elegir(id) {
    actual = id;
    pintarBoton();
    alElegir(id);
    cerrar(true);
  }

  boton.addEventListener('click', () => (lista.hidden ? abrir() : cerrar(true)));
  boton.addEventListener('keydown', (e) => {
    if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && lista.hidden) { e.preventDefault(); abrir(); }
  });
  lista.addEventListener('keydown', (e) => {
    // Escape cierra solo el desplegable, no la ficha que pueda haber debajo.
    if (e.key === 'Escape') { e.stopPropagation(); return cerrar(true); }
    if (e.key === 'Tab') return cerrar(true);
    const o = opciones(), i = o.indexOf(document.activeElement);
    let j = { ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: o.length - 1 }[e.key];
    if (j === undefined && e.key.length === 1 && /\S/.test(e.key)) {
      const letra = e.key.toLowerCase(), orden = o.slice(i + 1).concat(o.slice(0, i + 1));
      const x = orden.find((b) => Datos.opcion(b.dataset.id).nombre.toLowerCase().startsWith(letra));
      if (x) j = o.indexOf(x);
    }
    if (j === undefined) return;
    e.preventDefault();
    o[(j + o.length) % o.length].focus();
  });
  document.addEventListener('pointerdown', (e) => {
    if (!lista.contains(e.target) && !boton.contains(e.target)) cerrar(false);
  });
  addEventListener('resize', () => cerrar(false));

  root.Menu = { iniciar(id, avisar) { actual = id; alElegir = avisar; pintarBoton(); } };
})(window);
