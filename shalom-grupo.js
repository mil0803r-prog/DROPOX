'use strict';
/* DROPOX — Agencias Shalom: una sola sección con tres pestañas arriba (Agencias, Puntos PRO y Cobertura) para ahorrar espacio en el menú. */
(() => {
  const TABS = [['ag', '🏢 Agencias Shalom'], ['pro', '⭐ Puntos PRO'], ['cob', '🗺 Cobertura']];
  let tab = 'ag';
  function vista(el, pre) {
    if (pre) tab = pre;
    el.innerHTML = `<div class="chips sr-tabs" id="sh-t">${TABS.map(([k, l]) => `<button class="chip ${tab === k ? 'on' : ''}" data-t="${k}">${l}</button>`).join('')}</div><div id="sh-body"></div>`;
    el.querySelectorAll('#sh-t [data-t]').forEach(b => b.onclick = () => { tab = b.dataset.t; if (location.hash !== '#shalom') location.hash = '#shalom'; else render(); });
    const b = el.querySelector('#sh-body');
    if (tab === 'cob') return window.ShalomZonas && ShalomZonas.vista(b);
    return window.Shalom && Shalom.vista(b, tab);
  }
  window.ShalomGrupo = { vista };
  if (['shalom', 'shalompro', 'shalomzonas'].includes((location.hash || '').slice(1))) render();
})();
