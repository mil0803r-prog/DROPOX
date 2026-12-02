'use strict';
/* DROPOX — Buscar DNI: nombre completo a partir del número de DNI (para validar al cliente de un pedido).
   Usa la función /api/dni, que consulta con tu propia cuenta de un proveedor RENIEC. */
(() => {
  const KH = 'dropox.dnihist';
  const hist = () => { try { return JSON.parse(localStorage.getItem(KH)) || []; } catch (e) { return []; } };
  const guardarH = a => { try { localStorage.setItem(KH, JSON.stringify(a.slice(0, 20))); } catch (e) {} };
  let res = null, error = '', cargando = false, falta = false, lote = [];

  async function consultar(dni) {
    const tk = window.Nube && Nube.activo ? await Nube.token() : null;
    if (!tk) throw Object.assign(new Error('Inicia sesión para consultar.'), { sesion: true });
    const r = await fetch('/api/dni', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + tk }, body: JSON.stringify({ dni }) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(d.error || 'No se pudo consultar.'), { falta: d.falta === 'token', code: r.status });
    return d;
  }
  const copiar = (t, m) => { if (navigator.clipboard) navigator.clipboard.writeText(t).then(() => toast(m || 'Copiado'), () => toast('No se pudo copiar')); };
  const cap = s => String(s || '').toLowerCase().replace(/(^|\s)\S/g, c => c.toUpperCase());

  function pasos() {
    return `<details class="card" open><summary><b>⚪ Falta conectar la consulta de DNI</b> — toca para ver cómo</summary>
      <ol class="note" style="line-height:1.8;margin:8px 0 0 18px">
        <li>Crea una cuenta gratis en <b>decolecta.com</b> (o en <b>apis.net.pe</b>) y copia tu <b>token</b>.</li>
        <li>Entra a tu proyecto en <b>vercel.com → Settings → Environment Variables</b>.</li>
        <li>Agrega <code>DNI_TOKEN</code> con tu token (márcalo como <b>Sensitive</b>). <b>No lo pegues en el chat.</b></li>
        <li>Con decolecta no hace falta nada más. Si usas apis.net.pe, agrega también <code>DNI_PROVIDER</code> = <code>apisnet</code>.</li>
        <li>En <b>Deployments</b> toca <b>Redeploy</b> y vuelve aquí.</li></ol></details>`;
  }

  function vista(el) {
    const H = hist();
    el.innerHTML = `${secH('dni', 'Buscar DNI', 'Nombre completo a partir del número de DNI', '')}
    ${falta ? pasos() : ''}
    <div class="card"><label class="cap" for="dni-n">Número de DNI</label>
      <div class="card-row" style="gap:8px;flex-wrap:wrap;margin-top:6px"><input id="dni-n" inputmode="numeric" maxlength="8" autocomplete="off" placeholder="8 números" style="font-size:22px;letter-spacing:3px;max-width:240px;flex:1"><button class="btn btn-pri" id="dni-b" ${cargando ? 'disabled' : ''}>${cargando ? 'Buscando…' : '🔎 Buscar'}</button></div>
      ${error ? `<p class="neg" style="margin-top:10px">⚠ ${esc(error)}</p>` : ''}</div>
    ${res ? `<div class="card dni-res"><small class="cap">DNI ${esc(res.dni)}</small><div class="dni-nom">${esc(cap(res.completo))}</div>
      <div class="dni-p"><div><small>Nombres</small><b>${esc(cap(res.nombres))}</b></div><div><small>Apellido paterno</small><b>${esc(cap(res.paterno))}</b></div><div><small>Apellido materno</small><b>${esc(cap(res.materno))}</b></div></div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px"><button class="btn btn-pri" id="dni-c">📋 Copiar nombre</button><button class="btn" id="dni-cd">📋 Copiar DNI y nombre</button><button class="btn" id="dni-p">🧾 Crear pedido con estos datos</button></div></div>` : ''}
    <details class="card"><summary><b>Varios DNI a la vez</b></summary><p class="sub">Pega uno por línea.</p>
      <textarea id="dni-l" rows="4" placeholder="12345678&#10;87654321" style="width:100%;padding:12px;border-radius:12px;border:1px solid var(--line);background:var(--card);color:var(--ink);font:inherit"></textarea>
      <button class="btn btn-sm" id="dni-lb" style="margin-top:8px">Buscar todos</button>
      ${lote.length ? `<div class="tw" style="margin-top:10px"><table class="iv-t"><thead><tr><th>DNI</th><th>Nombre completo</th></tr></thead><tbody>${lote.map(x => `<tr><td>${esc(x.dni)}</td><td>${x.ok ? esc(cap(x.completo)) : `<span class="neg">${esc(x.error)}</span>`}</td></tr>`).join('')}</tbody></table></div><button class="btn btn-sm" id="dni-lc" style="margin-top:8px">📋 Copiar tabla</button>` : ''}</details>
    ${H.length ? `<div class="card"><div class="it-h"><b>Búsquedas recientes</b><button class="btn btn-sm" id="dni-hb">Borrar historial</button></div><p class="sub">Solo se guardan en este navegador.</p><div class="list">${H.map((x, i) => `<div class="it"><div class="it-h"><b>${esc(cap(x.completo))}</b><span>${esc(x.dni)}</span></div><button class="btn btn-sm" data-hh="${i}">Ver</button></div>`).join('')}</div></div>` : ''}
    <p class="note">Usa esta consulta solo para validar los datos de tus clientes en pedidos. Los datos personales están protegidos por la Ley 29733: no los compartas ni los uses para otra cosa. Esta página no guarda ningún dato en servidores; el historial queda solo en tu navegador.</p>`;
    const inp = $('#dni-n');
    const buscar = async () => {
      const n = inp.value.replace(/\D/g, ''); error = '';
      if (n.length !== 8) { error = 'El DNI debe tener 8 números.'; render(); return; }
      cargando = true; res = null; render();
      try { res = await consultar(n); falta = false; const H2 = hist().filter(x => x.dni !== res.dni); H2.unshift({ dni: res.dni, completo: res.completo, nombres: res.nombres, paterno: res.paterno, materno: res.materno }); guardarH(H2); }
      catch (e) { error = e.message; falta = !!e.falta; }
      cargando = false; render();
    };
    $('#dni-b').onclick = buscar; inp.onkeydown = e => { if (e.key === 'Enter') buscar(); };
    inp.oninput = () => { inp.value = inp.value.replace(/\D/g, '').slice(0, 8); };
    if (!cargando && !res) inp.focus();
    const hv = i => { const x = hist()[i]; if (x) { res = { ...x }; error = ''; render(); } };
    el.querySelectorAll('[data-hh]').forEach(b => b.onclick = () => hv(+b.dataset.hh));
    const hb = $('#dni-hb'); if (hb) hb.onclick = () => { guardarH([]); render(); };
    if (res) {
      $('#dni-c').onclick = () => copiar(cap(res.completo), 'Nombre copiado');
      $('#dni-cd').onclick = () => copiar(`${res.dni} - ${cap(res.completo)}`, 'Copiado');
      $('#dni-p').onclick = () => { const r0 = res; openForm('Nuevo pedido', campoPed(), { cliente: cap(r0.completo), fecha: hoy() }, v => { const w = window.Inventario ? Inventario.completar(v) : v; S.pedidos.push({ id: uid(), ...w, dni: r0.dni }); }); };
    }
    $('#dni-lb').onclick = async () => {
      const L = [...new Set($('#dni-l').value.split(/[\s,;]+/).map(x => x.replace(/\D/g, '')).filter(x => x.length === 8))].slice(0, 30);
      if (!L.length) { toast('Pega DNI de 8 números'); return; }
      lote = []; cargando = true; render();
      for (const n of L) { try { const d = await consultar(n); lote.push({ ...d, ok: true }); } catch (e) { lote.push({ dni: n, ok: false, error: e.message }); if (e.falta || e.code === 429) break; } await new Promise(r => setTimeout(r, 350)); }
      cargando = false; render();
    };
    const lc = $('#dni-lc'); if (lc) lc.onclick = () => copiar(lote.map(x => `${x.dni}\t${x.ok ? cap(x.completo) : x.error}`).join('\n'), 'Tabla copiada');
  }
  window.Dni = { vista };
  if ((location.hash || '').slice(1) === 'dni') render();
})();
