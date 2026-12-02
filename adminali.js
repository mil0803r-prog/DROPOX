'use strict';
/* DROPOX — Admin Aliclik: panel EN VIVO con la API de Aliclik (solo lectura). Sección independiente: no usa datos de pedidos, gastos ni inventario de DROPOX.
   Todo sale de /api/aliclick (puente seguro; el token vive solo en Vercel). Se renueva solo cada minuto mientras miras esta sección. */
(() => {
  const ESTADO = { PENDING_DELIVERY: ['Pendiente', 'azul'], DELIVERED: ['Entregado', 'verde'], RESCHEDULED: ['Reprogramado', 'naranja'], REFUSED: ['Rechazado', 'rojo'], NOT_RESPOND: ['No responde', 'naranja'], OUT_OF_STOCK: ['Sin stock', 'gris'], TRAVEL: ['De viaje', 'naranja'], OUT_OF_COVER: ['Fuera de cobertura', 'rojo'], CANCEL: ['Cancelado', 'rojo'], ANNULLED: ['Anulado', 'rojo'], NOT_DISPATCH: ['No despachado', 'gris'], NOT_COST: ['Sin costo', 'gris'] };
  const CALL = { CONFIRMED: 'Confirmado', FOLLOW: 'En seguimiento', CALL_LATER: 'Llamar después', ANNULLED: 'Anulado', NOT_RESPOND: 'No responde', DUPLICATE: 'Duplicado', OUT_OF_STOCK: 'Sin stock', NO_COVERAGE: 'Sin cobertura', FAKE: 'Falso', TESTING: 'Prueba', CONTACTED: 'Contactado', IMPORTED: 'Importado' };
  const TRACK = { TO_PREPARE: 'Por preparar', PREPARED: 'Preparado', TO_REGISTER: 'Por registrar', REGISTERED: 'Registrado', PAID: 'Pagado', OBSERVED: 'Observado', LEAVE_IN_AGENCY: 'En agencia', DESTINATION: 'En destino', DELIVERED: 'Entregado', TO_RETURN: 'Por devolver', RETURNED: 'Devuelto' };
  const TIPO = { CASH_ON_DELIVERY: 'Contraentrega', AGENCY: 'Agencia' };
  const PROBLEMAS = ['REFUSED', 'RESCHEDULED', 'NOT_RESPOND', 'TRAVEL', 'OUT_OF_COVER'];
  const PERS = { hoy: 'Hoy', ayer: 'Ayer', '7d': 'Últimos 7 días', '30d': 'Últimos 30 días', mes: 'Este mes', mesp: 'Mes anterior', '90d': 'Últimos 90 días' };
  const TABS = [['dash', '📊 Dashboard'], ['res', '🧾 Resumen'], ['ped', '📦 Pedidos'], ['age', '🏢 Agencias'], ['tra', '🚚 Transportistas'], ['nov', '🔔 Novedades'], ['ren', '📈 Rendimiento'], ['cob', '💳 Cobros'], ['con', '🔌 Conexión']];
  const st = { tab: 'dash', per: 'mes', d: null, cargando: false, error: '', falta: false, ult: 0, raw: {}, fl: { call: '', ent: '', tipo: '', dist: '', num: '', tel: '' }, pag: 1, lista: null, lkey: '', sub: 'REFUSED', prob: null, seg: 'monto', timer: null };

  // ── utilidades ──
  const z = n => String(n).padStart(2, '0');
  const iso = d => `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`;
  const mas = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
  const rango = p => { const t = new Date(); t.setHours(12); const y = t.getFullYear(), m = t.getMonth();
    if (p === 'hoy') return [iso(t), iso(t)]; if (p === 'ayer') return [iso(mas(t, -1)), iso(mas(t, -1))]; if (p === '7d') return [iso(mas(t, -6)), iso(t)]; if (p === '30d') return [iso(mas(t, -29)), iso(t)];
    if (p === 'mes') return [iso(new Date(y, m, 1, 12)), iso(t)]; if (p === 'mesp') return [iso(new Date(y, m - 1, 1, 12)), iso(new Date(y, m, 0, 12))]; return [iso(mas(t, -90)), iso(t)]; };
  const sol = v => 'S/ ' + (Number(v) || 0).toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const ent = v => (Number(v) || 0).toLocaleString('es-PE');
  const pc = v => (v == null || !isFinite(v) ? '—' : (Math.abs(v) <= 1 ? v * 100 : v).toFixed(1).replace('.0', '') + '%');
  const pcN = v => (v == null || !isFinite(v) ? null : (Math.abs(v) <= 1 ? v * 100 : v));
  const nz = s => String(s == null ? '' : s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const bonito = s => { const t = String(s || '').trim(); return t && t === t.toUpperCase() ? t.toLowerCase().replace(/(^|\s)\S/g, c => c.toUpperCase()) : t; };

  // ── lectura flexible de las respuestas ──
  const esObj = x => x && typeof x === 'object' && !Array.isArray(x);
  const buscaArr = (d, pref) => { if (Array.isArray(d)) return d; if (!esObj(d)) return []; for (const k of pref || []) if (Array.isArray(d[k])) return d[k]; for (const k of Object.keys(d)) if (Array.isArray(d[k]) && d[k].some(esObj)) return d[k]; for (const k of Object.keys(d)) if (esObj(d[k])) { const r = buscaArr(d[k], pref); if (r.length) return r; } return []; };
  const plano = o => { const r = {}; (function f(x, pre) { if (!esObj(x)) return; for (const k of Object.keys(x)) { if (esObj(x[k])) f(x[k], pre + k + '_'); else { if (pre) r[pre + k] = x[k]; if (!(k in r)) r[k] = x[k]; } } })(o, ''); return r; };
  const key = (o, ...res) => Object.keys(o).find(k => res.every(r => r.test(k)));
  const N = (o, ...res) => { const k = key(o, ...res); return k === undefined ? 0 : Number(o[k]) || 0; };
  const top = (o, ...names) => { if (!esObj(o)) return undefined; for (const n of names) { const k = Object.keys(o).find(x => x.toLowerCase() === n.toLowerCase()); if (k !== undefined && !esObj(o[k])) return o[k]; } return undefined; };
  const DIMS = ['courier', 'agency', 'department', 'deliveryStatus', 'callStatus', 'trackingStatus', 'channel', 'product', 'createdWeek', 'createdDay', 'warehouse', 'deliveryType', 'province', 'district'];
  const grupos = d => buscaArr(d, ['groups', 'rows', 'items', 'data', 'results']).filter(esObj).map(g => { const f = plano(g), dk = DIMS.find(k => f[k] !== undefined) || Object.keys(f).find(k => typeof f[k] === 'string');
    return { k: dk ? (f[dk] == null || f[dk] === '' ? '(sin dato)' : String(f[dk])) : '(sin dato)', n: N(f, /^orders$/i), conf: N(f, /^confirmedOrders$/i), ent: N(f, /^deliveredOrders$/i), tasa: f.deliveryRate == null ? null : Number(f.deliveryRate), tconf: f.confirmationRate == null ? null : Number(f.confirmationRate), monto: N(f, /^totalAmount$/i), unid: N(f, /^units$/i), linea: N(f, /^lineAmount$/i), ticket: N(f, /^averageTicket$/i) }; });
  const dias = d => { const a = buscaArr(d, ['days', 'daily', 'items', 'rows', 'data']).filter(esObj).map(o => { const f = plano(o), fk = key(f, /date|day/i); return { f: fk ? String(f[fk]).slice(0, 10) : '', conf: N(f, /confirmed/i, /order|count|qty/i), confM: N(f, /confirmed/i, /amount|total/i), ent: N(f, /delivered/i, /order|count|qty/i), entM: N(f, /delivered/i, /amount|total/i) }; }).filter(x => x.f); return a.sort((x, y) => x.f.localeCompare(y.f)); };
  const resumen = d => { const s = esObj(d) ? d : {}, tp = k => { const v = top(s, ...k); return v === undefined || v === null ? 0 : Number(v) || 0; };
    const by = s.byDeliveryType; const tipo = {}; if (esObj(by)) Object.keys(by).forEach(k => { tipo[k] = plano(by[k]); }); else if (Array.isArray(by)) by.forEach(o => { const f = plano(o); tipo[f.deliveryType || f.type || f.key || '?'] = f; });
    const nd = s.notDelivered; let motivos = []; if (Array.isArray(nd)) motivos = nd.map(o => { const f = plano(o); return { k: String(f.deliveryStatus || f.status || f.reason || f.label || f.key || '?'), n: N(f, /count|orders|total|^n$/i) || Number(f.value) || 0 }; }); else if (esObj(nd)) motivos = Object.keys(nd).map(k => ({ k, n: Number(esObj(nd[k]) ? plano(nd[k]).count || plano(nd[k]).orders || 0 : nd[k]) || 0 }));
    return { creados: tp(['created', 'createdOrders', 'orders']), conf: tp(['confirmed', 'confirmedOrders']), ent: tp(['delivered', 'deliveredOrders']), tconf: top(s, 'confirmationRate'), tent: top(s, 'deliveryRate'), envio: tp(['shippingCost']) || (esObj(s.shippingCost) ? N(plano(s.shippingCost), /total|cost|amount/i) : 0), tipo, motivos: motivos.filter(m => m.n) }; };
  const pedidos = d => ({ total: Number(top(d, 'total')) || 0, items: buscaArr(d, ['items', 'orders', 'rows', 'data']).filter(esObj).map(o => { const f = plano(o); const g = (...r) => { const k = key(f, ...r); return k === undefined ? '' : f[k]; };
    return { num: g(/order.?number|^number$|^id$/i), cli: g(/customer.?name|client.?name|^name$|customer$/i), tel: g(/phone/i), dist: g(/district/i), dep: g(/department/i), total: Number(g(/^total$|total.?amount|^amount$/i)) || 0, call: f.callStatus || '', ent: f.deliveryStatus || '', tipo: f.deliveryType || '', ag: f.agency || '', cou: f.courier || '', trk: f.trackingStatus || '', fecha: String(g(/created/i) || '').slice(0, 10), prog: String(g(/scheduled/i) || '').slice(0, 10), prod: g(/products?.?text|^products?$/i) }; }) });

  // ── conexión ──
  async function ex(tool, args) {
    const tk = window.Nube && Nube.activo ? await Nube.token() : null;
    if (!tk) throw Object.assign(new Error('Inicia sesión para ver Aliclik.'), { sesion: true });
    const r = await fetch('/api/aliclick', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + tk }, body: JSON.stringify({ tool, args }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.ok) throw Object.assign(new Error(j.error || 'No se pudo consultar Aliclik.'), { falta: j.falta === 'token', code: r.status });
    st.raw[tool + ':' + JSON.stringify(args).slice(0, 80)] = j.data; return j.data;
  }
  const Q = (a) => ex('query_orders', a);
  async function cargar() {
    if (st.cargando) return; st.cargando = true; st.error = ''; pintar();
    const [from, to] = rango(st.per), tt = { from, to };
    const M1 = ['orders', 'confirmedOrders', 'deliveredOrders', 'deliveryRate', 'totalAmount'];
    try {
      const R = await Promise.all([ex('summarize_orders', tt), ex('daily_sales', tt),
        Q({ ...tt, groupBy: ['department'], measures: M1, sort: { by: 'orders', direction: 'desc' }, limit: 30 }), Q({ ...tt, groupBy: ['courier'], measures: M1, limit: 30 }), Q({ ...tt, groupBy: ['agency'], measures: M1, limit: 30 }),
        Q({ ...tt, groupBy: ['deliveryStatus'], measures: ['orders', 'totalAmount'], limit: 30 }), Q({ ...tt, groupBy: ['callStatus'], measures: ['orders', 'totalAmount'], limit: 30 }), Q({ ...tt, groupBy: ['trackingStatus'], measures: ['orders'], limit: 30 }),
        Q({ ...tt, groupBy: ['channel'], measures: ['orders', 'confirmationRate', 'deliveryRate', 'totalAmount'], limit: 30 }), Q({ ...tt, groupBy: ['product'], measures: ['units', 'lineAmount'], sort: { by: 'lineAmount', direction: 'desc' }, limit: 10 }),
        Q({ ...tt, groupBy: ['createdWeek'], measures: ['orders', 'deliveredOrders', 'totalAmount'], sort: { by: 'createdWeek', direction: 'asc' }, limit: 20 }), Q({ ...tt, groupBy: ['warehouse'], measures: M1, limit: 30 }), Q({ ...tt, groupBy: ['deliveryType'], measures: ['orders', 'deliveredOrders', 'totalAmount'], limit: 5 })]);
      st.d = { s: resumen(R[0]), dias: dias(R[1]), dep: grupos(R[2]), cou: grupos(R[3]), age: grupos(R[4]), est: grupos(R[5]), call: grupos(R[6]), trk: grupos(R[7]), can: grupos(R[8]), pro: grupos(R[9]), sem: grupos(R[10]), alm: grupos(R[11]), tipo: grupos(R[12]), cru: R };
      st.ult = Date.now(); st.falta = false; st.lkey = ''; st.prob = null;
    } catch (e) { st.error = e.message; st.falta = !!e.falta; }
    st.cargando = false; if (activa()) pintar();
    if (activa() && !st.error) cargarExtra();
  }
  const activa = () => location.hash.slice(1) === 'adminali';
  // listas que dependen de la pestaña (se piden solo cuando se necesitan)
  async function cargarExtra() {
    const [from, to] = rango(st.per);
    try {
      if (st.tab === 'ped') { const k = JSON.stringify([st.fl, st.pag, from, to]); if (k !== st.lkey) { st.lkey = k; const a = { from, to, page: st.pag, pageSize: 50 }; if (st.fl.call) a.callStatus = st.fl.call; if (st.fl.ent) a.deliveryStatus = st.fl.ent; if (st.fl.tipo) a.deliveryType = st.fl.tipo; if (st.fl.dist) a.district = st.fl.dist; if (st.fl.num) a.orderNumber = st.fl.num; if (st.fl.tel && st.fl.tel.replace(/\D/g, '').length >= 9) a.phone = st.fl.tel; st.lista = pedidos(await ex('search_orders', a)); pintar(); } }
      else if (st.tab === 'res' || st.tab === 'nov' || st.tab === 'age') { const sub = st.tab === 'nov' ? [st.sub] : PROBLEMAS; const f = [{ field: 'deliveryStatus', op: 'in', value: sub }]; if (st.tab === 'age') { f.length = 0; f.push({ field: 'deliveryType', op: 'eq', value: 'AGENCY' }, { field: 'trackingStatus', op: 'in', value: ['OBSERVED', 'LEAVE_IN_AGENCY', 'TO_RETURN'] }); }
        const k = JSON.stringify([st.tab, st.sub, from, to]); if (st.prob && st.prob.k === k) return; const p = pedidos(await Q({ from, to, filters: f, page: 1, pageSize: 30 })); st.prob = { k, ...p }; pintar(); }
    } catch (e) { st.error = e.message; pintar(); }
  }

  // ── piezas visuales ──
  const tile = (ic, l, v, sub, tono) => `<div class="ac-t ${tono ? 'tn-' + tono : ''}"><small>${ic ? ic + ' ' : ''}${esc(l)}</small><b>${v}</b>${sub ? `<em>${sub}</em>` : ''}</div>`;
  const chip = e => { const x = ESTADO[e] || [e || '—', 'gris']; return `<span class="ac-chip c-${x[1]}">${esc(x[0])}</span>`; };
  const barras = (items, fm) => { const mx = Math.max(1, ...items.map(i => i.v)); return `<div class="ac-bars">${items.map(i => `<div class="ac-b" title="${esc(i.l)}: ${fm(i.v)}"><i style="height:${Math.max(i.v ? 1.5 : 0.6, i.v / mx * 100)}%"></i></div>`).join('')}</div><div class="ac-bx"><span>${esc(items[0] ? items[0].l : '')}</span><span>${esc(items.length ? items[items.length - 1].l : '')}</span></div>`; };
  const f2 = f => (f ? f.slice(8, 10) + '/' + f.slice(5, 7) : '');
  const nivel = r => { const p = pcN(r); return p == null ? ['Sin datos', 'gris'] : p >= 85 ? ['Óptimo', 'verde'] : p >= 75 ? ['Bueno', 'verde'] : p >= 70 ? ['Medio', 'naranja'] : ['Crítico', 'rojo']; };
  const dona = filas => { const tot = filas.reduce((s, r) => s + r.n, 0) || 1, R = 52, C = 2 * Math.PI * R, col = { verde: '#22c55e', azul: '#a78bfa', naranja: '#f59e0b', rojo: '#ef4444', gris: '#94a3b8' }; let off = 0;
    const arcs = filas.map(r => { const len = r.n / tot * C, c = col[(ESTADO[r.k] || [0, 'gris'])[1]], a = `<circle r="${R}" cx="70" cy="70" fill="none" stroke="${c}" stroke-width="20" stroke-dasharray="${Math.max(0, len - 1.2)} ${C}" stroke-dashoffset="${-off}" transform="rotate(-90 70 70)"/>`; off += len; return a; }).join('');
    return `<div class="ac-dona"><svg viewBox="0 0 140 140"><circle r="${R}" cx="70" cy="70" fill="none" style="stroke:var(--tile)" stroke-width="20"/>${arcs}<text x="70" y="74" text-anchor="middle" font-size="20" font-weight="800" style="fill:var(--ink)">${ent(tot === 1 && !filas.length ? 0 : filas.reduce((s, r) => s + r.n, 0))}</text></svg></div>`; };
  const semaforo = filas => (filas.length ? filas.map(r => { const lv = nivel(r.tasa), fin = r.ent, pend = Math.max(0, r.n - r.conf), noEnt = Math.max(0, r.conf - r.ent), t = r.n || 1;
    return `<div class="ac-sem"><div class="ac-sh"><span class="ac-dot d-${lv[1]}"></span><b>${esc(bonito(r.k))}</b><span class="ac-chip c-${lv[1]}">${lv[0]}</span><strong class="t-${lv[1]}">${pc(r.tasa)}</strong></div>
      <div class="ac-stk"><i style="width:${r.ent / t * 100}%;background:#22c55e"></i><i style="width:${noEnt / t * 100}%;background:#ef4444"></i><i style="width:${pend / t * 100}%;background:#a78bfa"></i></div>
      <div class="ac-ss"><span>Pedidos <b>${ent(r.n)}</b></span><span>Confirmados <b>${ent(r.conf)}</b></span><span>Entregados <b>${ent(fin)}</b></span><span>Monto <b>${sol(r.monto)}</b></span></div></div>`; }).join('') + '<div class="ac-leg"><span><u style="background:#22c55e"></u>Entregado</span><span><u style="background:#ef4444"></u>Confirmado sin entregar</span><span><u style="background:#a78bfa"></u>Sin confirmar</span></div>' : '<div class="ac-vacio">Sin datos en este período.</div>');
  const tablaPed = L => (L.length ? `<div class="ac-tw"><table class="ac-tb"><thead><tr><th>#</th><th>Entrega</th><th>Tipo</th><th>Cliente</th><th>Distrito</th><th>Transporte</th><th class="r">Total</th><th>Creado</th><th></th></tr></thead><tbody>${L.map(o => `<tr><td class="mono">${esc(o.num)}</td><td>${chip(o.ent)}</td><td>${esc(TIPO[o.tipo] || o.tipo || '')}</td><td>${esc(o.cli)}</td><td>${esc([o.dist, o.dep].filter(Boolean).join(', '))}</td><td>${esc(o.ag || o.cou || '')}</td><td class="r"><b>${sol(o.total)}</b></td><td>${esc(f2(o.fecha))}</td><td><button class="ac-bt" data-det="${esc(o.num)}">Ver</button></td></tr>`).join('')}</tbody></table></div>` : '<div class="ac-vacio">No hay pedidos con estos filtros.</div>');
  const sel = (id, opts, v) => `<select id="${id}" class="ac-in">${Object.entries(opts).map(([k, l]) => `<option value="${esc(k)}" ${k === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
  const card = (t, sub, body, extra = '') => `<div class="ac-c"><div class="ac-ch"><div><h3>${t}</h3>${sub ? `<p>${sub}</p>` : ''}</div>${extra}</div>${body}</div>`;

  // ── pestañas ──
  function dash(D) {
    const s = D.s, dd = D.dias, entM = dd.reduce((a, x) => a + x.entM, 0), confM = dd.reduce((a, x) => a + x.confM, 0), entN = dd.reduce((a, x) => a + x.ent, 0) || s.ent, motivo = s.motivos.slice().sort((a, b) => b.n - a.n)[0];
    const ctr = (D.tipo.find(x => /CASH/i.test(x.k)) || { n: 0 }).n, agn = (D.tipo.find(x => /AGENCY/i.test(x.k)) || { n: 0 }).n;
    const ser = st.seg === 'monto' ? dd.map(x => ({ l: f2(x.f), v: x.entM })) : dd.map(x => ({ l: f2(x.f), v: x.conf })), fm = st.seg === 'monto' ? sol : ent;
    const wk = D.sem.map(x => ({ l: f2(x.k), v: st.seg === 'monto' ? x.monto : x.n }));
    return `<div class="ac-row2"><div class="ac-c ac-per"><small>PERÍODO</small><b>Aliclik Perú</b>${sel('ac-per', PERS, st.per)}</div>
      <div class="ac-hero"><small>VENTAS ENTREGADAS · ALICLIK PERÚ (CONTRAENTREGA)</small><div class="n">${sol(entM)}</div><span>monto cobrado de pedidos entregados · ${esc(PERS[st.per])}</span></div></div>
    <div class="ac-g4">${tile('', 'Ventas confirmadas', sol(confM), `${ent(dd.reduce((a, x) => a + x.conf, 0))} pedidos confirmados`, 'azul')}${tile('', 'Ticket promedio', sol(entN ? entM / entN : 0), 'por pedido entregado', 'azul')}${tile('', 'Pedidos creados', ent(s.creados), 'en el período', 'azul')}${tile('', 'Tasa de entrega', pc(s.tent), `${ent(s.ent)} de ${ent(s.conf)} confirmados`, (pcN(s.tent) || 0) < 70 ? 'naranja' : 'verde')}
      ${tile('', 'Confirmados', ent(s.conf), 'pedidos confirmados', 'azul')}${tile('', 'Tasa de confirmación', pc(s.tconf), 'confirmados ÷ creados', 'azul')}${tile('', 'Entregados', ent(s.ent), 'según el panel de Aliclik', 'verde')}${tile('', 'Sin entregar', ent(Math.max(0, s.conf - s.ent)), 'confirmados aún sin entrega', 'naranja')}
      ${tile('', 'Contraentrega', ent(ctr), 'pedidos del período', 'azul')}${tile('', 'Agencia', ent(agn), 'Shalom, Olva y otras', 'azul')}${tile('', 'Costo de envío', sol(s.envio), 'contraentrega', 'gris')}${tile('', 'Motivo principal de no entrega', motivo ? esc((ESTADO[motivo.k] || [bonito(motivo.k)])[0]) : '—', motivo ? `${ent(motivo.n)} pedidos` : 'sin datos', motivo ? 'rojo' : 'gris')}</div>
    <div class="ac-c ac-sg"><small>GRÁFICOS POR</small><div class="ac-seg">${[['monto', 'Ventas'], ['ped', 'Pedidos']].map(([k, l]) => `<button data-seg="${k}" class="${st.seg === k ? 'on' : ''}">${l}</button>`).join('')}</div></div>
    <div class="ac-row2b">${card('Por día', `${st.seg === 'monto' ? 'Ventas entregadas' : 'Pedidos confirmados'} · ${esc(PERS[st.per])}`, ser.length ? barras(ser, fm) : '<div class="ac-vacio">Sin datos.</div>')}${card('Por semana', `${st.seg === 'monto' ? 'Monto' : 'Pedidos'} creados por semana`, wk.length ? barras(wk, fm) : '<div class="ac-vacio">Sin datos.</div>')}</div>`;
  }
  function resumenTab(D) {
    const s = D.s, ev = k => (D.est.find(x => x.k === k) || { n: 0 }).n, prob = PROBLEMAS.reduce((a, k) => a + ev(k), 0), noDesp = ev('NOT_DISPATCH') + ev('PENDING_DELIVERY'), trk = k => (D.trk.find(x => x.k === k) || { n: 0 }).n;
    const dd = D.dias, entM = dd.reduce((a, x) => a + x.entM, 0), P = st.prob && st.prob.items ? st.prob.items : [];
    const ten = pcN(s.tent), tr = s.conf ? 100 - (ten || 0) : null;
    return `<div class="ac-g3"><div class="ac-al a-or"><b>${ent(prob)}</b><span>Pedidos por resolver</span><small>rechazados, reprogramados, no responde</small></div><div class="ac-al a-rd"><b>${ent(trk('OBSERVED') + trk('LEAVE_IN_AGENCY'))}</b><span>En agencia por recoger u observados</span><small>pedidos de agencia con seguimiento</small></div><div class="ac-al a-bl"><b>${ent(noDesp)}</b><span>Sin despachar</span><small>pendientes de entrega</small></div></div>
    <div class="ac-g5">${tile('📦', 'Pedidos totales', `<span class="t-azul">${ent(s.creados)}</span>`, `${ent(s.conf)} confirmados`)}${tile('💰', 'Recaudo total', sol(entM), 'pedidos entregados (contraentrega)')}${tile('✅', 'Entregados', `<span class="t-verde">${ent(s.ent)} · ${pc(s.conf ? s.ent / s.conf : null)}</span>`, 'de los confirmados')}${tile('↩', 'No entregados', `<span class="t-rojo">${ent(Math.max(0, s.conf - s.ent))} · ${tr == null ? '—' : tr.toFixed(0) + '%'}</span>`, 'de los confirmados')}${tile('🧾', 'Costo de envío', sol(s.envio), 'contraentrega')}
      ${tile('⏳', 'En proceso', `<span class="t-azul">${ent(ev('PENDING_DELIVERY'))}</span>`, 'pendientes de entrega')}${tile('🔔', 'Por resolver', `<span class="t-or">${ent(prob)}</span>`, 'requieren atención')}${tile('🗓', 'Reprogramados', ent(ev('RESCHEDULED')), 'nueva fecha de entrega')}${tile('⛔', 'Rechazados', `<span class="t-rojo">${ent(ev('REFUSED'))}</span>`, 'el cliente no recibió')}${tile('📵', 'No responde', ent(ev('NOT_RESPOND')), 'sin contacto')}</div>
    ${card('⚠ Pedidos que requieren atención', 'Rechazados, reprogramados, sin respuesta, de viaje o fuera de cobertura', P.length ? tablaPed(P.slice(0, 8)) : (st.prob ? '<div class="ac-vacio">Nada pendiente. 🎉</div>' : '<div class="ac-vacio">Cargando…</div>'), P.length ? `<span class="ac-mut">${ent(st.prob.total)} pedidos</span>` : '')}
    <div class="ac-row2b">${card('🚦 Semáforo de transportistas', 'efectividad = entregados ÷ confirmados', semaforo(D.cou.length ? D.cou : D.age))}${card('Pedidos por estado', '', `<div class="ac-dwrap">${dona(D.est)}<div>${D.est.map(r => `<div class="ac-dr">${chip(r.k)}<span>${ent(r.n)}</span></div>`).join('') || '<div class="ac-vacio">Sin datos.</div>'}</div></div>`)}</div>
    ${card('Tendencia diaria', 'pedidos confirmados y monto entregado por día', tendencia(D.dias))}
    <div class="ac-row2c">${card('Pedidos por departamento', '', barrasH(D.dep.map(x => ({ l: bonito(x.k), v: x.n })).slice(0, 12)))}${card('🏆 Productos más vendidos', 'solo productos ligados al catálogo de Aliclik', D.pro.length ? D.pro.map((x, i) => `<div class="ac-top"><i>${i + 1}</i><span>${esc(x.k)}</span><b>${ent(x.unid)}</b><small>${sol(x.linea)}</small></div>`).join('') : '<div class="ac-vacio">Sin productos con SKU en este período.</div>')}</div>`;
  }
  const tendencia = dd => { if (!dd.length) return '<div class="ac-vacio">Sin datos.</div>'; const mx = Math.max(1, ...dd.map(x => x.conf)), mm = Math.max(1, ...dd.map(x => x.entM)), n = dd.length;
    const pts = dd.map((x, i) => `${((i + .5) / n * 100).toFixed(2)},${(100 - x.entM / mm * 92 - 4).toFixed(2)}`).join(' ');
    return `<div class="ac-tend"><div class="ac-bars">${dd.map(x => `<div class="ac-b" title="${esc(f2(x.f))}: ${x.conf} pedidos · ${sol(x.entM)}"><i style="height:${Math.max(x.conf ? 2 : 0.6, x.conf / mx * 100)}%"></i></div>`).join('')}<svg viewBox="0 0 100 100" preserveAspectRatio="none"><polyline points="${pts}" fill="none" stroke="#22c55e" stroke-width="2" vector-effect="non-scaling-stroke"/></svg></div><div class="ac-bx"><span>${esc(f2(dd[0].f))}</span><span>${esc(f2(dd[n - 1].f))}</span></div><div class="ac-leg"><span><u style="background:#8b5cf6"></u>Pedidos confirmados (máx. ${ent(mx)})</span><span><u style="background:#22c55e"></u>Monto entregado (máx. ${sol(mm)})</span></div></div>`; };
  const barrasH = it => { const mx = Math.max(1, ...it.map(i => i.v)); return it.length ? `<div class="ac-bh">${it.map(i => `<div><span>${esc(i.l)}</span><div><i style="width:${i.v / mx * 100}%"></i></div><b>${ent(i.v)}</b></div>`).join('')}</div>` : '<div class="ac-vacio">Sin datos.</div>'; };
  const tablaG = (filas, cols) => (filas.length ? `<div class="ac-tw"><table class="ac-tb"><thead><tr>${cols.map(c => `<th class="${c[2] ? 'r' : ''}">${c[0]}</th>`).join('')}</tr></thead><tbody>${filas.map(r => `<tr>${cols.map(c => `<td class="${c[2] ? 'r' : ''}">${c[1](r)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>` : '<div class="ac-vacio">Sin datos en este período.</div>');
  const colsG = [['Nombre', r => `<b>${esc(bonito(r.k))}</b>`], ['Pedidos', r => ent(r.n), 1], ['Confirmados', r => ent(r.conf), 1], ['Entregados', r => ent(r.ent), 1], ['Efectividad', r => { const lv = nivel(r.tasa); return `<span class="ac-chip c-${lv[1]}">${pc(r.tasa)} · ${lv[0]}</span>`; }, 1], ['Monto', r => sol(r.monto), 1]];

  function pedTab() {
    const f = st.fl, L = st.lista;
    return card('Pedidos', `${esc(PERS[st.per])} · del más nuevo al más antiguo`, `<div class="ac-fil"><input id="f-num" class="ac-in" placeholder="N° de pedido" value="${esc(f.num)}"><input id="f-tel" class="ac-in" placeholder="Teléfono (9 dígitos)" value="${esc(f.tel)}"><input id="f-dist" class="ac-in" placeholder="Distrito exacto" value="${esc(f.dist)}">${sel('f-ent', { '': 'Todas las entregas', ...Object.fromEntries(Object.entries(ESTADO).map(([k, v]) => [k, v[0]])) }, f.ent)}${sel('f-call', { '': 'Toda confirmación', ...CALL }, f.call)}${sel('f-tipo', { '': 'Todos los tipos', ...TIPO }, f.tipo)}</div>${L ? tablaPed(L.items) : '<div class="ac-vacio">Cargando…</div>'}
      ${L ? `<div class="ac-pg"><button class="ac-bt" id="pg-a" ${st.pag <= 1 ? 'disabled' : ''}>← Anterior</button><span>Página ${st.pag} · ${ent(L.total)} pedidos</span><button class="ac-bt" id="pg-s" ${st.pag * 50 >= L.total ? 'disabled' : ''}>Siguiente →</button></div>` : ''}`);
  }
  function ageTab(D) {
    const trk = k => (D.trk.find(x => x.k === k) || { n: 0 }).n, P = st.prob && st.prob.items ? st.prob.items : [];
    return `<div class="ac-g5">${['TO_PREPARE', 'PREPARED', 'TO_REGISTER', 'REGISTERED', 'LEAVE_IN_AGENCY', 'DESTINATION', 'DELIVERED', 'OBSERVED', 'TO_RETURN', 'RETURNED'].map(k => tile('', TRACK[k], ent(trk(k)), 'pedidos de agencia', k === 'OBSERVED' || k === 'TO_RETURN' ? 'naranja' : k === 'DELIVERED' ? 'verde' : 'azul')).join('')}</div>
      ${card('Rendimiento por agencia', 'Shalom, Olva y otras', tablaG(D.age, colsG))}${card('Pedidos de agencia con seguimiento a revisar', 'observados, en agencia o por devolver', P.length ? tablaPed(P) : (st.prob ? '<div class="ac-vacio">Nada por revisar.</div>' : '<div class="ac-vacio">Cargando…</div>'))}`;
  }
  const novTab = D => { const ev = k => (D.est.find(x => x.k === k) || { n: 0 }).n, P = st.prob && st.prob.items ? st.prob.items : [];
    return `<div class="ac-g5">${PROBLEMAS.map(k => `<button class="ac-sel ${st.sub === k ? 'on' : ''}" data-sub="${k}">${tile('', ESTADO[k][0], ent(ev(k)), 'tocar para ver', ESTADO[k][1] === 'rojo' ? 'rojo' : 'naranja')}</button>`).join('')}</div>${card(ESTADO[st.sub][0], 'pedidos de este estado en el período', P.length ? tablaPed(P) : (st.prob ? '<div class="ac-vacio">No hay pedidos en este estado. 🎉</div>' : '<div class="ac-vacio">Cargando…</div>'))}`; };
  const renTab = D => `${card('Efectividad por departamento', 'zonas con peor entrega: conviene cobrar anticipado', tablaG(D.dep.slice().sort((a, b) => (pcN(a.tasa) ?? 101) - (pcN(b.tasa) ?? 101)), colsG))}${card('Rendimiento por canal de venta', 'Shopify, WhatsApp, carrito abandonado y otros', tablaG(D.can, [['Canal', r => `<b>${esc(r.k)}</b>`], ['Pedidos', r => ent(r.n), 1], ['Confirmación', r => pc(r.tconf), 1], ['Entrega', r => pc(r.tasa), 1], ['Monto', r => sol(r.monto), 1]]))}
    ${card('Embudo de confirmación', 'resultado de la llamada de confirmación', tablaG(D.call, [['Etapa', r => `<b>${esc(CALL[r.k] || bonito(r.k))}</b>`], ['Pedidos', r => ent(r.n), 1], ['Monto', r => sol(r.monto), 1]]))}${card('Motivos de no entrega', 'pedidos de contraentrega', D.s.motivos.length ? D.s.motivos.map(m => `<div class="ac-dr">${chip(m.k)}<span>${ent(m.n)}</span></div>`).join('') : '<div class="ac-vacio">Sin datos.</div>')}`;
  const cobTab = D => { const dd = D.dias, entM = dd.reduce((a, x) => a + x.entM, 0), confM = dd.reduce((a, x) => a + x.confM, 0), pend = (D.est.find(x => x.k === 'PENDING_DELIVERY') || { monto: 0 }).monto, paid = (D.trk.find(x => x.k === 'PAID') || { n: 0 }).n;
    return `<div class="ac-g4">${tile('💰', 'Cobrado (contraentrega)', sol(entM), 'pedidos entregados', 'verde')}${tile('⏳', 'Por cobrar', sol(pend), 'pedidos pendientes de entrega', 'azul')}${tile('🧾', 'Confirmado', sol(confM), 'monto de pedidos confirmados', 'azul')}${tile('🏦', 'Agencia pagada', ent(paid), 'pedidos de agencia con pago registrado', 'verde')}</div>
      ${card('Cobros por día', 'contraentrega: confirmado vs. entregado', tablaG(dd.slice().reverse(), [['Día', r => esc(f2(r.f))], ['Confirmados', r => ent(r.conf), 1], ['Monto confirmado', r => sol(r.confM), 1], ['Entregados', r => ent(r.ent), 1], ['Monto entregado', r => sol(r.entM), 1]]))}`; };
  const conTab = () => { const ks = Object.keys(st.raw);
    return `${card('Conexión con Aliclik', 'API de solo lectura · en vivo', `<div class="ac-con"><div>${st.error ? `<p class="t-rojo">⚠ ${esc(st.error)}</p>` : st.ult ? `<p class="t-verde">🟢 Conectado · actualizado ${new Date(st.ult).toLocaleTimeString('es-PE')}</p>` : '<p>Sin conectar todavía.</p>'}
      <ol><li>En Vercel → Settings → Environment Variables agrega <code>ALICLIK_TOKEN</code> con tu token (Sensitive). <b>Nunca lo pegues en el chat.</b></li><li>Haz <b>Redeploy</b> y recarga el panel.</li><li>Si pegaste el token en un chat, <b>regénéralo</b> en Aliclik.</li></ol>
      <p class="ac-mut">Si el panel muestra todo en cero, ese token puede ser de una integración sin pedidos: usa el token de la integración donde viven tus pedidos.</p></div></div>`)}
      ${card('Respuestas del servidor', 'sirven para revisar que cada dato llegue bien', ks.length ? ks.slice(0, 12).map(k => `<details class="ac-raw"><summary>${esc(k.slice(0, 90))}</summary><pre>${esc(JSON.stringify(st.raw[k], null, 1).slice(0, 2500))}</pre></details>`).join('') : '<div class="ac-vacio">Todavía no hay respuestas.</div>')}`; };

  function pintar() {
    const el = $('#view'); if (!el || !activa()) return;
    const D = st.d, cuerpo = !D ? (st.falta ? `<div class="ac-c"><b>⚪ Falta conectar Aliclik</b><p class="ac-mut">Agrega <code>ALICLIK_TOKEN</code> en Vercel (Settings → Environment Variables), haz Redeploy y recarga. No pegues el token en el chat.</p></div>` : st.error ? `<div class="ac-c"><p class="t-rojo">⚠ ${esc(st.error)}</p></div>` : '<div class="ac-c ac-vacio">Cargando datos en vivo de Aliclik…</div>')
      : { dash, res: resumenTab, ped: pedTab, age: ageTab, tra: () => `${card('Transportistas', 'efectividad de entrega por transportista asignado', tablaG(D.cou, colsG))}${card('Almacenes', 'por almacén de salida', tablaG(D.alm, colsG))}`, nov: novTab, ren: renTab, cob: cobTab, con: conTab }[st.tab](D);
    el.innerHTML = `<div class="ac"><div class="ac-top"><div class="ac-tabs">${TABS.map(([k, l]) => `<button data-tab="${k}" class="${st.tab === k ? 'on' : ''}">${l}</button>`).join('')}</div><div class="ac-live"><span class="${st.cargando ? 'cg' : st.error ? 'er' : ''}"></span>${st.cargando ? 'Actualizando…' : st.error ? 'Sin conexión' : st.ult ? 'En vivo · ' + new Date(st.ult).toLocaleTimeString('es-PE') : 'En vivo'}<button class="ac-bt" id="ac-ref">↻</button></div></div>
      ${st.tab === 'dash' ? '' : `<div class="ac-sub">${sel('ac-per', PERS, st.per)}</div>`}${st.tab !== 'con' && D && st.error ? `<div class="ac-c"><p class="t-rojo">⚠ ${esc(st.error)}</p></div>` : ''}${cuerpo}</div>`;
    enlazar(el);
  }
  function enlazar(el) {
    el.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { st.tab = b.dataset.tab; st.prob = null; pintar(); cargarExtra(); });
    const per = $('#ac-per'); if (per) per.onchange = () => { st.per = per.value; st.pag = 1; st.lkey = ''; st.d = null; cargar(); };
    const rf = $('#ac-ref'); if (rf) rf.onclick = () => { st.lkey = ''; cargar(); };
    el.querySelectorAll('[data-seg]').forEach(b => b.onclick = () => { st.seg = b.dataset.seg; pintar(); });
    el.querySelectorAll('[data-sub]').forEach(b => b.onclick = () => { st.sub = b.dataset.sub; st.prob = null; pintar(); cargarExtra(); });
    const filt = (id, k) => { const i = $('#' + id); if (!i) return; const ap = () => { st.fl[k] = i.value.trim(); st.pag = 1; st.lkey = ''; cargarExtra(); }; if (i.tagName === 'SELECT') i.onchange = ap; else i.onkeydown = e => { if (e.key === 'Enter') ap(); }; };
    [['f-num', 'num'], ['f-tel', 'tel'], ['f-dist', 'dist'], ['f-ent', 'ent'], ['f-call', 'call'], ['f-tipo', 'tipo']].forEach(a => filt(...a));
    const pa = $('#pg-a'), ps = $('#pg-s'); if (pa) pa.onclick = () => { st.pag--; cargarExtra(); }; if (ps) ps.onclick = () => { st.pag++; cargarExtra(); };
    el.querySelectorAll('[data-det]').forEach(b => b.onclick = () => detalle(b.dataset.det));
  }
  async function detalle(num) {
    openInfo(`<h2>Pedido ${esc(num)}</h2><p class="sub">Cargando…</p>`);
    try { const d = await ex('get_order', { orderNumber: String(num) }); const f = (o, p = '') => Object.entries(o || {}).flatMap(([k, v]) => (v && typeof v === 'object' ? (Array.isArray(v) ? v.map((x, i) => (esObj(x) ? f(x, `${p}${k} ${i + 1} · `) : [[`${p}${k}`, String(x)]])).flat() : f(v, `${p}${k} · `)) : [[`${p}${k}`, v == null ? '' : String(v)]]));
      openInfo(`<h2>Pedido ${esc(num)}</h2><div class="list">${f(d).filter(r => r[1] !== '').map(([k, v]) => `<div class="it"><div class="it-h"><span>${esc(k)}</span><b>${esc(ESTADO[v] ? ESTADO[v][0] : CALL[v] || TRACK[v] || TIPO[v] || v)}</b></div></div>`).join('')}</div>`);
    } catch (e) { openInfo(`<h2>Pedido ${esc(num)}</h2><p class="neg">⚠ ${esc(e.message)}</p>`); }
  }
  function mostrar() {
    if (!st.d && !st.cargando) cargar(); else pintar();
    clearInterval(st.timer); st.timer = setInterval(() => { if (activa() && !document.hidden && !st.cargando) { st.lkey = ''; cargar(); } }, 60000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden && activa() && Date.now() - st.ult > 45000) cargar(); }, { once: true });
  }
  window.AdminAli = { vista: () => { mostrar(); return true; } };
  if ((location.hash || '').slice(1) === 'adminali') render();
})();
