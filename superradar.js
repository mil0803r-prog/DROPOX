'use strict';
/* DROPOX — Super Radar: una sola sección del menú con 4 mini secciones arriba (Radar diario, Investigación de mercado, Caza diaria y Productos TikTok).
   Cada una sigue siendo la misma de antes: solo se juntaron bajo un mismo nombre. */
(() => {
  const TABS = [['radar', '📡 Radar diario'], ['invest', '🔎 Investigación de mercado'], ['caza', '🎯 Caza diaria'], ['tiktok', '🎵 Productos TikTok']];
  let tab = 'radar';
  function vista(el, pre, sub) {
    if (pre) tab = pre; if (sub && window.Caza) Caza.ultimo = sub;
    el.innerHTML = `<div class="chips sr-tabs" id="sr-t">${TABS.map(([k, l]) => `<button class="chip ${tab === k ? 'on' : ''}" data-t="${k}">${l}</button>`).join('')}</div><div id="sr-body"></div>`;
    el.querySelectorAll('#sr-t [data-t]').forEach(b => b.onclick = () => { tab = b.dataset.t; render(); });
    const b = el.querySelector('#sr-body');
    if (tab === 'radar') return window.Radar && Radar.vista(b);
    if (!window.Caza) return;
    if (tab === 'invest') return Caza.vista(b, 'invest');
    if (tab === 'tiktok') return Caza.vista(b, 'tiktok');
    return Caza.vista(b, Caza.ultimo || 'dropi');
  }
  try { IC.superradar = IC.radar; pintarMenu(); } catch (e) {}
  window.SuperRadar = { vista };
  if (['superradar', 'radar', 'investigacion', 'caza', 'dropi', 'aliclick', 'prodtiktok'].includes((location.hash || '').slice(1))) render();
})();
