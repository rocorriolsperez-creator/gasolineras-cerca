// Prevision del precio de mañana para una gasolinera y un carburante.
//
// Regresion logistica de tres clases (sube / baja / se mantiene). Los mismos
// pesos sirven para "sube" y "baja" con las señales en espejo, de modo que el
// modelo no aprende si el mercado estaba subiendo o bajando cuando se entreno.
//
// Los precios se manejan en milesimas de euro (1,459 €/L -> 1459).
(function (root) {
  'use strict';

  const DIAS = 15; // hoy y los 14 dias anteriores

  // Señales comunes a cualquier cambio, vaya hacia donde vaya.
  const COMUNES = ['base', 'lun', 'mar', 'mie', 'jue', 'vie', 'sab', 'frecuencia', 'diasQuieto', 'cambioHoy', 'actividadZona', 'mismoDiaSemana'];
  // Señales con signo: positivas empujan a subir, negativas a bajar.
  const DIRECCION = ['tendenciaPropia', 'cambioPropioHoy', 'retraso', 'sentidoZona', 'zona7', 'zona1', 'ultimoSentido'];

  // Pesos entrenados con historico oficial (ver README).
  const PESOS = {
    comunes: [-3.34, 0.555, 0.586, 0.965, 0.97, 0.867, 0.203, 2.154, -0.129, 0.147, -1.215, 0.691],
    direccion: [-0.345, -0.362, 0.495, 1.642, 0.228, 0.809, 0.223],
  };

  const suave = (milesimas, escala) => Math.tanh(milesimas / escala);

  // Rellena huecos con el ultimo precio conocido. Devuelve null si faltan datos.
  function completar(serie) {
    const s = serie.slice(-DIAS);
    if (s.length < DIAS || !(s[s.length - 1] > 0)) return null;
    const conocidos = s.filter((v) => v > 0).length;
    if (conocidos < 10) return null;
    let ultimo = s.find((v) => v > 0);
    return s.map((v) => (v > 0 ? (ultimo = v) : ultimo));
  }

  // serie: precios diarios, el ultimo es el de hoy.
  // zona: { sube, baja } proporcion de gasolineras de la provincia que han
  //       cambiado hoy; { m1, m7 } variacion media en 1 y 7 dias (milesimas).
  // diaManana: 0 domingo ... 6 sabado.
  function senales(serie, zona, diaManana) {
    const p = completar(serie);
    if (!p) return null;
    const n = p.length;
    let sube = 0, baja = 0, quieto = n - 1, ultimo = 0;
    for (let i = 1; i < n; i++) {
      const d = p[i] - p[i - 1];
      if (d > 0) sube++; else if (d < 0) baja++;
      if (d !== 0) { quieto = n - 1 - i; ultimo = Math.sign(d); }
    }
    const hoy = p[n - 1] - p[n - 2];
    const propia7 = p[n - 1] - p[n - 8];
    // Muchas gasolineras cambian siempre el mismo dia de la semana: se mira si
    // hubo cambio en ese dia hace una y dos semanas.
    const mismoDia = +(p[n - 7] !== p[n - 8]) + +(p[1] !== p[0]);
    const comunes = [
      1,
      +(diaManana === 1), +(diaManana === 2), +(diaManana === 3),
      +(diaManana === 4), +(diaManana === 5), +(diaManana === 6),
      (sube + baja) / (n - 1),
      Math.log1p(quieto),
      +(hoy !== 0),
      zona.sube + zona.baja,
      mismoDia,
    ];
    const direccion = [
      (sube - baja) / (n - 1),
      suave(hoy, 20),
      suave(zona.m7 - propia7, 30),
      zona.sube - zona.baja,
      suave(zona.m7, 40),
      suave(zona.m1, 10),
      ultimo,
    ];
    return { comunes, direccion };
  }

  function probabilidades(s, pesos) {
    const w = pesos || PESOS;
    let c = 0, d = 0;
    for (let i = 0; i < s.comunes.length; i++) c += w.comunes[i] * s.comunes[i];
    for (let i = 0; i < s.direccion.length; i++) d += w.direccion[i] * s.direccion[i];
    const eu = Math.exp(c + d), eb = Math.exp(c - d), t = 1 + eu + eb;
    return { sube: eu / t, baja: eb / t, igual: 1 / t };
  }

  // Tamaño habitual de los cambios recientes de esta gasolinera (milesimas).
  function cambioTipico(serie) {
    const p = completar(serie);
    if (!p) return null;
    const m = [];
    for (let i = 1; i < p.length; i++) if (p[i] !== p[i - 1]) m.push(Math.abs(p[i] - p[i - 1]));
    if (!m.length) return null;
    m.sort((a, b) => a - b);
    return m[Math.floor(m.length / 2)];
  }

  function prever(serie, zona, diaManana) {
    const s = senales(serie, zona, diaManana);
    if (!s) return null;
    // Se redondea a puntos enteros de modo que las tres sumen siempre 100.
    const p = probabilidades(s), sube = Math.round(p.sube * 100) / 100, baja = Math.round(p.baja * 100) / 100;
    return { sube, baja, igual: Math.round((1 - sube - baja) * 100) / 100, cambioTipico: cambioTipico(serie) };
  }

  root.Modelo = { DIAS, COMUNES, DIRECCION, PESOS, senales, probabilidades, prever, cambioTipico };
})(typeof window !== 'undefined' ? window : globalThis);
