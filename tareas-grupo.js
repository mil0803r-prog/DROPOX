'use strict';
/* DROPOX — Tareas y clases: una sola sección con tres pestañas arriba (Tareas, Clases y Estructura de mensajes). */
(() => {
  const TABS = [['tar', '✅ Tareas'], ['cla', '🎓 Clases'], ['men', '💬 Estructura de mensajes']];
  let tab = 'tar';
  function vista(el, pre) {
    if (pre) tab = pre;
    el.innerHTML = `<div class="chips sr-tabs" id="tg-t">${TABS.map(([k, l]) => `<button class="chip ${tab === k ? 'on' : ''}" data-t="${k}">${l}</button>`).join('')}</div><div id="tg-body"></div>`;
    el.querySelectorAll('#tg-t [data-t]').forEach(b => b.onclick = () => { tab = b.dataset.t; if (location.hash !== '#tareas') location.hash = '#tareas'; else render(); });
    const b = el.querySelector('#tg-body');
    if (tab === 'cla') return window.Clases && Clases.vista(b);
    if (tab === 'men') return window.Mensajes && Mensajes.vista(b);
    return window.Tareas && Tareas.vista(b);
  }
  window.TareasGrupo = { vista, get tab() { return tab; } };
  if (['tareas', 'clases', 'mensajes'].includes((location.hash || '').slice(1))) render();
})();
