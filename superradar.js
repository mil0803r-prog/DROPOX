'use strict';
/* DROPOX — Super Radar: una sola sección con dos plataformas (Dropi y AliClick). Cada una tiene sus 4 mini secciones con sus propios datos:
   Radar diario, Investigación de mercado, Caza diaria y Productos TikTok. */
(() => {
  const PL = { dropi: 'Dropi', aliclick: 'AliClick' };
  const TABS = [['radar', '📡 Radar diario'], ['invest', '🔎 Investigación de mercado'], ['caza', '🎯 Caza diaria'], ['tiktok', '🎵 Productos TikTok']];
  let tab = 'radar';
  const plat = () => ((S.config && S.config.srPlat) === 'aliclick' ? 'aliclick' : 'dropi');
  const ir = () => { if (location.hash !== '#superradar') location.hash = '#superradar'; else render(); }; // al cambiar de pestaña se vuelve a la dirección general
  function vista(el, pre, sub) {
    if (sub && PL[sub]) { S.config.srPlat = sub; Store.save(); }
    if (pre === 'caza' && !sub && window.Caza && Caza.ultimo && PL[Caza.ultimo] && !(S.config && S.config.srPlat)) S.config.srPlat = Caza.ultimo;
    if (pre && pre !== 'caza') tab = pre; else if (pre === 'caza') tab = 'caza';
    const p = plat(); if (window.Caza) Caza.ultimo = p;
    el.innerHTML = `<div class="seg sr-pl" id="sr-p">${Object.entries(PL).map(([k, l]) => `<button data-p="${k}" class="${p === k ? 'on' : ''}">${l}</button>`).join('')}</div>
      <div class="chips sr-tabs" id="sr-t">${TABS.map(([k, l]) => `<button class="chip ${tab === k ? 'on' : ''}" data-t="${k}">${l}</button>`).join('')}</div><div id="sr-body"></div>`;
    el.querySelectorAll('#sr-p [data-p]').forEach(b => b.onclick = () => { S.config.srPlat = b.dataset.p; Store.save(); ir(); });
    el.querySelectorAll('#sr-t [data-t]').forEach(b => b.onclick = () => { tab = b.dataset.t; ir(); });
    const b = el.querySelector('#sr-body');
    if (tab === 'radar') return window.Radar && Radar.vista(b);
    if (!window.Caza) return;
    if (tab === 'invest') return Caza.vista(b, 'invest');
    if (tab === 'tiktok') return Caza.vista(b, 'tiktok');
    return Caza.vista(b, p);
  }
  try { IC.superradar = IC.radar; pintarMenu(); } catch (e) {}
  window.SuperRadar = { vista, get plat() { return plat(); }, nombre: () => PL[plat()] };
  if (['superradar', 'radar', 'investigacion', 'caza', 'dropi', 'aliclick', 'prodtiktok'].includes((location.hash || '').slice(1))) render();
})();
