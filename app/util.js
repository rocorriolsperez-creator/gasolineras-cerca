// Utilidades de presentacion compartidas por el mapa y la ficha.
(function (root) {
  'use strict';

  // Crea un elemento. Los textos entran siempre como texto, nunca como HTML.
  function el(etiqueta, atributos, ...hijos) {
    const n = document.createElement(etiqueta);
    for (const [k, v] of Object.entries(atributos || {})) {
      if (v === null || v === undefined || v === false) continue;
      if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
      else if (k === 'class') n.className = v;
      else n.setAttribute(k, v === true ? '' : v);
    }
    n.append(...hijos.flat().filter((h) => h !== null && h !== undefined && h !== false));
    return n;
  }
  function svg(etiqueta, atributos, ...hijos) {
    const n = document.createElementNS('http://www.w3.org/2000/svg', etiqueta);
    for (const [k, v] of Object.entries(atributos || {})) n.setAttribute(k, v);
    n.append(...hijos.flat().filter(Boolean));
    return n;
  }

  const f3 = new Intl.NumberFormat('es-ES', { minimumFractionDigits: 3, maximumFractionDigits: 3 });
  const f2 = new Intl.NumberFormat('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const f1 = new Intl.NumberFormat('es-ES', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

  const precio = (m) => f3.format(m / 1000);
  // Diferencias en centimos: 12 milesimas -> "1,2 cts".
  const centimos = (m) => f1.format(Math.abs(m) / 10) + ' cts';
  const signo = (m) => (Math.round(m) > 0 ? '+' : Math.round(m) < 0 ? '−' : '');
  const importe = (e) => f2.format(e) + ' €';
  const distancia = (m) => (m < 950 ? Math.max(10, Math.round(m / 10) * 10) + ' m'
    : m < 99500 ? f1.format(m / 1000) + ' km' : Math.round(m / 1000) + ' km');
  const f01 = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 1 });
  const kw = (n) => f01.format(n) + ' kW';
  const porciento = (p) => Math.round(p * 100) + ' %';

  const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
  const fechaCorta = (iso) => `${+iso.slice(8)}/${+iso.slice(5, 7)}`;
  const nombreDia = (iso) => DIAS[Datos.diaSemana(iso)];

  const sello = (c) => el('span', { class: 'sello ' + c.forma, 'aria-hidden': 'true' }, el('b', {}, c.sello));

  const taza = () => svg('svg', { class: 'taza', viewBox: '0 0 24 24', 'aria-hidden': 'true' },
    svg('path', { d: 'M4 8h13v6a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5zM17 10h1.500a2.500 2.500 0 0 1 0 5H17M8 2.500v2.500M12.500 2.500v2.500' }));

  // Lee horarios como "L-V: 06:00-22:00; S: 07:00-14:00 y 16:00-20:00".
  // Devuelve true, false o null si no se entiende el formato.
  function abierta(horario, ahora) {
    const orden = 'LMXJVSD', dia = (ahora.getDay() + 6) % 7, min = ahora.getHours() * 60 + ahora.getMinutes();
    const tramos = [];
    for (const parte of horario.split(';')) {
      const m = /^\s*([LMXJVSD])(?:-([LMXJVSD]))?\s*:\s*(.+)$/.exec(parte);
      if (!m) return null;
      const a = orden.indexOf(m[1]), b = m[2] ? orden.indexOf(m[2]) : a;
      const horas = /24\s*H/i.test(m[3]) ? [[0, 1440]]
        : [...m[3].matchAll(/(\d\d?):(\d\d)\s*-\s*(\d\d?):(\d\d)/g)].map((h) => {
          const i = +h[1] * 60 + +h[2], f = +h[3] * 60 + +h[4];
          return [i, f <= i ? f + 1440 : f];
        });
      if (!horas.length) return null;
      for (let d = a; ; d = (d + 1) % 7) { for (const h of horas) tramos.push([d, ...h]); if (d === b) break; }
    }
    return tramos.some(([d, i, f]) => (d === dia && min >= i && min < f)
      || ((d + 1) % 7 === dia && min + 1440 < f));
  }

  // Preferencias y correcciones del usuario: solo se guardan en este navegador.
  const ajustes = {
    leer(k, defecto) { try { const v = localStorage.getItem('gasolineras.' + k); return v ? JSON.parse(v) : defecto; } catch { return defecto; } },
    guardar(k, v) { try { localStorage.setItem('gasolineras.' + k, JSON.stringify(v)); } catch { /* sin almacenamiento */ } },
  };

  // Aire, aseos o descanso: manda lo que haya indicado el usuario sobre OpenStreetMap.
  function servicio(est, clave) {
    const c = ajustes.leer('correcciones', {})[est.id];
    if (c && c[clave]) return { valor: c[clave], tuyo: true };
    return { valor: est[clave], tuyo: false };
  }

  root.Util = {
    el, svg, precio, centimos, signo, importe, distancia, kw, porciento,
    fechaCorta, nombreDia, sello, taza, abierta, ajustes, servicio,
  };
})(window);
