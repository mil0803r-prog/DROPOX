'use strict';
/* DROPOX — Super Radar: una sola sección del menú con mini secciones arriba (Radar diario, Investigación de mercado, Caza diaria de Dropi, Caza diaria de AliClick y Productos TikTok).
   Cada una sigue siendo la misma de antes: solo se juntaron bajo un mismo nombre. */
(() => {
  const TABS = [['radar', '📡 Radar diario'], ['invest', '🔎 Investigación de mercado'], ['dropi', '🎯 Caza diaria · Dropi'], ['aliclick', '🎯 Caza diaria · AliClick'], ['tiktok', '🎵 Productos TikTok']];
  let tab = 'radar';
  function vista(el, pre, sub) {
    if (pre === 'caza') pre = sub || (window.Caza && Caza.ultimo === 'aliclick' ? 'aliclick' : 'dropi');
    if (pre) tab = pre;
    el.innerHTML = `<div class="chips sr-tabs" id="sr-t">${TABS.map(([k, l]) => `<button class="chip ${tab === k ? 'on' : ''}" data-t="${k}">${l}</button>`).join('')}</div><div id="sr-body"></div>`;
    el.querySelectorAll('#sr-t [data-t]').forEach(b => b.onclick = () => { tab = b.dataset.t; render(); });
    const b = el.querySelector('#sr-body');
    if (tab === 'radar') return window.Radar && Radar.vista(b);
    if (!window.Caza) return;
    if (tab === 'invest') return Caza.vista(b, 'invest');
    if (tab === 'tiktok') return Caza.vista(b, 'tiktok');
    return Caza.vista(b, tab); // 'dropi' o 'aliclick': cada uno con sus propios datos
  }
  try { IC.superradar = IC.radar; pintarMenu(); } catch (e) {}
  window.SuperRadar = { vista };
  if (['superradar', 'radar', 'investigacion', 'caza', 'dropi', 'aliclick', 'prodtiktok'].includes((location.hash || '').slice(1))) render();
})();
