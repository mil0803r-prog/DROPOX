'use strict';
/* DROPOX — Inventario: productos, stock y movimientos conectados a Pedidos, Dashboard y alertas.
   Regla de stock (se calcula siempre desde tus pedidos, nada se descuenta dos veces):
   · Stock físico  = entradas − salidas/mermas − unidades de pedidos que ya salieron (En ruta, En agencia, Entregado).
   · Reservado     = unidades de pedidos que aún no salieron (Pendiente y los estados de tus tableros).
   · Disponible    = físico − reservado.   · Devuelto y Cancelado no descuentan: la unidad vuelve a estar disponible. */
(() => {
  const SALIDOS = new Set(['enruta', 'enagencia', 'entregado']);
  const nz = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim();
  const I = () => { const v = (S.inv = S.inv || {}); v.prods = v.prods || []; v.movs = v.movs || []; v.cob = v.cob || 30; return v; };
  const nombres = p => [p.nombre, ...String(p.alias || '').split(',')].map(nz).filter(x => x.length >= 2);

  // ¿a qué producto del inventario pertenece un pedido?
  function prodDe(ped) {
    const v = I(); if (ped.invId) { const x = v.prods.find(p => p.id === ped.invId); if (x) return x; }
    const n = nz(ped.producto); if (!n) return null;
    let m = v.prods.find(p => nombres(p).includes(n)); if (m) return m;
    return v.prods.find(p => nombres(p).some(x => x.length >= 5 && (n.includes(x) || (n.length >= 5 && x.includes(n))))) || null;
  }
  const hace = d => { const x = new Date(); x.setDate(x.getDate() - d); return iso(x); };

  function calc(p) {
    const v = I(), movs = v.movs.filter(m => m.p === p.id), man = movs.reduce((s, m) => s + num(m.c), 0);
    let desp = 0, res = 0, vend = 0;
    const d14 = hace(13);
    S.pedidos.forEach(x => {
      if (prodDe(x) !== p) return; const c = num(x.cantidad) || 1;
      if (SALIDOS.has(x.estado)) desp += c; else if (x.estado !== 'cancelado' && x.estado !== 'devuelto') res += c;
      if (x.estado !== 'cancelado' && x.fecha >= d14) vend += c;
    });
    const fisico = man - desp, disp = fisico - res, porDia = vend / 14, dias = porDia > 0 && disp > 0 ? disp / porDia : null;
    const min = num(p.minimo), est = disp <= 0 ? 'agotado' : disp <= min ? 'bajo' : 'ok';
    return { man, desp, res, fisico, disp, vend, porDia, dias, est, min };
  }
  const todos = () => I().prods.map(p => ({ p, c: calc(p) }));
  const sinEnlazar = () => S.pedidos.filter(x => x.estado !== 'cancelado' && !prodDe(x));
  const EST = { agotado: ['Agotado', '#ef4444'], bajo: ['Stock bajo', '#f59e0b'], ok: ['OK', '#10b981'] };
  const bdg = e => `<span class="iv-b" style="--c:${EST[e][1]}">${EST[e][0]}</span>`;
  const n1 = x => (Math.round(x * 10) / 10).toLocaleString('es-PE');
  const fcorta = f => (f ? new Date(f + 'T12:00:00').toLocaleDateString('es-PE', { day: 'numeric', month: 'short' }) : '');

  // ── Conexión con Pedidos ──
  // completa precio y costo desde el inventario cuando el pedido no los trae
  function completar(v) { const p = prodDe(v); if (!p) return v; const o = { ...v }; if (!num(o.precio) && num(p.precio)) o.precio = p.precio; if (!num(o.costo) && num(p.costo)) o.costo = p.costo; return o; }
  function avisar(ped) {
    const p = prodDe(ped); if (!p) { toast('Ese producto no está en Inventario (puedes crearlo allá)'); return; }
    const c = calc(p); if (c.disp < 0) toast(`⚠ Stock insuficiente de «${p.nombre}»: faltan ${n1(-c.disp)} unidades`); else if (c.est === 'bajo') toast(`Quedan ${n1(c.disp)} de «${p.nombre}» (stock bajo)`);
  }
  function badge(ped) {
    if (ped.estado === 'cancelado' || ped.estado === 'devuelto' || SALIDOS.has(ped.estado)) return '';
    const p = prodDe(ped); if (!p) return '';
    const c = calc(p); return c.disp < 0 ? ' <span class="iv-b" style="--c:#ef4444" title="No alcanza el stock">⚠ sin stock</span>' : '';
  }
  const nombresInv = () => I().prods.map(p => p.nombre);
  function resumen() { const L = todos(); return { n: L.length, bajos: L.filter(x => x.c.est === 'bajo').length, agot: L.filter(x => x.c.est === 'agotado').length, valor: L.reduce((s, x) => s + Math.max(x.c.fisico, 0) * num(x.p.costo), 0), sin: sinEnlazar().length }; }
  function alertas() {
    const out = [], L = todos(); if (!L.length) return out;
    const ag = L.filter(x => x.c.est === 'agotado'), bj = L.filter(x => x.c.est === 'bajo'), sn = sinEnlazar().length;
    if (ag.length) out.push({ c: 'bad', t: `${ag.length} producto${ag.length > 1 ? 's' : ''} agotado${ag.length > 1 ? 's' : ''}`, d: ag.slice(0, 4).map(x => x.p.nombre).join(', ') + '. Repón antes de seguir con la pauta.' });
    if (bj.length) out.push({ c: 'warn', t: `${bj.length} producto${bj.length > 1 ? 's' : ''} con stock bajo`, d: bj.slice(0, 4).map(x => `${x.p.nombre} (${n1(x.c.disp)})`).join(', ') });
    if (sn) out.push({ c: 'info', t: `${sn} pedido${sn > 1 ? 's' : ''} sin producto en Inventario`, d: 'Enlázalos o crea el producto en Inventario para que descuenten stock.' });
    return out;
  }

  // ── Pantalla ──
  let tab = 'prod', q = '', fe = '';
  const campoProd = nuevo => [{ k: 'nombre', l: 'Producto', req: 1, full: 1 }, { k: 'sku', l: 'SKU / código' }, { k: 'prov', l: 'Proveedor' },
    { k: 'costo', l: 'Costo unitario (S/)', t: 'number' }, { k: 'precio', l: 'Precio de venta (S/)', t: 'number' },
    { k: 'minimo', l: 'Avisar cuando queden (unidades)', t: 'number', def: 5 }, ...(nuevo ? [{ k: 'stock', l: 'Stock inicial (unidades)', t: 'number', def: 0 }] : []),
    { k: 'alias', l: 'Otros nombres con que aparece en tus pedidos (separados por coma)', full: 1 }, { k: 'nota', l: 'Nota', full: 1 }];
  const campoMov = () => [{ k: 't', l: 'Tipo', t: 'select', opts: { entrada: '➕ Entrada (compra / reposición)', salida: '➖ Salida manual', merma: '🗑 Merma (dañado, perdido o devuelto en mal estado)' }, def: 'entrada', full: 1 },
    { k: 'c', l: 'Cantidad', t: 'number', def: 1, req: 1 }, { k: 'fecha', l: 'Fecha', t: 'date', def: hoy(), req: 1 },
    { k: 'costo', l: 'Costo unitario de esta compra (opcional)', t: 'number', full: 1 }, { k: 'nota', l: 'Nota (proveedor, factura…)', full: 1 }];
  const addMov = (id, t, c, fecha, nota) => { const x = Math.abs(num(c)); if (!x) return; I().movs.push({ id: uid(), p: id, fecha: fecha || hoy(), t, c: t === 'entrada' || t === 'ajuste' ? (t === 'ajuste' ? num(c) : x) : -x, nota: nota || '' }); };

  function filas() {
    let L = todos().filter(({ p }) => !q || nz(p.nombre + ' ' + p.sku + ' ' + p.prov + ' ' + p.alias).includes(nz(q)));
    if (fe) L = L.filter(x => x.c.est === fe);
    return L.sort((a, b) => ({ agotado: 0, bajo: 1, ok: 2 }[a.c.est] - { agotado: 0, bajo: 1, ok: 2 }[b.c.est]) || a.p.nombre.localeCompare(b.p.nombre));
  }
  const tile = (l, v, sub, tn) => `<div class="t tn-${tn}"><small>${l}</small><b>${v}</b><em>${sub}</em></div>`;

  function prodHtml() {
    const R = resumen(), L = filas(), sn = sinEnlazar();
    const valorVenta = todos().reduce((s, x) => s + Math.max(x.c.fisico, 0) * num(x.p.precio), 0), unid = todos().reduce((s, x) => s + Math.max(x.c.fisico, 0), 0), resv = todos().reduce((s, x) => s + x.c.res, 0);
    const nombresSn = [...new Set(sn.map(x => x.producto))];
    return `<div class="tiles">
      ${tile('Productos', R.n, `${n1(unid)} unidades en stock`, 'azul')}
      ${tile('Valor a costo', fmt(R.valor), 'lo que tienes invertido', 'morado')}
      ${tile('Valor a precio', fmt(valorVenta), `utilidad bruta ${fmt(valorVenta - R.valor)}`, 'verde')}
      ${tile('Reservado', n1(resv), 'en pedidos por despachar', 'turq')}
      ${tile('Stock bajo', R.bajos, 'por reponer pronto', R.bajos ? 'ambar' : 'gris')}
      ${tile('Agotados', R.agot, 'no alcanzan para nuevos pedidos', R.agot ? 'rojo' : 'gris')}</div>
    ${sn.length ? `<div class="card iv-sin"><b>⚠ ${sn.length} pedido${sn.length > 1 ? 's' : ''} no están enlazados a un producto del inventario</b><p class="sub">${nombresSn.slice(0, 6).map(esc).join(' · ')}${nombresSn.length > 6 ? ' …' : ''}</p><button class="btn btn-pri btn-sm" id="iv-crear">Crear productos desde mis pedidos</button></div>` : ''}
    <div class="card card-row" style="gap:8px;flex-wrap:wrap"><input class="search" id="iv-q" type="search" placeholder="Buscar producto, SKU o proveedor…" value="${esc(q)}" style="flex:1;min-width:180px">
      <div class="seg" id="iv-f">${[['', 'Todos'], ['agotado', 'Agotados'], ['bajo', 'Stock bajo'], ['ok', 'OK']].map(([k, l]) => `<button data-f="${k}" class="${fe === k ? 'on' : ''}">${l}</button>`).join('')}</div>
      <button class="btn btn-sm" id="iv-csv">⬇ Exportar</button></div>
    ${L.length ? `<div class="card tw"><table class="iv-t"><thead><tr><th>Producto</th><th class="num">Físico</th><th class="num">Reservado</th><th class="num">Disponible</th><th class="num">Mínimo</th><th class="num">Vende/día</th><th class="num">Alcanza</th><th class="num">Valor</th><th>Estado</th><th></th></tr></thead><tbody>
      ${L.map(({ p, c }) => `<tr><td><b>${esc(p.nombre)}</b><br><small>${esc([p.sku, p.prov].filter(Boolean).join(' · '))}</small></td><td class="num">${n1(c.fisico)}</td><td class="num">${n1(c.res)}</td><td class="num"><b class="${c.disp <= 0 ? 'neg' : ''}">${n1(c.disp)}</b></td><td class="num">${n1(c.min)}</td><td class="num">${c.porDia ? n1(c.porDia) : '—'}</td><td class="num">${c.dias === null ? '—' : Math.round(c.dias) + ' días'}</td><td class="num">${fmt(Math.max(c.fisico, 0) * num(p.costo))}</td><td>${bdg(c.est)}</td>
        <td class="iv-ac"><button class="btn btn-sm btn-pri" data-in="${p.id}">+ Entrada</button><button class="btn btn-sm" data-mv="${p.id}">Salida</button><button class="btn btn-sm" data-aj="${p.id}">Contar</button><button class="btn btn-sm" data-h="${p.id}">Historial</button><button class="btn btn-sm" data-e="${p.id}">Editar</button><button class="btn btn-sm" data-d="${p.id}">Quitar</button></td></tr>`).join('')}</tbody></table></div>`
      : `<div class="empty">${I().prods.length ? 'Ningún producto coincide con el filtro.' : 'Aún no hay productos. Toca «+ Producto», o «Crear productos desde mis pedidos» si ya tienes pedidos.'}</div>`}
    <p class="note">Cómo cuenta el stock: <b>Físico</b> = entradas − salidas − pedidos que ya salieron (En ruta, En agencia, Entregado). <b>Reservado</b> = pedidos por despachar. <b>Disponible</b> = físico − reservado. Los devueltos y cancelados vuelven solos al stock.</p>`;
  }

  function movsHtml() {
    const nom = id => (I().prods.find(p => p.id === id) || {}).nombre || '(producto eliminado)';
    const A = I().movs.map(m => ({ f: m.fecha, t: m.t, c: m.c, n: nom(m.p), nota: m.nota, auto: false }));
    S.pedidos.forEach(x => { const p = prodDe(x); if (!p || x.estado === 'cancelado') return; const c = num(x.cantidad) || 1; if (SALIDOS.has(x.estado)) A.push({ f: x.fecha, t: 'pedido', c: -c, n: p.nombre, nota: `Pedido de ${x.cliente || 'cliente'} · ${ESTADOS[x.estado] || x.estado}`, auto: true }); else if (x.estado !== 'devuelto') A.push({ f: x.fecha, t: 'reserva', c: -c, n: p.nombre, nota: `Pedido de ${x.cliente || 'cliente'} · ${ESTADOS[x.estado] || x.estado}`, auto: true }); });
    A.sort((a, b) => String(b.f).localeCompare(String(a.f)));
    const ET = { entrada: '➕ Entrada', salida: '➖ Salida', merma: '🗑 Merma', ajuste: '✏ Conteo', pedido: '📦 Pedido (salió)', reserva: '⏳ Pedido (reservado)' };
    return A.length ? `<div class="card tw"><table class="iv-t"><thead><tr><th>Fecha</th><th>Movimiento</th><th>Producto</th><th class="num">Cantidad</th><th>Detalle</th></tr></thead><tbody>${A.slice(0, 300).map(m => `<tr class="${m.auto ? 'iv-auto' : ''}"><td>${esc(fcorta(m.f))}</td><td>${ET[m.t] || m.t}</td><td>${esc(m.n)}</td><td class="num"><b class="${m.c < 0 ? 'neg' : 'pos'}">${m.c > 0 ? '+' : ''}${n1(m.c)}</b></td><td>${esc(m.nota || '')}${m.auto ? ' <small>(automático desde Pedidos)</small>' : ''}</td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">Aún no hay movimientos.</div>';
  }

  function reponerHtml() {
    const v = I(), cob = num(v.cob) || 30;
    const S2 = todos().map(({ p, c }) => ({ p, c, sug: Math.max(0, Math.ceil(c.porDia * cob - c.disp)) })).filter(x => x.sug > 0 || x.c.est !== 'ok').sort((a, b) => b.sug - a.sug);
    const total = S2.reduce((s, x) => s + x.sug * num(x.p.costo), 0);
    return `<div class="card card-row" style="gap:10px;flex-wrap:wrap"><label style="display:flex;gap:8px;align-items:center">Cubrir <input id="iv-cob" type="number" min="1" value="${cob}" style="width:80px"> días de venta</label><span class="sub" style="flex:1">Se calcula con lo que vendiste los últimos 14 días.</span>${S2.length ? '<button class="btn btn-pri btn-sm" id="iv-copy">📋 Copiar lista de compra</button>' : ''}</div>
    ${S2.length ? `<div class="card tw"><table class="iv-t"><thead><tr><th>Producto</th><th class="num">Disponible</th><th class="num">Vende/día</th><th class="num">Comprar</th><th class="num">Costo estimado</th><th>Proveedor</th></tr></thead><tbody>${S2.map(x => `<tr><td><b>${esc(x.p.nombre)}</b> ${bdg(x.c.est)}</td><td class="num">${n1(x.c.disp)}</td><td class="num">${x.c.porDia ? n1(x.c.porDia) : '—'}</td><td class="num"><b>${x.sug}</b></td><td class="num">${fmt(x.sug * num(x.p.costo))}</td><td>${esc(x.p.prov || '')}</td></tr>`).join('')}<tr><td colspan="4"><b>Total estimado</b></td><td class="num"><b>${fmt(total)}</b></td><td></td></tr></tbody></table></div>` : '<div class="empty">Todo bien: no necesitas reponer nada por ahora.</div>'}`;
  }

  function vista(el) {
    const tabs = { prod: 'Productos', mov: 'Movimientos', rep: 'Reponer' };
    el.innerHTML = `${secH('inventario', 'Inventario', 'Stock conectado a tus pedidos', '<button class="btn btn-pri" id="iv-nuevo" style="white-space:nowrap">+ Producto</button>')}
    <div class="chips" id="iv-t">${Object.entries(tabs).map(([k, l]) => `<button class="chip ${tab === k ? 'on' : ''}" data-t="${k}">${l}</button>`).join('')}</div>
    ${{ prod: prodHtml, mov: movsHtml, rep: reponerHtml }[tab]()}`;
    const v = I(), P = id => v.prods.find(p => p.id === id);
    el.querySelectorAll('#iv-t [data-t]').forEach(b => b.onclick = () => { tab = b.dataset.t; render(); });
    $('#iv-nuevo').onclick = () => openForm('Nuevo producto', campoProd(true), {}, f => { const id = uid(); v.prods.push({ id, nombre: f.nombre.trim(), sku: f.sku, prov: f.prov, costo: num(f.costo), precio: num(f.precio), minimo: num(f.minimo), alias: f.alias, nota: f.nota }); if (num(f.stock)) addMov(id, 'entrada', f.stock, hoy(), 'Stock inicial'); });
    const qq = $('#iv-q'); if (qq) { qq.oninput = () => { q = qq.value; const pos = qq.selectionStart; render(); const n = $('#iv-q'); if (n) { n.focus(); n.setSelectionRange(pos, pos); } }; }
    el.querySelectorAll('#iv-f [data-f]').forEach(b => b.onclick = () => { fe = b.dataset.f; render(); });
    const cr = $('#iv-crear'); if (cr) cr.onclick = () => {
      const g = {}; sinEnlazar().forEach(x => { const k = nz(x.producto); if (!k) return; const o = g[k] || (g[k] = { nombre: String(x.producto).trim(), precio: 0, costo: 0 }); if (num(x.precio)) o.precio = num(x.precio); if (num(x.costo)) o.costo = num(x.costo); });
      Object.values(g).forEach(o => v.prods.push({ id: uid(), nombre: o.nombre, sku: '', prov: '', costo: o.costo, precio: o.precio, minimo: 5, alias: '', nota: '' }));
      Store.save(); toast(`Creé ${Object.keys(g).length} producto${Object.keys(g).length === 1 ? '' : 's'}. Registra su stock con «+ Entrada».`); render();
    };
    el.querySelectorAll('[data-in]').forEach(b => b.onclick = () => { const p = P(b.dataset.in); openForm('Entrada de ' + p.nombre, campoMov().filter(f => f.k !== 't'), { c: 1, fecha: hoy() }, f => { addMov(p.id, 'entrada', f.c, f.fecha, f.nota); if (num(f.costo)) p.costo = num(f.costo); }); });
    el.querySelectorAll('[data-mv]').forEach(b => b.onclick = () => { const p = P(b.dataset.mv); openForm('Salida de ' + p.nombre, campoMov().map(f => (f.k === 't' ? { ...f, def: 'salida' } : f)), { t: 'salida', c: 1, fecha: hoy() }, f => addMov(p.id, f.t, f.c, f.fecha, f.nota)); });
    el.querySelectorAll('[data-aj]').forEach(b => b.onclick = () => { const p = P(b.dataset.aj), c = calc(p); openForm('Contar stock de ' + p.nombre, [{ k: 'real', l: `Unidades que hay realmente en tu almacén (el sistema calcula ${n1(c.fisico)})`, t: 'number', req: 1, full: 1, def: c.fisico }, { k: 'nota', l: 'Nota', full: 1 }], { real: c.fisico }, f => { const d = num(f.real) - c.fisico; if (d) addMov(p.id, 'ajuste', d, hoy(), f.nota || 'Conteo de inventario'); }); });
    el.querySelectorAll('[data-e]').forEach(b => b.onclick = () => { const p = P(b.dataset.e); openForm('Editar producto', campoProd(false), p, f => Object.assign(p, { nombre: f.nombre.trim(), sku: f.sku, prov: f.prov, costo: num(f.costo), precio: num(f.precio), minimo: num(f.minimo), alias: f.alias, nota: f.nota })); });
    el.querySelectorAll('[data-d]').forEach(b => b.onclick = () => confirmDel('¿Quitar este producto y sus movimientos manuales? Tus pedidos no se borran.', () => { v.prods = v.prods.filter(p => p.id !== b.dataset.d); v.movs = v.movs.filter(m => m.p !== b.dataset.d); }));
    el.querySelectorAll('[data-h]').forEach(b => b.onclick = () => { const p = P(b.dataset.h), c = calc(p), M = v.movs.filter(m => m.p === p.id).sort((a, b) => b.fecha.localeCompare(a.fecha));
      openInfo(`<h2>${esc(p.nombre)}</h2><p class="sub">Físico ${n1(c.fisico)} · reservado ${n1(c.res)} · disponible <b>${n1(c.disp)}</b></p><p class="sub">Salieron en pedidos: ${n1(c.desp)} unidades</p>${M.length ? `<div class="list">${M.map(m => `<div class="it"><div class="it-h"><b>${esc(fcorta(m.fecha))} · ${{ entrada: 'Entrada', salida: 'Salida', merma: 'Merma', ajuste: 'Conteo' }[m.t] || m.t}</b><b class="${m.c < 0 ? 'neg' : 'pos'}">${m.c > 0 ? '+' : ''}${n1(m.c)}</b></div>${m.nota ? `<div class="it-s">${esc(m.nota)}</div>` : ''}</div>`).join('')}</div>` : '<div class="empty">Sin movimientos manuales todavía.</div>'}`); });
    const cs = $('#iv-csv'); if (cs) cs.onclick = () => {
      const rows = [['Producto', 'SKU', 'Proveedor', 'Costo', 'Precio', 'Físico', 'Reservado', 'Disponible', 'Mínimo', 'Estado'], ...todos().map(({ p, c }) => [p.nombre, p.sku, p.prov, num(p.costo), num(p.precio), c.fisico, c.res, c.disp, c.min, EST[c.est][0]])];
      const csv = '﻿' + rows.map(r => r.map(x => '"' + String(x ?? '').replace(/"/g, '""') + '"').join(',')).join('\n'), a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })); a.download = 'inventario-' + hoy() + '.csv'; a.click();
    };
    const cb = $('#iv-cob'); if (cb) cb.onchange = () => { v.cob = Math.max(1, num(cb.value)); Store.save(); render(); };
    const cp = $('#iv-copy'); if (cp) cp.onclick = () => { const cob = num(v.cob) || 30; const t = todos().map(({ p, c }) => ({ p, sug: Math.max(0, Math.ceil(c.porDia * cob - c.disp)) })).filter(x => x.sug > 0).map(x => `• ${x.p.nombre}: ${x.sug} unidades${x.p.prov ? ' (' + x.p.prov + ')' : ''}`).join('\n'); navigator.clipboard && navigator.clipboard.writeText('Lista de compra (' + cob + ' días):\n' + t).then(() => toast('Lista copiada'), () => toast('No se pudo copiar')); };
  }

  window.Inventario = { vista, completar, avisar, badge, nombresInv, resumen, alertas, prodDe };
  if ((location.hash || '').slice(1) === 'inventario') render();
})();
