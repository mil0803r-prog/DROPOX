'use strict';
/* DROPOX — diseño «Estudio»: busca secciones con Ctrl+K, avisos, tarjeta de usuario y acceso rápido al asistente dentro del menú lateral. */
(() => {
  const on = () => document.documentElement.getAttribute('data-skin') === 'estudio';
  const IC = {
    lupa: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.500-3.500"/></svg>',
    campana: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9a6 6 0 0 1 12 0c0 6 2.500 7.500 2.500 7.500h-17S6 15 6 9z"/><path d="M10 20a2 2 0 0 0 4 0"/></svg>',
    sol: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.900 4.900l1.400 1.400M17.700 17.700l1.400 1.400M2 12h2M20 12h2M4.900 19.100l1.400-1.400M17.700 6.300l1.400-1.400"/></svg>',
    salir: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/></svg>',
  };
  const avisos = () => { try { return insights(analizar(S.config.periodo)).filter(a => a.c === 'bad' || a.c === 'warn').length; } catch (e) { return 0; } };

  function inyectar() {
    const t = document.getElementById('tabs'); if (!t || !on()) return;
    t.querySelectorAll('.est-top,.est-bot').forEach(x => x.remove());
    const marca = t.querySelector('.dbrand'), nombre = (S.config && S.config.nombre) || 'Mi estudio', n = avisos();
    const top = document.createElement('div'); top.className = 'est-top';
    top.innerHTML = `<button type="button" class="est-s" id="estS">${IC.lupa}<span>Buscar…</span><kbd>Ctrl K</kbd></button><button type="button" class="est-bell" id="estB" aria-label="Avisos">${IC.campana}${n ? `<i>${n}</i>` : ''}</button>`;
    if (marca) marca.after(top); else t.prepend(top);
    const bot = document.createElement('div'); bot.className = 'est-bot';
    bot.innerHTML = `<div class="est-promo" id="estP"><b>Pregúntale al asistente</b><span>Te dice cómo va tu negocio: pedidos, stock, publicidad y utilidad.</span></div>
      <div class="est-user"><div class="est-av">${esc(nombre.charAt(0).toUpperCase())}</div><div><b>${esc(nombre)}</b><small>Administrador</small></div><button type="button" class="est-i" id="estT" aria-label="Cambiar tema">${IC.sol}</button><button type="button" class="est-i" id="estO" aria-label="Cerrar sesión">${IC.salir}</button></div>`;
    t.appendChild(bot);
    document.getElementById('estS').onclick = paleta;
    document.getElementById('estB').onclick = () => { const f = document.getElementById('fab'); if (f) f.click(); };
    document.getElementById('estP').onclick = () => { const f = document.getElementById('fab'); if (f) f.click(); };
    document.getElementById('estT').onclick = () => { const b = document.getElementById('tema'); if (b) b.click(); };
    document.getElementById('estO').onclick = () => { if (window.Nube && Nube.activo) ask('¿Cerrar sesión en este dispositivo? Tus datos quedan guardados en tu cuenta.', () => Nube.salir(), 'Cerrar sesión'); else toast('No hay una sesión iniciada'); };
  }

  // Ctrl+K: salta a cualquier sección escribiendo parte de su nombre
  function paleta() {
    if (document.querySelector('.est-k')) return;
    const todas = listaMenu().grupos.flatMap(([g, its]) => its.map(([k, l]) => ({ k, l, g })));
    const nz = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
    const ov = document.createElement('div'); ov.className = 'est-k';
    ov.innerHTML = '<div class="est-kb"><input type="text" placeholder="Ir a una sección… (pedidos, inventario, meta, clases)" autocomplete="off"><div class="est-kl"></div></div>';
    document.body.appendChild(ov);
    const inp = ov.querySelector('input'), lst = ov.querySelector('.est-kl'); let sel = 0, vis = [];
    const pintar = () => { const q = nz(inp.value).trim(); vis = todas.filter(x => !q || nz(x.l + ' ' + x.g).includes(q)).slice(0, 30); sel = Math.min(sel, Math.max(vis.length - 1, 0));
      lst.innerHTML = vis.length ? vis.map((x, i) => `<a href="#${x.k}" data-i="${i}" class="${i === sel ? 'on' : ''}">${svg(x.k)}<span>${esc(x.l)}</span><small>${esc(x.g)}</small></a>`).join('') : '<p>Ninguna sección coincide.</p>'; };
    const cerrar = () => { ov.remove(); document.removeEventListener('keydown', tecla, true); };
    const ir = i => { const x = vis[i]; if (x) { cerrar(); location.hash = x.k; } };
    const tecla = e => { if (e.key === 'Escape') { e.preventDefault(); cerrar(); } else if (e.key === 'ArrowDown') { e.preventDefault(); sel = Math.min(sel + 1, vis.length - 1); pintar(); } else if (e.key === 'ArrowUp') { e.preventDefault(); sel = Math.max(sel - 1, 0); pintar(); } else if (e.key === 'Enter') { e.preventDefault(); ir(sel); } };
    document.addEventListener('keydown', tecla, true);
    ov.onclick = e => { if (e.target === ov) cerrar(); const a = e.target.closest('a[data-i]'); if (a) { e.preventDefault(); ir(+a.dataset.i); } };
    inp.oninput = () => { sel = 0; pintar(); }; pintar(); inp.focus();
  }
  addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k' && on()) { e.preventDefault(); paleta(); } });

  // el menú vuelve a dibujarse al ordenar o fijar: se vuelve a poner la parte nueva
  const pm = window.pintarMenu; window.pintarMenu = function () { pm.apply(this, arguments); inyectar(); };
  const rd = window.render; window.render = function () { rd.apply(this, arguments); const b = document.getElementById('estB'); if (b && on()) { const n = avisos(), i = b.querySelector('i'); if (n && i) i.textContent = n; else if (n) b.insertAdjacentHTML('beforeend', `<i>${n}</i>`); else if (i) i.remove(); } };
  document.addEventListener('click', ev => {
    const b = ev.target.closest('[data-skin-set]'); if (!b) return;
    const v = b.dataset.skinSet; try { localStorage.setItem('dropox.skin', v); } catch (x) {}
    if (v === 'estudio') document.documentElement.setAttribute('data-skin', 'estudio'); else document.documentElement.removeAttribute('data-skin');
    const t = document.getElementById('tabs'); if (t) t.querySelectorAll('.est-top,.est-bot').forEach(x => x.remove());
    inyectar(); render(); toast(v === 'estudio' ? 'Diseño Estudio activado' : 'Diseño clásico activado');
  });
  inyectar();
})();
