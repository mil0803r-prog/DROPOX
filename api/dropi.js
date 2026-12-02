/* Función de Vercel: puente EN VIVO con la API/MCP de Dropi (solo lectura).
   Variables en Vercel (Settings > Environment Variables):
     DROPI_TOKEN = tu token de Dropi (Sensitive; nunca en el código ni en el chat)
     DROPI_URL   = la dirección del servidor MCP de Dropi que te dio Dropi junto con el token (https://…)
   Solo responden los correos permitidos del panel. */
const { validar } = require('./_acceso');
const HERRAMIENTAS = new Set(['list_orders', 'get_order', 'list_statuses', 'list_carriers', 'list_departments', 'search_cities', 'list_products']);
const memo = new Map();

function leer(texto) {
  const t = String(texto || '').trim();
  if (t.startsWith('{')) return JSON.parse(t);
  const l = t.split('\n').filter(x => x.startsWith('data:')).map(x => x.slice(5).trim()).filter(Boolean);
  return JSON.parse(l[l.length - 1] || '{}');
}

/* API normal de integraciones de Dropi (https://api.dropi.pe): cabecera dropi-integration-key, solo lectura (GET). */
async function restDropi(res, token, url, tool, args) {
  const raiz = url.replace(/\/+$/, '').replace(/\/(integrations|api)$/i, '');
  if (!['list_orders', 'get_order'].includes(tool)) return res.status(400).json({ ok: false, error: 'Esa consulta no está disponible con la API de Dropi.' });
  const q = new URLSearchParams({ orderBy: 'id', orderDirection: 'desc' });
  if (tool === 'list_orders') { for (const k of ['from', 'until', 'start', 'result_number', 'status']) if (args[k] != null && args[k] !== '') q.set(k, String(args[k])); }
  else { q.set('result_number', '1'); q.set('start', '0'); q.set('textToSearch', String(args.id || '')); }
  const clave = 'R' + raiz + q, hit = memo.get(clave);
  if (hit && Date.now() - hit.t < 25000) return res.status(200).json({ ok: true, data: hit.d, cache: true });
  let ultimo = 0, det = '';
  for (const ruta of ['/integrations/orders/myorders', '/api/orders/myorders']) {
    try {
      const r = await fetch(raiz + ruta + '?' + q, { method: 'GET', headers: { 'dropi-integration-key': token, Accept: 'application/json' }, signal: AbortSignal.timeout(25000) });
      if (r.status === 429) return res.status(429).json({ ok: false, error: 'Dropi limitó las consultas por un momento. Se reintenta solo.' });
      if (r.status === 401 || r.status === 403) return res.status(502).json({ ok: false, error: 'El token de Dropi no es válido, venció o es de otro país. Genera uno nuevo en Dropi > Configuración > Integraciones y guárdalo en Vercel (DROPI_TOKEN).' });
      const texto = await r.text(); ultimo = r.status; det = texto.slice(0, 150);
      if (!r.ok) continue;
      let data; try { data = JSON.parse(texto); } catch (e) { continue; }
      if (data && data.isSuccess === false) return res.status(400).json({ ok: false, error: String(data.message || 'Dropi rechazó la consulta.').slice(0, 300) });
      if (memo.size > 200) memo.clear(); memo.set(clave, { t: Date.now(), d: data });
      return res.status(200).json({ ok: true, data });
    } catch (e) { ultimo = 0; det = 'sin conexión'; }
  }
  return res.status(502).json({ ok: false, error: `Dropi no respondió (código ${ultimo || 'sin conexión'}). Revisa DROPI_API_BASE y DROPI_TOKEN.`, detalle: det });
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ ok: false, error: 'Método no permitido.' });
  const token = process.env.DROPI_TOKEN, url = process.env.DROPI_API_BASE || process.env.DROPI_URL;
  if (!token) return res.status(503).json({ ok: false, falta: 'token', error: 'Dropi todavía no está conectado.' });
  if (!url || !/^https:\/\//i.test(url)) return res.status(503).json({ ok: false, falta: 'url', error: 'Falta la variable DROPI_API_BASE (https://api.dropi.pe).' });
  const sesion = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  if (!sesion) return res.status(401).json({ ok: false, error: 'Inicia sesión.' });
  try { if (!(await validar(sesion))) return res.status(401).json({ ok: false, error: 'Tu sesión venció o tu correo no tiene permiso.' }); }
  catch (e) { return res.status(502).json({ ok: false, error: 'No se pudo verificar tu sesión.' }); }

  let b = req.body; try { if (typeof b === 'string') b = JSON.parse(b); } catch (e) { b = null; }
  const tool = String((b && b.tool) || ''), args = (b && b.args && typeof b.args === 'object') ? b.args : {};
  if (!HERRAMIENTAS.has(tool)) return res.status(400).json({ ok: false, error: 'Consulta no permitida.' });
  const rest = !/mcp/i.test(url);
  if (rest) return restDropi(res, token, url, tool, args);
  const cuerpo = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: tool, arguments: args } });
  if (cuerpo.length > 6000) return res.status(400).json({ ok: false, error: 'Consulta demasiado grande.' });
  const hit = memo.get(cuerpo);
  if (hit && Date.now() - hit.t < 25000) return res.status(200).json({ ok: true, data: hit.d, cache: true });
  try {
    const r = await fetch(url, { method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' }, body: cuerpo, signal: AbortSignal.timeout(25000) });
    if (r.status === 429) return res.status(429).json({ ok: false, error: 'Dropi limitó las consultas por un momento. Se reintenta solo.' });
    if (r.status === 401 || r.status === 403) return res.status(502).json({ ok: false, error: 'El token de Dropi no es válido o venció. Genera uno nuevo y guárdalo en Vercel (DROPI_TOKEN).' });
    const texto = await r.text();
    if (!r.ok) return res.status(502).json({ ok: false, error: `Dropi no respondió (código ${r.status}).` });
    const j = leer(texto);
    if (j.error) return res.status(400).json({ ok: false, error: String((j.error && j.error.message) || 'Dropi rechazó la consulta.').slice(0, 300) });
    const c = j.result && j.result.content && j.result.content[0], txt = c && c.text;
    let data = null; try { data = txt ? JSON.parse(txt) : (j.result || null); } catch (e) { data = { texto: String(txt || '').slice(0, 2000) }; }
    if (j.result && j.result.isError) return res.status(400).json({ ok: false, error: String((data && (data.error || data.message || data.texto)) || 'Dropi rechazó la consulta.').slice(0, 300) });
    if (memo.size > 200) memo.clear(); memo.set(cuerpo, { t: Date.now(), d: data });
    return res.status(200).json({ ok: true, data });
  } catch (e) { return res.status(502).json({ ok: false, error: 'No se pudo conectar con Dropi.' }); }
};
