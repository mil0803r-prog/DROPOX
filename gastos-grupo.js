'use strict';
/* DROPOX — Gastos: una sola sección con tres pestañas arriba (Publicidad, Gastos en plataformas y Gastos diarios). */
(() => {
  const TABS = [['pub', '📣 Publicidad'], ['gas', '🧾 Gastos en plataformas'], ['dia', '📅 Gastos diarios']];
  let tab = 'pub';
  function vista(el, pre) {
    if (pre) tab = pre;
    el.innerHTML = `<div class="chips sr-tabs" id="gg-t">${TABS.map(([k, l]) => `<button class="chip ${tab === k ? 'on' : ''}" data-t="${k}">${l}</button>`).join('')}</div><div id="gg-body"></div>`;
    el.querySelectorAll('#gg-t [data-t]').forEach(b => b.onclick = () => { tab = b.dataset.t; if (location.hash !== '#gastos') location.hash = '#gastos'; else render(); });
    const b = el.querySelector('#gg-body');
    if (tab === 'gas') return vGastos(b);
    if (tab === 'dia') return window.Gdia && Gdia.vista(b);
    return vPublicidad(b);
  }
  window.GastosGrupo = { vista };
  if (['gastos', 'publicidad', 'gdia'].includes((location.hash || '').slice(1))) render();
})();
