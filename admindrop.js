'use strict';
/* DROPOX — Admin Drop: panel EN VIVO con la API de Dropi (solo lectura), con las mismas funciones que Admin Aliclik.
   Sección independiente: solo usa datos de Dropi. Todo sale de /api/dropi (puente seguro; el token vive solo en Vercel).
   Dropi no calcula resúmenes: aquí se piden los pedidos del período y todo se calcula en el panel. */
(() => {
  const CATS = { entregado: ['Entregado', 'verde'], devolucion: ['Devolución', 'rojo'], cancelado: ['Cancelado', 'gris'], novedad: ['Novedad', 'naranja'], oficina: ['En oficina', 'azul'], sindespachar: ['Sin despachar', 'gris'], proceso: ['En proceso', 'azul'] };
  const PERS = { hoy: 'Hoy', ayer: 'Ayer', '7d': 'Últimos 7 días', '30d': 'Últimos 30 días', mes: 'Este mes', mesp: 'Mes anterior', '90d': 'Últimos 90 días' };
  const TABS = [['dash', '📊 Dashboard'], ['res', '🧾 Resumen'], ['ped', '📦 Pedidos'], ['ofi', '🏢 Oficina'], ['tra', '🚚 Transportistas'], ['nov', '🔔 Novedades'], ['ren', '📈 Rendimiento'], ['cob', '💳 Cobros'], ['con', '🔌 Conexión']];
  const st = { tab: 'dash', per: 'mes', O: null, cap: false, cargando: false, error: '', falta: false, ult: 0, raw: {}, seg: 'monto', q: '', fe: '', ft: '', pag: 1, timer: null };

  const z = n => String(n).padStart(2, '0');
  const iso = d => `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`;
  const mas = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
  const rango = p => { const t = new Date(); t.setHours(12); const y = t.getFullYear(), m = t.getMonth();
    if (p === 'hoy') return [iso(t), iso(t)]; if (p === 'ayer') return [iso(mas(t, -1)), iso(mas(t, -1))]; if (p === '7d') return [iso(mas(t, -6)), iso(t)]; if (p === '30d') return [iso(mas(t, -29)), iso(t)];
    if (p === 'mes') return [iso(new Date(y, m, 1, 12)), iso(t)]; if (p === 'mesp') return [iso(new Date(y, m - 1, 1, 12)), iso(new Date(y, m, 0, 12))]; return [iso(mas(t, -89)), iso(t)]; };
  let MON = 'S/';
  const sol = v => MON + ' ' + (Number(v) || 0).toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const ent = v => (Number(v) || 0).toLocaleString('es-PE');
  const pc = v => (v == null || !isFinite(v) ? '—' : v.toFixed(1).replace('.0', '') + '%');
  const nz = s => String(s == null ? '' : s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const bonito = s => { const t = String(s || '').trim(); return t && t === t.toUpperCase() ? t.toLowerCase().replace(/(^|\s)\S/g, c => c.toUpperCase()) : t; };
  const f2 = f => (f ? f.slice(8, 10) + '/' + f.slice(5, 7) : '');

  // ── lectura flexible de las respuestas de Dropi ──
  const esObj = x => x && typeof x === 'object' && !Array.isArray(x);
  const plano = o => { const r = {}; (function f(x, pre) { if (!esObj(x)) return; for (const k of Object.keys(x)) { if (esObj(x[k])) f(x[k], pre + k + '_'); else if (!Array.isArray(x[k])) { if (pre) r[pre + k] = x[k]; if (!(k in r)) r[k] = x[k]; } } })(o, ''); return r; };
  const buscaArr = d => { if (Array.isArray(d)) return d; if (!esObj(d)) return []; for (const k of ['items', 'orders', 'objects', 'data', 'results']) if (Array.isArray(d[k])) return d[k]; for (const k of Object.keys(d)) if (Array.isArray(d[k]) && d[k].some(esObj)) return d[k]; for (const k of Object.keys(d)) if (esObj(d[k])) { const r = buscaArr(d[k]); if (r.length) return r; } return []; };
  const kk = (f, ...res) => Object.keys(f).find(k => res.every(r => r.test(k)));
  const gs = (f, ...res) => { const k = kk(f, ...res); return k === undefined || f[k] == null ? '' : String(f[k]); };
  const gn = (f, ...res) => { const k = kk(f, ...res); return k === undefined ? 0 : Number(f[k]) || 0; };
  function categoria(e) { const t = nz(e);
    if (/entreg/.test(t) && !/no entreg/.test(t)) return 'entregado'; if (/devol|rechaz|retorn/.test(t)) return 'devolucion'; if (/cancel|anulad/.test(t)) return 'cancelado';
    if (/novedad|incidenc|solucion/.test(t)) return 'novedad'; if (/oficina|reclamo|recoger/.test(t)) return 'oficina'; if (/pendient|sin despach|por despach|confirmaci|prepar|nuevo/.test(t)) return 'sindespachar'; return 'proceso'; }
  function normalizar(o) {
    const f = plano(o), prods = (Array.isArray(o.order_details) ? o.order_details : Array.isArray(o.items) ? o.items : Array.isArray(o.products) ? o.products : []).filter(esObj);
    const estado = gs(f, /^status$/i) || gs(f, /^estado$/i) || gs(f, /status/i) || '', mon = gs(f, /currency|moneda/i);
    if (/COP/i.test(mon)) MON = '$'; else if (/PEN|SOL/i.test(mon)) MON = 'S/';
    const cli = (gs(f, /^(customer_)?name$/i) + ' ' + gs(f, /surname|last_?name|apellido/i)).trim() || gs(f, /client|customer/i);
    const total = gn(f, /^total_order$|^total$|total_amount|^amount$/i) || gn(f, /total/i);
    return { id: gs(f, /^order_?id$|^id$/i), fecha: (gs(f, /created_at|^date$|fecha/i) || '').slice(0, 10), act: (gs(f, /updated_at|status_date/i) || '').slice(0, 10), estado, cat: categoria(estado), cli, tel: gs(f, /phone|telefono|celular/i),
      ciu: gs(f, /city|ciudad/i), dep: gs(f, /department|departamento|^state/i), car: gs(f, /distribution_company.*name|carrier|transportadora|shipping_company/i) || gs(f, /distribution_company/i), guia: gs(f, /tracking|guia|shipping_guide/i),
      total, prov: gs(f, /supplier.*name|provider|proveedor|store.*name/i), prod: prods[0] ? (plano(prods[0]).name || plano(prods[0]).product_name || '') : gs(f, /product/i),
      flete: gn(f, /shipping_amount|flete|shipping_cost/i), costo: gn(f, /supplier.*(price|total|amount|cost)|costo_proveedor/i), util: gn(f, /profit|ganancia|utilidad|earning/i), dir: gs(f, /address|direccion/i) };
  }

  // ── conexión ──
  async function ex(tool, args) {
    const tk = window.Nube && Nube.activo ? await Nube.token() : null;
    if (!tk) throw Object.assign(new Error('Inicia sesión para ver Dropi.'), { sesion: true });
    const r = await fetch('/api/dropi', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + tk }, body: JSON.stringify({ tool, args }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.ok) throw Object.assign(new Error(j.error || 'No se pudo consultar Dropi.'), { falta: !!j.falta, code: r.status });
    st.raw[tool + ':' + JSON.stringify(args).slice(0, 80)] = j.data; return j.data;
  }
  const activa = () => location.hash.slice(1) === 'admindrop';
  async function cargar() {
    if (st.cargando) return; st.cargando = true; st.error = ''; pintar();
    const [from, to] = rango(st.per), hasta = iso(mas(new Date(to + 'T12:00:00'), 1)); let todos = [], cap = false;
    try {
      for (let i = 0; i < 10; i++) { const d = await ex('list_orders', { from, until: hasta, start: i * 100, result_number: 100 }), L = buscaArr(d); todos = todos.concat(L); if (L.length < 100) break; if (i === 9) cap = true; }
      const vistos = new Set(); st.O = todos.map(normalizar).filter(o => (o.id ? !vistos.has(o.id) && vistos.add(o.id) : true));
      st.cap = cap; st.ult = Date.now(); st.falta = false;
    } catch (e) { st.error = e.message; st.falta = !!e.falta; }
    st.cargando = false; if (activa()) pintar();
  }
  const cfg = () => (S.admindrop = S.admindrop || { costoDevol: 0 });

  // ── cálculos ──
  function calc(O) {
    const c = k => O.filter(o => o.cat === k), E = c('entregado'), D = c('devolucion'), C = c('cancelado'), N = c('novedad'), F = c('oficina'), SD = c('sindespachar'), P = c('proceso');
    const sum = (L, k) => L.reduce((a, o) => a + (o[k] || 0), 0), curso = O.filter(o => ['proceso', 'novedad', 'oficina', 'sindespachar'].includes(o.cat));
    const ventas = sum(E, 'total'), util = sum(E, 'util') || (E.some(o => o.costo) ? ventas - sum(E, 'costo') - sum(E, 'flete') : null), ev = E.length + D.length;
    const cd = Number(cfg().costoDevol) || 0;
    return { E, D, C, N, F, SD, P, curso, ventas, util, ticket: E.length ? ventas / E.length : 0, tasa: ev ? E.length / ev * 100 : null, porCobrar: sum(curso, 'total'), valDev: sum(D, 'total'),
      utilEsp: sum(curso, 'util') || null, utilEnt: util != null && E.length ? util / E.length : null, descDev: cd ? cd * D.length : null, utilNeta: util != null && cd ? util - cd * D.length : null,
      entDias: (() => { const x = E.filter(o => o.fecha && o.act).map(o => (new Date(o.act) - new Date(o.fecha)) / 864e5).filter(v => v >= 0 && v < 90); return x.length ? x.reduce((a, b) => a + b, 0) / x.length : null; })() };
  }
  const agg = (O, fn) => { const m = {}; O.forEach(o => { const k = fn(o) || '(sin dato)', g = m[k] || (m[k] = { k, n: 0, ent: 0, dev: 0, can: 0, proc: 0, monto: 0, entM: 0, util: 0 }); g.n++; g.monto += o.total; if (o.cat === 'entregado') { g.ent++; g.entM += o.total; g.util += o.util; } else if (o.cat === 'devolucion') g.dev++; else if (o.cat === 'cancelado') g.can++; else g.proc++; });
    return Object.values(m).map(g => ({ ...g, tasa: g.ent + g.dev ? g.ent / (g.ent + g.dev) * 100 : null })).sort((a, b) => b.n - a.n); };
  const nivel = r => (r == null ? ['Sin datos', 'gris'] : r >= 85 ? ['Óptimo', 'verde'] : r >= 75 ? ['Bueno', 'verde'] : r >= 70 ? ['Medio', 'naranja'] : ['Crítico', 'rojo']);

  // ── piezas visuales ──
  const tile = (ic, l, v, sub, tono) => `<div class="ac-t ${tono ? 'tn-' + tono : ''}"><small>${ic ? ic + ' ' : ''}${esc(l)}</small><b>${v}</b>${sub ? `<em>${sub}</em>` : ''}</div>`;
  const chip = c => { const x = CATS[c] || [c, 'gris']; return `<span class="ac-chip c-${x[1]}">${esc(x[0])}</span>`; };
  const barras = (it, fm) => { const mx = Math.max(1, ...it.map(i => i.v)); return `<div class="ac-bars">${it.map(i => `<div class="ac-b" title="${esc(i.l)}: ${fm(i.v)}"><i style="height:${Math.max(i.v ? 1.5 : .6, i.v / mx * 100)}%"></i></div>`).join('')}</div><div class="ac-bx"><span>${esc(it[0] ? it[0].l : '')}</span><span>${esc(it.length ? it[it.length - 1].l : '')}</span></div>`; };
  const barrasH = it => { const mx = Math.max(1, ...it.map(i => i.v)); return it.length ? `<div class="ac-bh">${it.map(i => `<div><span>${esc(i.l)}</span><div><i style="width:${i.v / mx * 100}%"></i></div><b>${ent(i.v)}</b></div>`).join('')}</div>` : '<div class="ac-vacio">Sin datos.</div>'; };
  const dona = filas => { const tot = filas.reduce((s, r) => s + r.n, 0), R = 52, C = 2 * Math.PI * R, col = { verde: '#22c55e', azul: '#a78bfa', naranja: '#f59e0b', rojo: '#ef4444', gris: '#94a3b8' }; let off = 0;
    const arcs = filas.map(r => { const len = r.n / (tot || 1) * C, a = `<circle r="${R}" cx="70" cy="70" fill="none" stroke="${col[(CATS[r.cat] || [0, 'gris'])[1]]}" stroke-width="20" stroke-dasharray="${Math.max(0, len - 1.2)} ${C}" stroke-dashoffset="${-off}" transform="rotate(-90 70 70)"/>`; off += len; return a; }).join('');
    return `<div class="ac-dona"><svg viewBox="0 0 140 140"><circle r="${R}" cx="70" cy="70" fill="none" style="stroke:var(--tile)" stroke-width="20"/>${arcs}<text x="70" y="74" text-anchor="middle" font-size="20" font-weight="800" style="fill:var(--ink)">${ent(tot)}</text></svg></div>`; };
  const semaforo = filas => (filas.length ? filas.slice(0, 8).map(r => { const lv = nivel(r.tasa), t = r.n || 1;
    return `<div class="ac-sem"><div class="ac-sh"><span class="ac-dot d-${lv[1]}"></span><b>${esc(bonito(r.k))}</b><span class="ac-chip c-${lv[1]}">${lv[0]}</span><strong class="t-${lv[1]}">${pc(r.tasa)}</strong></div>
      <div class="ac-stk"><i style="width:${r.ent / t * 100}%;background:#22c55e"></i><i style="width:${r.dev / t * 100}%;background:#ef4444"></i><i style="width:${(r.proc + r.can) / t * 100}%;background:#a78bfa"></i></div>
      <div class="ac-ss"><span>Pedidos <b>${ent(r.n)}</b></span><span>Entregados <b>${ent(r.ent)}</b></span><span>Devueltos <b>${ent(r.dev)}</b></span><span>Recaudo <b>${sol(r.entM)}</b></span></div></div>`; }).join('') + '<div class="ac-leg"><span><u style="background:#22c55e"></u>Entregado</span><span><u style="background:#ef4444"></u>Devolución</span><span><u style="background:#a78bfa"></u>En proceso / cancelado</span></div>' : '<div class="ac-vacio">Sin datos en este período.</div>');
  const tablaPed = L => (L.length ? `<div class="ac-tw"><table class="ac-tb"><thead><tr><th>#</th><th>Estado</th><th>Cliente</th><th>Ciudad</th><th>Transportadora</th><th>Guía</th><th class="r">Total</th><th>Fecha</th><th></th></tr></thead><tbody>${L.map(o => `<tr><td class="mono">${esc(o.id)}</td><td>${chip(o.cat)} <small class="ac-mut">${esc(bonito(o.estado))}</small></td><td>${esc(o.cli)}</td><td>${esc([o.ciu, o.dep].filter(Boolean).join(', '))}</td><td>${esc(o.car)}</td><td class="mono">${esc(o.guia)}</td><td class="r"><b>${sol(o.total)}</b></td><td>${esc(f2(o.fecha))}</td><td><button class="ac-bt" data-det="${esc(o.id)}">Ver</button></td></tr>`).join('')}</tbody></table></div>` : '<div class="ac-vacio">No hay pedidos para mostrar.</div>');
  const tablaG = (filas, cols) => (filas.length ? `<div class="ac-tw"><table class="ac-tb"><thead><tr>${cols.map(c => `<th class="${c[2] ? 'r' : ''}">${c[0]}</th>`).join('')}</tr></thead><tbody>${filas.map(r => `<tr>${cols.map(c => `<td class="${c[2] ? 'r' : ''}">${c[1](r)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>` : '<div class="ac-vacio">Sin datos en este período.</div>');
  const colsG = [['Nombre', r => `<b>${esc(bonito(r.k))}</b>`], ['Pedidos', r => ent(r.n), 1], ['Entregados', r => ent(r.ent), 1], ['Devueltos', r => ent(r.dev), 1], ['Efectividad', r => { const lv = nivel(r.tasa); return `<span class="ac-chip c-${lv[1]}">${pc(r.tasa)} · ${lv[0]}</span>`; }, 1], ['Recaudo', r => sol(r.entM), 1]];
  const card = (t, sub, body, extra = '') => `<div class="ac-c"><div class="ac-ch"><div><h3>${t}</h3>${sub ? `<p>${sub}</p>` : ''}</div>${extra}</div>${body}</div>`;
  const sel = (id, opts, v) => `<select id="${id}" class="ac-in">${Object.entries(opts).map(([k, l]) => `<option value="${esc(k)}" ${k === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
  const porDia = O => { const m = {}; O.forEach(o => { if (!o.fecha) return; const g = m[o.fecha] || (m[o.fecha] = { f: o.fecha, n: 0, ent: 0, entM: 0, monto: 0 }); g.n++; g.monto += o.total; if (o.cat === 'entregado') { g.ent++; g.entM += o.total; } }); return Object.values(m).sort((a, b) => a.f.localeCompare(b.f)); };
  const porSem = O => { const m = {}; O.forEach(o => { if (!o.fecha) return; const d = new Date(o.fecha + 'T12:00:00'), l = iso(mas(d, -((d.getDay() + 6) % 7))), g = m[l] || (m[l] = { f: l, n: 0, entM: 0 }); g.n++; if (o.cat === 'entregado') g.entM += o.total; }); return Object.values(m).sort((a, b) => a.f.localeCompare(b.f)); };

  // ── pestañas ──
  function dash(O, K) {
    const dd = porDia(O), sem = porSem(O), s = st.seg === 'monto', fm = s ? sol : ent;
    return `<div class="ac-row2"><div class="ac-c ac-per"><small>PERÍODO</small><b>Dropi</b>${sel('ac-per', PERS, st.per)}</div>
      <div class="ac-hero"><small>${K.util != null ? 'UTILIDAD DE ENTREGADOS' : 'VENTAS ENTREGADAS'} · DROPI</small><div class="n">${sol(K.util != null ? K.util : K.ventas)}</div><span>${K.util != null ? 'lo cobrado − costo del proveedor − flete, sin descontar anuncios' : 'monto cobrado de pedidos entregados'} · ${esc(PERS[st.per])}</span></div></div>
    <div class="ac-g4">${tile('', 'Ventas entregadas', sol(K.ventas), `${ent(K.E.length)} entregados`, 'azul')}${tile('', 'Ticket promedio', sol(K.ticket), 'por pedido entregado', 'azul')}${tile('', 'Pedidos', ent(O.length), `${ent(K.curso.length)} en curso`, 'azul')}${tile('', 'Tasa de entrega', pc(K.tasa), `${ent(K.D.length)} devueltos`, K.tasa != null && K.tasa < 70 ? 'naranja' : 'verde')}
      ${tile('', 'Cancelados', ent(K.C.length), 'pedidos cancelados', 'gris')}${tile('', 'Por cobrar', sol(K.porCobrar), 'pedidos en curso', 'azul')}${tile('', 'Utilidad esperada', K.utilEsp != null ? sol(K.utilEsp) : '—', 'de lo que va en curso (estimada)', 'verde')}${tile('', 'Utilidad por entregado', K.utilEnt != null ? sol(K.utilEnt) : '—', 'promedio, sin anuncios', 'verde')}
      ${tile('', 'Devueltos', `<span class="t-rojo">${ent(K.D.length)}</span>`, `${pc(K.tasa == null ? null : 100 - K.tasa)} de los que ya tuvieron resultado`, 'rojo')}${tile('', 'Descuento por devueltos', K.descDev != null ? sol(K.descDev) : '—', K.descDev != null ? 'costo por devolución × devueltos' : 'configura el costo por devolución en Conexión', 'gris')}${tile('', 'Utilidad descontando devueltos', K.utilNeta != null ? sol(K.utilNeta) : '—', K.utilNeta != null ? 'utilidad − descuento' : 'necesita el costo por devolución', 'gris')}${tile('', 'Valor de lo devuelto', sol(K.valDev), 'lo que se cobraría si no se hubieran devuelto', 'rojo')}</div>
    <div class="ac-c ac-sg"><small>GRÁFICOS POR</small><div class="ac-seg">${[['monto', 'Ventas'], ['ped', 'Pedidos']].map(([k, l]) => `<button data-seg="${k}" class="${st.seg === k ? 'on' : ''}">${l}</button>`).join('')}</div></div>
    <div class="ac-row2b">${card('Por día', `${s ? 'Ventas entregadas' : 'Pedidos'} · ${esc(PERS[st.per])}`, dd.length ? barras(dd.map(x => ({ l: f2(x.f), v: s ? x.entM : x.n })), fm) : '<div class="ac-vacio">Sin datos.</div>')}${card('Por semana', `${s ? 'Ventas entregadas' : 'Pedidos'} por semana`, sem.length ? barras(sem.map(x => ({ l: f2(x.f), v: s ? x.entM : x.n })), fm) : '<div class="ac-vacio">Sin datos.</div>')}</div>`;
  }
  function resumenTab(O, K) {
    const atenc = O.filter(o => o.cat === 'novedad' || o.cat === 'oficina').sort((a, b) => (a.act || a.fecha).localeCompare(b.act || b.fecha));
    const est = agg(O, o => o.estado).sort((a, b) => b.n - a.n).map(g => ({ ...g, cat: categoria(g.k) }));
    return `<div class="ac-g3"><div class="ac-al a-or"><b>${ent(K.N.length)}</b><span>Novedades por resolver</span><small>incidencias con la transportadora</small></div><div class="ac-al a-rd"><b>${ent(K.F.length)}</b><span>En oficina por recoger</span><small>pedidos esperando al cliente</small></div><div class="ac-al a-bl"><b>${ent(K.SD.length)}</b><span>Sin despachar</span><small>pendientes / en preparación</small></div></div>
    <div class="ac-g5">${tile('📦', 'Pedidos totales', `<span class="t-azul">${ent(O.length)}</span>`, `${ent(K.curso.length)} en curso`)}${tile('💰', 'Recaudo total', sol(K.ventas), 'pedidos entregados')}${tile('📈', 'Utilidad entregada', K.util != null ? `<span class="t-verde">${sol(K.util)}</span>` : '—', K.util != null && K.ventas ? `margen ${pc(K.util / K.ventas * 100)}` : 'sin datos de costo')}${tile('✅', 'Entregados', `<span class="t-verde">${ent(K.E.length)} · ${pc(O.length ? K.E.length / O.length * 100 : null)}</span>`, `${sol(K.ventas)} recaudado`)}${tile('↩', 'Devoluciones', `<span class="t-rojo">${ent(K.D.length)} · ${pc(K.tasa == null ? null : 100 - K.tasa)}</span>`, 'tasa de devolución')}
      ${tile('⏳', 'En proceso', `<span class="t-azul">${ent(K.P.length)}</span>`, 'recolectado / guía / ruta')}${tile('🔔', 'Novedades', `<span class="t-or">${ent(K.N.length)}</span>`, 'incidencias por resolver')}${tile('💳', 'Por cobrar', `<span class="t-azul">${sol(K.porCobrar)}</span>`, `${ent(K.curso.length)} en tránsito`)}${tile('🕒', 'Entrega prom.', K.entDias == null ? '—' : K.entDias.toFixed(1) + ' días', 'del pedido a la entrega')}${tile('📉', 'Pérdida devol.', sol(K.descDev || 0), 'flete de devoluciones')}</div>
    ${card('⚠ Pedidos que requieren atención', 'novedades y pedidos en oficina, los más antiguos primero', atenc.length ? tablaPed(atenc.slice(0, 8)) : '<div class="ac-vacio">Nada pendiente. 🎉</div>', atenc.length ? `<span class="ac-mut">${atenc.length} pedidos</span>` : '')}
    <div class="ac-row2b">${card('🚦 Semáforo de transportadoras', 'efectividad = entregados ÷ (entregados + devueltos)', semaforo(agg(O, o => o.car)))}${card('Pedidos por estado', '', `<div class="ac-dwrap">${dona(est)}<div>${est.slice(0, 10).map(r => `<div class="ac-dr">${chip(r.cat)}<small class="ac-mut">${esc(bonito(r.k))}</small><span>${ent(r.n)}</span></div>`).join('') || '<div class="ac-vacio">Sin datos.</div>'}</div></div>`)}</div>
    ${card('Tendencia diaria', 'pedidos y recaudo por día', tendencia(porDia(O)))}
    <div class="ac-row2c">${card('Pedidos por departamento', '', barrasH(agg(O, o => o.dep).slice(0, 12).map(x => ({ l: bonito(x.k), v: x.n }))))}${card('🏆 Productos más vendidos', '', topProd(O))}</div>
    ${card('Pedidos y proveedores', 'últimos pedidos del período', tablaPed(O.slice(0, 12)))}`;
  }
  const topProd = O => { const m = {}; O.filter(o => o.cat !== 'cancelado' && o.prod).forEach(o => { const g = m[o.prod] || (m[o.prod] = { k: o.prod, n: 0, monto: 0 }); g.n++; g.monto += o.total; }); const L = Object.values(m).sort((a, b) => b.n - a.n).slice(0, 8); return L.length ? L.map((x, i) => `<div class="ac-top"><i>${i + 1}</i><span>${esc(x.k).slice(0, 60)}</span><b>${ent(x.n)}</b><small>${sol(x.monto)}</small></div>`).join('') : '<div class="ac-vacio">Sin productos.</div>'; };
  const tendencia = dd => { if (!dd.length) return '<div class="ac-vacio">Sin datos.</div>'; const mx = Math.max(1, ...dd.map(x => x.n)), mm = Math.max(1, ...dd.map(x => x.entM)), n = dd.length, pts = dd.map((x, i) => `${((i + .5) / n * 100).toFixed(2)},${(100 - x.entM / mm * 92 - 4).toFixed(2)}`).join(' ');
    return `<div class="ac-tend"><div class="ac-bars">${dd.map(x => `<div class="ac-b" title="${esc(f2(x.f))}: ${x.n} pedidos · ${sol(x.entM)}"><i style="height:${Math.max(x.n ? 2 : .6, x.n / mx * 100)}%"></i></div>`).join('')}<svg viewBox="0 0 100 100" preserveAspectRatio="none"><polyline points="${pts}" fill="none" stroke="#22c55e" stroke-width="2" vector-effect="non-scaling-stroke"/></svg></div><div class="ac-bx"><span>${esc(f2(dd[0].f))}</span><span>${esc(f2(dd[n - 1].f))}</span></div><div class="ac-leg"><span><u style="background:#8b5cf6"></u>Pedidos (máx. ${ent(mx)})</span><span><u style="background:#22c55e"></u>Recaudo (máx. ${sol(mm)})</span></div></div>`; };
  function pedTab(O) {
    const q = nz(st.q).trim(), L = O.filter(o => (!st.fe || o.cat === st.fe) && (!st.ft || o.car === st.ft) && (!q || nz([o.id, o.cli, o.guia, o.ciu, o.tel].join(' ')).includes(q))), pg = st.pag, tot = L.length;
    const cars = [...new Set(O.map(o => o.car).filter(Boolean))].sort();
    return card('Pedidos', `${esc(PERS[st.per])} · ${ent(tot)} pedidos`, `<div class="ac-fil"><input id="f-q" class="ac-in" placeholder="Buscar por número, cliente, guía o ciudad…" value="${esc(st.q)}">${sel('f-e', { '': 'Todos los estados', ...Object.fromEntries(Object.entries(CATS).map(([k, v]) => [k, v[0]])) }, st.fe)}${sel('f-t', { '': 'Todas las transportadoras', ...Object.fromEntries(cars.map(c => [c, bonito(c)])) }, st.ft)}</div>${tablaPed(L.slice((pg - 1) * 50, pg * 50))}
      <div class="ac-pg"><button class="ac-bt" id="pg-a" ${pg <= 1 ? 'disabled' : ''}>← Anterior</button><span>Página ${pg} de ${Math.max(1, Math.ceil(tot / 50))}</span><button class="ac-bt" id="pg-s" ${pg * 50 >= tot ? 'disabled' : ''}>Siguiente →</button></div>`);
  }
  const ofiTab = (O, K) => card('En oficina', 'pedidos esperando que el cliente los recoja', K.F.length ? tablaPed(K.F.sort((a, b) => (a.act || a.fecha).localeCompare(b.act || b.fecha))) : '<div class="ac-vacio">No hay pedidos en oficina. 🎉</div>');
  const traTab = O => `${card('Transportadoras', 'efectividad de entrega por transportadora', tablaG(agg(O, o => o.car), colsG))}${card('Proveedores', 'efectividad por proveedor', tablaG(agg(O, o => o.prov), colsG))}`;
  const novTab = (O, K) => card('Novedades', 'incidencias con la transportadora, las más antiguas primero', K.N.length ? tablaPed(K.N.sort((a, b) => (a.act || a.fecha).localeCompare(b.act || b.fecha))) : '<div class="ac-vacio">No hay novedades. 🎉</div>');
  const renTab = O => `${card('Efectividad por departamento', 'zonas con peor entrega: conviene cobrar anticipado', tablaG(agg(O, o => o.dep).sort((a, b) => (a.tasa ?? 101) - (b.tasa ?? 101)), colsG))}${card('Efectividad por ciudad', '', tablaG(agg(O, o => o.ciu).slice(0, 25), colsG))}`;
  const cobTab = (O, K) => `<div class="ac-g4">${tile('💰', 'Cobrado', sol(K.ventas), `${ent(K.E.length)} pedidos entregados`, 'verde')}${tile('⏳', 'Por cobrar', sol(K.porCobrar), `${ent(K.curso.length)} pedidos en curso`, 'azul')}${tile('↩', 'Valor devuelto', sol(K.valDev), `${ent(K.D.length)} devoluciones`, 'rojo')}${tile('📈', 'Utilidad entregada', K.util != null ? sol(K.util) : '—', 'sin descontar anuncios', 'verde')}</div>
    ${card('Cobros por día', 'pedidos entregados por día', tablaG(porDia(O).filter(x => x.ent).reverse(), [['Día', r => esc(f2(r.f))], ['Entregados', r => ent(r.ent), 1], ['Recaudo', r => sol(r.entM), 1]]))}`;
  const conTab = () => { const ks = Object.keys(st.raw);
    return `${card('Conexión con Dropi', 'API de solo lectura · en vivo', `<div class="ac-con"><div>${st.error ? `<p class="t-rojo">⚠ ${esc(st.error)}</p>` : st.ult ? `<p class="t-verde">🟢 Conectado · actualizado ${new Date(st.ult).toLocaleTimeString('es-PE')}${st.cap ? ' · se muestran los primeros 1,000 pedidos del período' : ''}</p>` : '<p>Sin conectar todavía.</p>'}
      <ol><li>En Vercel → Settings → Environment Variables agrega <code>DROPI_TOKEN</code> con tu token (Sensitive). <b>Nunca lo pegues en el chat.</b></li><li>Agrega también <code>DROPI_URL</code> con la dirección del servidor de Dropi que te dieron junto al token.</li><li>Haz <b>Redeploy</b> y recarga el panel.</li></ol></div></div>
      <div class="field" style="max-width:320px"><label>Costo por devolución (S/ por pedido devuelto)</label><input id="dd-dev" type="number" min="0" step="any" value="${Number(cfg().costoDevol) || 0}"><div class="note">Se usa para «Descuento por devueltos» y «Utilidad descontando devueltos».</div></div>`)}
      ${card('Respuestas del servidor', 'sirven para revisar que cada dato llegue bien', ks.length ? ks.slice(0, 6).map(k => `<details class="ac-raw"><summary>${esc(k.slice(0, 90))}</summary><pre>${esc(JSON.stringify(st.raw[k], null, 1).slice(0, 2500))}</pre></details>`).join('') : '<div class="ac-vacio">Todavía no hay respuestas.</div>')}`; };

  function pintar() {
    const el = $('#view'); if (!el || !activa()) return;
    const O = st.O, K = O ? calc(O) : null;
    const cuerpo = !O ? (st.falta ? `<div class="ac-c"><b>⚪ Falta conectar Dropi</b><p class="ac-mut">Agrega <code>DROPI_TOKEN</code> y <code>DROPI_URL</code> en Vercel (Settings → Environment Variables), haz Redeploy y recarga. No pegues el token en el chat.</p></div>` : st.error ? `<div class="ac-c"><p class="t-rojo">⚠ ${esc(st.error)}</p></div>` : '<div class="ac-c ac-vacio">Cargando datos en vivo de Dropi…</div>')
      : { dash: () => dash(O, K), res: () => resumenTab(O, K), ped: () => pedTab(O), ofi: () => ofiTab(O, K), tra: () => traTab(O), nov: () => novTab(O, K), ren: () => renTab(O), cob: () => cobTab(O, K), con: conTab }[st.tab]();
    el.innerHTML = `<div class="ac"><div class="ac-top"><div class="ac-tabs">${TABS.map(([k, l]) => `<button data-tab="${k}" class="${st.tab === k ? 'on' : ''}">${l}</button>`).join('')}</div><div class="ac-live"><span class="${st.cargando ? 'cg' : st.error ? 'er' : ''}"></span>${st.cargando ? 'Actualizando…' : st.error ? 'Sin conexión' : st.ult ? 'En vivo · ' + new Date(st.ult).toLocaleTimeString('es-PE') : 'En vivo'}<button class="ac-bt" id="ac-ref">↻</button></div></div>
      ${st.tab === 'dash' || !O ? '' : `<div class="ac-sub">${sel('ac-per', PERS, st.per)}</div>`}${st.tab !== 'con' && O && st.error ? `<div class="ac-c"><p class="t-rojo">⚠ ${esc(st.error)}</p></div>` : ''}${st.cap && st.tab !== 'con' && O ? '<div class="ac-c ac-mut">Se muestran los primeros 1,000 pedidos del período. Elige un período más corto para ver todos.</div>' : ''}${cuerpo}</div>`;
    enlazar(el);
  }
  function enlazar(el) {
    el.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { st.tab = b.dataset.tab; st.pag = 1; pintar(); });
    const per = $('#ac-per'); if (per) per.onchange = () => { st.per = per.value; st.pag = 1; st.O = null; cargar(); };
    const rf = $('#ac-ref'); if (rf) rf.onclick = () => cargar();
    el.querySelectorAll('[data-seg]').forEach(b => b.onclick = () => { st.seg = b.dataset.seg; pintar(); });
    const q = $('#f-q'); if (q) q.onkeydown = e => { if (e.key === 'Enter') { st.q = q.value; st.pag = 1; pintar(); } };
    const fe = $('#f-e'); if (fe) fe.onchange = () => { st.fe = fe.value; st.pag = 1; pintar(); }; const ft = $('#f-t'); if (ft) ft.onchange = () => { st.ft = ft.value; st.pag = 1; pintar(); };
    const pa = $('#pg-a'), ps = $('#pg-s'); if (pa) pa.onclick = () => { st.pag--; pintar(); }; if (ps) ps.onclick = () => { st.pag++; pintar(); };
    const dv = $('#dd-dev'); if (dv) dv.onchange = () => { cfg().costoDevol = Math.max(0, Number(dv.value) || 0); Store.save(); toast('Guardado'); };
    el.querySelectorAll('[data-det]').forEach(b => b.onclick = () => detalle(b.dataset.det));
  }
  async function detalle(id) {
    openInfo(`<h2>Pedido ${esc(id)}</h2><p class="sub">Cargando…</p>`);
    try { const d = await ex('get_order', { id: String(id) }); const f = (o, p = '') => Object.entries(o || {}).flatMap(([k, v]) => (v && typeof v === 'object' ? (Array.isArray(v) ? v.map((x, i) => (esObj(x) ? f(x, `${p}${k} ${i + 1} · `) : [[`${p}${k}`, String(x)]])).flat() : f(v, `${p}${k} · `)) : [[`${p}${k}`, v == null ? '' : String(v)]]));
      openInfo(`<h2>Pedido ${esc(id)}</h2><div class="list">${f(d).filter(r => r[1] !== '').map(([k, v]) => `<div class="it"><div class="it-h"><span>${esc(k)}</span><b>${esc(v)}</b></div></div>`).join('')}</div>`);
    } catch (e) { openInfo(`<h2>Pedido ${esc(id)}</h2><p class="neg">⚠ ${esc(e.message)}</p>`); }
  }
  function mostrar() {
    if (!st.O && !st.cargando) cargar(); else pintar();
    clearInterval(st.timer); st.timer = setInterval(() => { if (activa() && !document.hidden && !st.cargando) cargar(); }, 300000);
  }
  window.AdminDrop = { vista: () => { mostrar(); return true; } };
  if ((location.hash || '').slice(1) === 'admindrop') render();
})();
