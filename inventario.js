'use strict';
/* DROPOX — Inventario: productos, stock y movimientos conectados a Pedidos, Dashboard y alertas.
   Regla de stock (se calcula siempre desde tus pedidos, nada se descuenta dos veces):
   · Stock físico  = entradas − salidas/mermas − unidades de pedidos que ya salieron (En ruta, En agencia, Entregado).
   · Reservado     = unidades de pedidos que aún no salieron (Pendiente y los estados de tus tableros).
   · Disponible    = físico − reservado.   · Devuelto y Cancelado no descuentan: la unidad vuelve a estar disponible. */
(() => {
  const SALIDOS = new Set(['enruta', 'enagencia', 'entregado']);
  const nz = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim();
  const SEMILLA = () => [
    { id: 'c_joy', nombre: 'Joyería', attrs: [{ n: 'Color', o: ['Dorado', 'Plateado', 'Rosa dorado', 'Negro'] }, { n: 'Material', o: [] }] },
    { id: 'c_ropa', nombre: 'Ropa', attrs: [{ n: 'Talla', o: ['S', 'M', 'L', 'XL'] }, { n: 'Color', o: [] }] },
    { id: 'c_bell', nombre: 'Belleza', attrs: [{ n: 'Tono', o: [] }] },
    { id: 'c_hog', nombre: 'Hogar y cocina', attrs: [] }];
  const I = () => { const v = (S.inv = S.inv || {}); v.prods = v.prods || []; v.movs = v.movs || []; v.cob = v.cob || 30; if (!Array.isArray(v.cats)) v.cats = SEMILLA(); return v; };
  const catDe = p => I().cats.find(c => c.id === p.cat) || null;
  const attrsVar = c => (c ? c.attrs.filter(a => a.o && a.o.length) : []);   // atributos con opciones: generan variantes (cada color, talla…)
  const attrsTxt = c => (c ? c.attrs.filter(a => !(a.o && a.o.length)) : []); // atributos libres: un dato por producto
  const combos = c => attrsVar(c).reduce((acc, a) => acc.flatMap(x => a.o.map(o => x.concat(o))), [[]]).filter(x => x.length).map(x => x.join(' / '));
  const matchVar = (txt, vr) => { const t = nz(txt); if (!t) return false; const l = nz(vr.label); return t === l || l.split(' / ').every(x => t.includes(x)); };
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
    let desp = 0, res = 0, vend = 0, ruta = 0, agen = 0, entr = 0;
    const d14 = hace(13), vs = p.vars || [], pv = {}; vs.forEach(x => { pv[x.id] = { man: movs.filter(m => m.v === x.id).reduce((a, m) => a + num(m.c), 0), desp: 0, res: 0 }; }); pv.sin = { man: movs.filter(m => !m.v || !vs.some(x => x.id === m.v)).reduce((a, m) => a + num(m.c), 0), desp: 0, res: 0 };
    S.pedidos.forEach(x => {
      if (prodDe(x) !== p) return; const c = num(x.cantidad) || 1;
      // un pedido puede traer dos colores («Rojo + Negro»): la cantidad se reparte entre ellos (con 2 unidades, 1 de cada color)
      const ps = String(x.variante || '').split('+').map(t => t.trim()).filter(Boolean), reparto = (ps.length > 1 ? ps : [x.variante]).map((t, i, a) => { const vr = vs.find(z => matchVar(t, z)); return [pv[vr ? vr.id : 'sin'], a.length > 1 ? Math.floor(c / a.length) + (i < c % a.length ? 1 : 0) : c]; });
      if (SALIDOS.has(x.estado)) { desp += c; reparto.forEach(([b, n]) => { b.desp += n; }); if (x.estado === 'enruta') ruta += c; else if (x.estado === 'enagencia') agen += c; else entr += c; } else if (x.estado !== 'cancelado' && x.estado !== 'devuelto') { res += c; reparto.forEach(([b, n]) => { b.res += n; }); }
      if (x.estado !== 'cancelado' && x.fecha >= d14) vend += c;
    });
    Object.values(pv).forEach(b => { b.fisico = b.man - b.desp; b.disp = b.fisico - b.res; });
    const fisico = man - desp, disp = fisico - res, porDia = vend / 14, dias = porDia > 0 && disp > 0 ? disp / porDia : null;
    const min = num(p.minimo), est = disp <= 0 ? 'agotado' : disp <= min ? 'bajo' : 'ok';
    return { man, desp, ruta, agen, entr, res, fisico, disp, vend, porDia, dias, est, min, pv };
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
  let tab = 'prod', q = '', fe = '', fc = '';
  const campoProd = nuevo => [{ k: 'nombre', l: 'Producto', req: 1, full: 1 }, { k: 'sku', l: 'SKU / código' }, { k: 'prov', l: 'Proveedor' },
    { k: 'costo', l: 'Costo unitario (S/)', t: 'number' }, { k: 'precio', l: 'Precio de venta (S/)', t: 'number' },
    { k: 'minimo', l: 'Avisar cuando queden (unidades)', t: 'number', def: 5 }, ...(nuevo ? [{ k: 'stock', l: 'Stock inicial (unidades)', t: 'number', def: 0 }] : []),
    { k: 'alias', l: 'Otros nombres con que aparece en tus pedidos (separados por coma)', full: 1 }, { k: 'nota', l: 'Nota', full: 1 }];
  const campoMov = () => [{ k: 't', l: 'Tipo', t: 'select', opts: { entrada: '➕ Entrada (compra / reposición)', salida: '➖ Salida manual', merma: '🗑 Merma (dañado, perdido o devuelto en mal estado)' }, def: 'entrada', full: 1 },
    { k: 'c', l: 'Cantidad', t: 'number', def: 1, req: 1 }, { k: 'fecha', l: 'Fecha', t: 'date', def: hoy(), req: 1 },
    { k: 'costo', l: 'Costo unitario de esta compra (opcional)', t: 'number', full: 1 }, { k: 'nota', l: 'Nota (proveedor, factura…)', full: 1 }];
  const addMov = (id, t, c, fecha, nota, vid) => { const x = Math.abs(num(c)); if (!x) return; I().movs.push({ id: uid(), p: id, v: vid || '', fecha: fecha || hoy(), t, c: t === 'entrada' || t === 'ajuste' ? (t === 'ajuste' ? num(c) : x) : -x, nota: nota || '' }); };
  const campoMovP = p => (campoMov().flatMap(f => (f.k === 'c' && (p.vars || []).length ? [{ k: 'v', l: 'Variante (color, talla…)', t: 'select', opts: Object.fromEntries(p.vars.map(x => [x.id, x.label])), full: 1 }, f] : [f])));
  const nomVar = (p, vid) => ((p.vars || []).find(x => x.id === vid) || {}).label || '';

  function filas() {
    let L = todos().filter(({ p }) => !q || nz(p.nombre + ' ' + p.sku + ' ' + p.prov + ' ' + p.alias).includes(nz(q)));
    if (fe) L = L.filter(x => x.c.est === fe);
    if (fc) L = L.filter(x => (fc === '_' ? !x.p.cat : x.p.cat === fc));
    return L.sort((a, b) => ({ agotado: 0, bajo: 1, ok: 2 }[a.c.est] - { agotado: 0, bajo: 1, ok: 2 }[b.c.est]) || a.p.nombre.localeCompare(b.p.nombre));
  }
  const tile = (l, v, sub, tn) => `<div class="t tn-${tn}"><small>${l}</small><b>${v}</b><em>${sub}</em></div>`;

  function prodHtml() {
    const R = resumen(), L = filas(), sn = sinEnlazar();
    const valorVenta = todos().reduce((s, x) => s + Math.max(x.c.fisico, 0) * num(x.p.precio), 0), unid = todos().reduce((s, x) => s + Math.max(x.c.fisico, 0), 0), resv = todos().reduce((s, x) => s + x.c.res, 0), enRuta = todos().reduce((s, x) => s + x.c.ruta, 0), enAgen = todos().reduce((s, x) => s + x.c.agen, 0), entregU = todos().reduce((s, x) => s + x.c.entr, 0), nRuta = S.pedidos.filter(x => x.estado === 'enruta').length, nAgen = S.pedidos.filter(x => x.estado === 'enagencia').length;
    const nombresSn = [...new Set(sn.map(x => x.producto))];
    return `<div class="tiles">
      ${tile('Productos', R.n, `${n1(unid)} unidades en stock`, 'azul')}
      ${tile('Valor a costo', fmt(R.valor), 'lo que tienes invertido', 'morado')}
      ${tile('Valor a precio', fmt(valorVenta), `utilidad bruta ${fmt(valorVenta - R.valor)}`, 'verde')}
      ${tile('Reservado', n1(resv), 'en pedidos por despachar', 'turq')}
      ${tile('Despachados (en ruta)', n1(enRuta), `${nRuta} pedido${nRuta === 1 ? '' : 's'} ya salieron`, enRuta ? 'azul' : 'gris')}
      ${tile('En agencia', n1(enAgen), `${nAgen} pedido${nAgen === 1 ? '' : 's'} esperando al cliente`, enAgen ? 'ambar' : 'gris')}
      ${tile('Entregados', n1(entregU), 'unidades ya entregadas', entregU ? 'verde' : 'gris')}
      ${tile('Stock bajo', R.bajos, 'por reponer pronto', R.bajos ? 'ambar' : 'gris')}
      ${tile('Agotados', R.agot, 'no alcanzan para nuevos pedidos', R.agot ? 'rojo' : 'gris')}</div>
    ${sn.length ? `<div class="card iv-sin"><b>⚠ ${sn.length} pedido${sn.length > 1 ? 's' : ''} no están enlazados a un producto del inventario</b><p class="sub">${nombresSn.slice(0, 6).map(esc).join(' · ')}${nombresSn.length > 6 ? ' …' : ''}</p><button class="btn btn-pri btn-sm" id="iv-crear">Crear productos desde mis pedidos</button></div>` : ''}
    <div class="card card-row" style="gap:8px;flex-wrap:wrap"><input class="search" id="iv-q" type="search" placeholder="Buscar producto, SKU o proveedor…" value="${esc(q)}" style="flex:1;min-width:180px">
      <div class="seg" id="iv-f">${[['', 'Todos'], ['agotado', 'Agotados'], ['bajo', 'Stock bajo'], ['ok', 'OK']].map(([k, l]) => `<button data-f="${k}" class="${fe === k ? 'on' : ''}">${l}</button>`).join('')}</div>
      <button class="btn btn-sm" id="iv-csv">⬇ Exportar</button></div>
    ${I().cats.length ? `<div class="chips" id="iv-c"><button class="chip ${fc === '' ? 'on' : ''}" data-c="">Todas las categorías</button>${I().cats.map(c => `<button class="chip ${fc === c.id ? 'on' : ''}" data-c="${c.id}">${esc(c.nombre)}<i>${I().prods.filter(p => p.cat === c.id).length}</i></button>`).join('')}</div>` : ''}
    ${L.length ? `<div class="card tw"><table class="iv-t"><thead><tr><th>Producto</th><th class="num">Físico</th><th class="num">Reservado</th><th class="num">En ruta</th><th class="num">En agencia</th><th class="num">Disponible</th><th class="num">Mínimo</th><th class="num">Vende/día</th><th class="num">Alcanza</th><th class="num">Valor</th><th>Estado</th><th></th></tr></thead><tbody>
      ${L.map(({ p, c }) => `<tr><td><b>${esc(p.nombre)}</b> ${catDe(p) ? `<span class="iv-cat">${esc(catDe(p).nombre)}</span>` : ''}<br><small>${esc([p.sku, p.prov].filter(Boolean).join(' · '))}</small>${(p.vars || []).length ? `<div class="iv-vs">${p.vars.map(x => { const b = c.pv[x.id]; return `<span class="iv-v ${b.disp <= 0 ? 'cero' : ''}">${esc(x.label)}: <b>${n1(b.disp)}</b></span>`; }).join('')}${(c.pv.sin.man || c.pv.sin.res || c.pv.sin.desp) ? `<span class="iv-v" title="Pedidos o movimientos sin variante">Sin variante: <b>${n1(c.pv.sin.disp)}</b></span>` : ''}</div>` : ''}${Object.entries(p.av || {}).filter(([, x]) => x).length ? `<div class="iv-av">${Object.entries(p.av).filter(([, x]) => x).map(([k, x]) => esc(k + ': ' + x)).join(' · ')}</div>` : ''}</td><td class="num">${n1(c.fisico)}</td><td class="num">${n1(c.res)}</td><td class="num">${c.ruta ? n1(c.ruta) : '—'}</td><td class="num">${c.agen ? n1(c.agen) : '—'}</td><td class="num"><b class="${c.disp <= 0 ? 'neg' : ''}">${n1(c.disp)}</b></td><td class="num">${n1(c.min)}</td><td class="num">${c.porDia ? n1(c.porDia) : '—'}</td><td class="num">${c.dias === null ? '—' : Math.round(c.dias) + ' días'}</td><td class="num">${fmt(Math.max(c.fisico, 0) * num(p.costo))}</td><td>${bdg(c.est)}</td>
        <td class="iv-ac"><button class="btn btn-sm btn-pri" data-in="${p.id}">+ Entrada</button><button class="btn btn-sm" data-mv="${p.id}">Salida</button><button class="btn btn-sm" data-aj="${p.id}">Contar</button><button class="btn btn-sm" data-h="${p.id}">Historial</button><button class="btn btn-sm" data-e="${p.id}">Editar</button><button class="btn btn-sm" data-d="${p.id}">Quitar</button></td></tr>`).join('')}</tbody></table></div>`
      : `<div class="empty">${I().prods.length ? 'Ningún producto coincide con el filtro.' : 'Aún no hay productos. Toca «+ Producto», o «Crear productos desde mis pedidos» si ya tienes pedidos.'}</div>`}
    <p class="note">Cómo cuenta el stock: <b>Físico</b> = entradas − salidas − pedidos que ya salieron (En ruta, En agencia, Entregado). <b>Reservado</b> = pedidos por despachar. <b>En ruta</b> y <b>En agencia</b> = unidades de pedidos que ya salieron y todavía no se entregan (ya no están en tu almacén). <b>Disponible</b> = físico − reservado. Los devueltos y cancelados vuelven solos al stock.</p>`;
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

  const attrsTxtDe = c => c.attrs.map(a => (a.o && a.o.length ? `${a.n}: ${a.o.join(', ')}` : a.n)).join('\n');
  const parseAttrs = t => String(t || '').split('\n').map(l => l.trim()).filter(Boolean).map(l => { const i = l.indexOf(':'); return i < 0 ? { n: l, o: [] } : { n: l.slice(0, i).trim(), o: l.slice(i + 1).split(',').map(x => x.trim()).filter(Boolean) }; }).filter(a => a.n);
  function catsHtml() {
    const C = I().cats;
    return `<div class="card"><p class="sub">Cada categoría define los espacios que salen al crear un producto. Un atributo con opciones (por ejemplo <b>Color: Dorado, Plateado</b>) crea una variante con su propio stock por cada opción. Un atributo sin opciones (por ejemplo <b>Material</b>) es solo un dato del producto.</p><button class="btn btn-pri btn-sm" id="iv-ncat">+ Categoría</button></div>
    ${C.length ? C.map(c => `<div class="card"><div class="it-h"><b>${esc(c.nombre)}</b><span>${I().prods.filter(p => p.cat === c.id).length} producto(s)</span></div>${c.attrs.length ? `<div class="iv-vs">${c.attrs.map(a => `<span class="iv-v"><b>${esc(a.n)}</b>${a.o.length ? ': ' + esc(a.o.join(', ')) : ' (texto libre)'}</span>`).join('')}</div>` : '<p class="sub">Sin atributos: solo nombre y stock.</p>'}<div style="margin-top:8px"><button class="btn btn-sm" data-ce="${c.id}">Editar</button> <button class="btn btn-sm" data-cd="${c.id}">Quitar</button></div></div>`).join('') : '<div class="empty">Aún no hay categorías.</div>'}`;
  }
  // formulario de producto: los espacios cambian según la categoría elegida
  function formProd(p0) {
    const v = I(), f = $('#dlgForm'), d = $('#dlg'), esNuevo = !p0;
    const st = { nombre: '', sku: '', prov: '', costo: '', precio: '', minimo: 5, cat: '', alias: '', nota: '', av: {}, sel: {}, ...(p0 ? { ...p0, av: { ...(p0.av || {}) } } : {}) };
    const sel = {}; (p0 && p0.vars || []).forEach(x => { sel[x.label] = { on: true, stock: 0 }; }); st.sel = sel;
    const campo = (k, l, t = 'text', extra = '') => `<div class="field"><label>${l}</label><input name="${k}" type="${t}" ${t === 'number' ? 'step="any" min="0" inputmode="decimal"' : ''} value="${esc(st[k] ?? '')}" ${extra}></div>`;
    function pintar() {
      const c = v.cats.find(x => x.id === st.cat), cb = combos(c);
      f.innerHTML = `<h2>${esNuevo ? 'Nuevo producto' : 'Editar producto'}</h2><div class="row">
        <div class="field" style="grid-column:1/-1"><label>Producto</label><input name="nombre" required value="${esc(st.nombre)}"></div>
        <div class="field" style="grid-column:1/-1"><label>Categoría</label><select name="cat"><option value="">Sin categoría</option>${v.cats.map(x => `<option value="${x.id}" ${x.id === st.cat ? 'selected' : ''}>${esc(x.nombre)}</option>`).join('')}</select></div>
        ${attrsTxt(c).map(a => `<div class="field"><label>${esc(a.n)}</label><input data-av="${esc(a.n)}" value="${esc(st.av[a.n] || '')}"></div>`).join('')}
        ${cb.length ? `<div class="field" style="grid-column:1/-1"><label>${esc(attrsVar(c).map(a => a.n).join(' / '))} — marca los que manejas y pon el stock de cada uno</label>
          <div class="iv-var">${cb.map(l => { const x = st.sel[l] || { on: false, stock: 0 }, existe = !!(p0 && (p0.vars || []).some(z => z.label === l)); return `<label class="iv-vr"><input type="checkbox" data-vo="${esc(l)}" ${x.on ? 'checked' : ''}> <span>${esc(l)}</span>${existe ? '<small>ya existe</small>' : `<input type="number" min="0" step="1" inputmode="numeric" data-vs="${esc(l)}" value="${x.stock || 0}" title="Stock inicial" ${x.on ? '' : 'disabled'}>`}</label>`; }).join('')}</div></div>` : ''}
        ${campo('sku', 'SKU / código')}${campo('prov', 'Proveedor')}${campo('costo', 'Costo unitario (S/)', 'number')}${campo('precio', 'Precio de venta (S/)', 'number')}${campo('minimo', 'Avisar cuando queden (unidades)', 'number')}
        ${esNuevo && !cb.length ? campo('stock', 'Stock inicial (unidades)', 'number') : ''}
        <div class="field" style="grid-column:1/-1"><label>Otros nombres con que aparece en tus pedidos (separados por coma)</label><input name="alias" value="${esc(st.alias || '')}"></div>
        <div class="field" style="grid-column:1/-1"><label>Nota</label><input name="nota" value="${esc(st.nota || '')}"></div></div>
        <div class="dlg-foot"><button type="button" class="btn" id="dlgCancel">Cancelar</button><button class="btn btn-pri">Guardar</button></div>`;
      $('#dlgCancel').onclick = () => d.close();
      const leer = () => { ['nombre', 'sku', 'prov', 'costo', 'precio', 'minimo', 'alias', 'nota', 'stock'].forEach(k => { const e = f.elements[k]; if (e) st[k] = e.value; }); f.querySelectorAll('[data-av]').forEach(i => { st.av[i.dataset.av] = i.value; }); f.querySelectorAll('[data-vo]').forEach(i => { (st.sel[i.dataset.vo] = st.sel[i.dataset.vo] || { on: false, stock: 0 }).on = i.checked; }); f.querySelectorAll('[data-vs]').forEach(i => { (st.sel[i.dataset.vs] = st.sel[i.dataset.vs] || { on: true, stock: 0 }).stock = num(i.value); }); };
      f.elements.cat.onchange = () => { leer(); st.cat = f.elements.cat.value; pintar(); };
      f.querySelectorAll('[data-vo]').forEach(i => i.onchange = () => { leer(); pintar(); });
      f.onsubmit = e => {
        e.preventDefault(); leer();
        const c2 = v.cats.find(x => x.id === st.cat), cb2 = combos(c2), id = p0 ? p0.id : uid();
        const base = { nombre: st.nombre.trim(), sku: st.sku, prov: st.prov, costo: num(st.costo), precio: num(st.precio), minimo: num(st.minimo), alias: st.alias, nota: st.nota, cat: st.cat, av: Object.fromEntries(attrsTxt(c2).map(a => [a.n, st.av[a.n] || ''])) };
        let prod = p0; if (!prod) { prod = { id, vars: [] }; v.prods.push(prod); } Object.assign(prod, base);
        const prev = prod.vars || [], nuevas = [];
        cb2.forEach(l => { const x = st.sel[l]; if (!x || !x.on) return; const ya = prev.find(z => z.label === l); if (ya) nuevas.push(ya); else { const vr = { id: uid(), label: l }; nuevas.push(vr); if (num(x.stock)) addMov(prod.id, 'entrada', x.stock, hoy(), 'Stock inicial', vr.id); } });
        prev.forEach(z => { if (!nuevas.includes(z) && v.movs.some(m => m.v === z.id)) nuevas.push(z); }); // no perder variantes con historial
        prod.vars = nuevas;
        if (esNuevo && !cb2.length && num(st.stock)) addMov(prod.id, 'entrada', st.stock, hoy(), 'Stock inicial');
        Store.save(); d.close(); render();
      };
    }
    pintar(); d.showModal();
  }

  function vista(el) {
    const tabs = { prod: 'Productos', mov: 'Movimientos', rep: 'Reponer', cat: 'Categorías' };
    el.innerHTML = `${secH('inventario', 'Inventario', 'Stock conectado a tus pedidos', '<button class="btn btn-pri" id="iv-nuevo" style="white-space:nowrap">+ Producto</button>')}
    <div class="chips" id="iv-t">${Object.entries(tabs).map(([k, l]) => `<button class="chip ${tab === k ? 'on' : ''}" data-t="${k}">${l}</button>`).join('')}</div>
    ${{ prod: prodHtml, mov: movsHtml, rep: reponerHtml, cat: catsHtml }[tab]()}`;
    const v = I(), P = id => v.prods.find(p => p.id === id);
    el.querySelectorAll('#iv-t [data-t]').forEach(b => b.onclick = () => { tab = b.dataset.t; render(); });
    $('#iv-nuevo').onclick = () => formProd(null);
    const qq = $('#iv-q'); if (qq) { qq.oninput = () => { q = qq.value; const pos = qq.selectionStart; render(); const n = $('#iv-q'); if (n) { n.focus(); n.setSelectionRange(pos, pos); } }; }
    el.querySelectorAll('#iv-c [data-c]').forEach(b => b.onclick = () => { fc = b.dataset.c; render(); });
    const nc = $('#iv-ncat'); if (nc) nc.onclick = () => openForm('Nueva categoría', [{ k: 'nombre', l: 'Nombre (ej. Joyería)', req: 1, full: 1 }, { k: 'attrs', l: 'Espacios, uno por línea. Con opciones: «Color: Dorado, Plateado». Sin opciones: «Material»', t: 'area', rows: 5, full: 1, def: 'Color: Dorado, Plateado' }], {}, f => v.cats.push({ id: uid(), nombre: f.nombre.trim(), attrs: parseAttrs(f.attrs) }));
    el.querySelectorAll('[data-ce]').forEach(b => b.onclick = () => { const c = v.cats.find(x => x.id === b.dataset.ce); openForm('Editar categoría', [{ k: 'nombre', l: 'Nombre', req: 1, full: 1 }, { k: 'attrs', l: 'Espacios, uno por línea. Con opciones: «Color: Dorado, Plateado». Sin opciones: «Material»', t: 'area', rows: 5, full: 1 }], { nombre: c.nombre, attrs: attrsTxtDe(c) }, f => { c.nombre = f.nombre.trim(); c.attrs = parseAttrs(f.attrs); }); });
    el.querySelectorAll('[data-cd]').forEach(b => b.onclick = () => confirmDel('¿Quitar esta categoría? Los productos se quedan, solo sin categoría.', () => { v.cats = v.cats.filter(x => x.id !== b.dataset.cd); v.prods.forEach(p => { if (p.cat === b.dataset.cd) p.cat = ''; }); }));
    el.querySelectorAll('#iv-f [data-f]').forEach(b => b.onclick = () => { fe = b.dataset.f; render(); });
    const cr = $('#iv-crear'); if (cr) cr.onclick = () => {
      const g = {}; sinEnlazar().forEach(x => { const k = nz(x.producto); if (!k) return; const o = g[k] || (g[k] = { nombre: String(x.producto).trim(), precio: 0, costo: 0 }); if (num(x.precio)) o.precio = num(x.precio); if (num(x.costo)) o.costo = num(x.costo); });
      Object.values(g).forEach(o => v.prods.push({ id: uid(), nombre: o.nombre, sku: '', prov: '', costo: o.costo, precio: o.precio, minimo: 5, alias: '', nota: '' }));
      Store.save(); toast(`Creé ${Object.keys(g).length} producto${Object.keys(g).length === 1 ? '' : 's'}. Registra su stock con «+ Entrada».`); render();
    };
    el.querySelectorAll('[data-in]').forEach(b => b.onclick = () => { const p = P(b.dataset.in); openForm('Entrada de ' + p.nombre, campoMovP(p).filter(f => f.k !== 't'), { c: 1, fecha: hoy() }, f => { addMov(p.id, 'entrada', f.c, f.fecha, f.nota, f.v); if (num(f.costo)) p.costo = num(f.costo); }); });
    el.querySelectorAll('[data-mv]').forEach(b => b.onclick = () => { const p = P(b.dataset.mv); openForm('Salida de ' + p.nombre, campoMovP(p).map(f => (f.k === 't' ? { ...f, def: 'salida' } : f)), { t: 'salida', c: 1, fecha: hoy() }, f => addMov(p.id, f.t, f.c, f.fecha, f.nota, f.v)); });
    el.querySelectorAll('[data-aj]').forEach(b => b.onclick = () => { const p = P(b.dataset.aj), c = calc(p), vs = p.vars || [];
      if (vs.length) { openForm('Contar stock de ' + p.nombre, [...vs.map(x => ({ k: 'v_' + x.id, l: `${x.label} (el sistema calcula ${n1(c.pv[x.id].fisico)})`, t: 'number', def: c.pv[x.id].fisico })), { k: 'nota', l: 'Nota', full: 1 }], Object.fromEntries(vs.map(x => ['v_' + x.id, c.pv[x.id].fisico])), f => vs.forEach(x => { const dl = num(f['v_' + x.id]) - c.pv[x.id].fisico; if (dl) addMov(p.id, 'ajuste', dl, hoy(), f.nota || 'Conteo de inventario', x.id); })); return; }
      openForm('Contar stock de ' + p.nombre, [{ k: 'real', l: `Unidades que hay realmente en tu almacén (el sistema calcula ${n1(c.fisico)})`, t: 'number', req: 1, full: 1, def: c.fisico }, { k: 'nota', l: 'Nota', full: 1 }], { real: c.fisico }, f => { const d = num(f.real) - c.fisico; if (d) addMov(p.id, 'ajuste', d, hoy(), f.nota || 'Conteo de inventario'); }); });
    el.querySelectorAll('[data-e]').forEach(b => b.onclick = () => formProd(P(b.dataset.e)));
    el.querySelectorAll('[data-d]').forEach(b => b.onclick = () => confirmDel('¿Quitar este producto y sus movimientos manuales? Tus pedidos no se borran.', () => { v.prods = v.prods.filter(p => p.id !== b.dataset.d); v.movs = v.movs.filter(m => m.p !== b.dataset.d); }));
    el.querySelectorAll('[data-h]').forEach(b => b.onclick = () => { const p = P(b.dataset.h), c = calc(p), M = v.movs.filter(m => m.p === p.id).sort((a, b) => b.fecha.localeCompare(a.fecha));
      openInfo(`<h2>${esc(p.nombre)}</h2><p class="sub">Físico ${n1(c.fisico)} · reservado ${n1(c.res)} · disponible <b>${n1(c.disp)}</b></p><p class="sub">Salieron en pedidos: ${n1(c.desp)} unidades</p>${M.length ? `<div class="list">${M.map(m => `<div class="it"><div class="it-h"><b>${esc(fcorta(m.fecha))} · ${{ entrada: 'Entrada', salida: 'Salida', merma: 'Merma', ajuste: 'Conteo' }[m.t] || m.t}${m.v ? ' · ' + esc(nomVar(p, m.v)) : ''}</b><b class="${m.c < 0 ? 'neg' : 'pos'}">${m.c > 0 ? '+' : ''}${n1(m.c)}</b></div>${m.nota ? `<div class="it-s">${esc(m.nota)}</div>` : ''}</div>`).join('')}</div>` : '<div class="empty">Sin movimientos manuales todavía.</div>'}`); });
    const cs = $('#iv-csv'); if (cs) cs.onclick = () => {
      const rows = [['Producto', 'Categoría', 'Variantes', 'SKU', 'Proveedor', 'Costo', 'Precio', 'Físico', 'Reservado', 'Disponible', 'Mínimo', 'Estado'], ...todos().map(({ p, c }) => [p.nombre, (catDe(p) || {}).nombre || '', (p.vars || []).map(x => x.label + ': ' + c.pv[x.id].disp).join(' | '), p.sku, p.prov, num(p.costo), num(p.precio), c.fisico, c.res, c.disp, c.min, EST[c.est][0]])];
      const csv = '﻿' + rows.map(r => r.map(x => '"' + String(x ?? '').replace(/"/g, '""') + '"').join(',')).join('\n'), a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })); a.download = 'inventario-' + hoy() + '.csv'; a.click();
    };
    const cb = $('#iv-cob'); if (cb) cb.onchange = () => { v.cob = Math.max(1, num(cb.value)); Store.save(); render(); };
    const cp = $('#iv-copy'); if (cp) cp.onclick = () => { const cob = num(v.cob) || 30; const t = todos().map(({ p, c }) => ({ p, sug: Math.max(0, Math.ceil(c.porDia * cob - c.disp)) })).filter(x => x.sug > 0).map(x => `• ${x.p.nombre}: ${x.sug} unidades${x.p.prov ? ' (' + x.p.prov + ')' : ''}`).join('\n'); navigator.clipboard && navigator.clipboard.writeText('Lista de compra (' + cob + ' días):\n' + t).then(() => toast('Lista copiada'), () => toast('No se pudo copiar')); };
  }

  const variantes = nom => { const todas = [...new Set(I().prods.flatMap(p => (p.vars || []).map(x => x.label)))]; const p = nom ? prodDe({ producto: nom }) : null; const propias = p ? (p.vars || []).map(x => x.label) : []; return propias.length ? propias : todas; };
  window.Inventario = { vista, variantes, completar, avisar, badge, nombresInv, resumen, alertas, prodDe };
  if ((location.hash || '').slice(1) === 'inventario') render();
})();
