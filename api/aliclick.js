/* Función de Vercel: puente EN VIVO con la API de Aliclik (servidor MCP de solo lectura).
   El token vive solo en la variable ALICLIK_TOKEN de Vercel (Settings > Environment Variables). Nunca en el código ni en el chat.
   Opcional: ALICLIK_URL (por defecto https://mcp.aliclik.app/mcp). Solo responden los correos permitidos del panel. */
const { validar } = require('./_acceso');
const URL_MCP = process.env.ALICLIK_URL || 'https://mcp.aliclik.app/mcp';
const HERRAMIENTAS = new Set(['search_orders', 'get_order', 'summarize_orders', 'daily_sales', 'query_orders']);
const memo = new Map(); // memoria corta: protege el límite de consultas de Aliclik (≈90 por minuto)

// el servidor puede contestar JSON normal o un evento SSE («data: {...}»)
function leer(texto) {
  const t = String(texto || '').trim();
  if (t.startsWith('{')) return JSON.parse(t);
  const l = t.split('\n').filter(x => x.startsWith('data:')).map(x => x.slice(5).trim()).filter(Boolean);
  return JSON.parse(l[l.length - 1] || '{}');
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ ok: false, error: 'Método no permitido.' });
  const token = process.env.ALICLIK_TOKEN;
  if (!token) return res.status(503).json({ ok: false, falta: 'token', error: 'Aliclik todavía no está conectado.' });
  const sesion = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  if (!sesion) return res.status(401).json({ ok: false, error: 'Inicia sesión.' });
  try { if (!(await validar(sesion))) return res.status(401).json({ ok: false, error: 'Tu sesión venció o tu correo no tiene permiso.' }); }
  catch (e) { return res.status(502).json({ ok: false, error: 'No se pudo verificar tu sesión.' }); }

  let b = req.body; try { if (typeof b === 'string') b = JSON.parse(b); } catch (e) { b = null; }
  const tool = String((b && b.tool) || ''), args = (b && b.args && typeof b.args === 'object') ? b.args : {};
  if (!HERRAMIENTAS.has(tool)) return res.status(400).json({ ok: false, error: 'Consulta no permitida.' });
  const cuerpo = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: tool, arguments: args } });
  if (cuerpo.length > 6000) return res.status(400).json({ ok: false, error: 'Consulta demasiado grande.' });

  const llave = cuerpo, hit = memo.get(llave);
  if (hit && Date.now() - hit.t < 20000) return res.status(200).json({ ok: true, data: hit.d, cache: true });
  try {
    const r = await fetch(URL_MCP, { method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' }, body: cuerpo, signal: AbortSignal.timeout(20000) });
    if (r.status === 429) return res.status(429).json({ ok: false, error: 'Aliclik limitó las consultas por un momento. Se reintenta solo.' });
    if (r.status === 401 || r.status === 403) return res.status(502).json({ ok: false, error: 'El token de Aliclik no es válido o venció. Genera uno nuevo y guárdalo en Vercel (ALICLIK_TOKEN).' });
    const texto = await r.text();
    if (!r.ok) return res.status(502).json({ ok: false, error: `Aliclik no respondió (código ${r.status}).` });
    const j = leer(texto);
    if (j.error) return res.status(400).json({ ok: false, error: String((j.error && j.error.message) || 'Aliclik rechazó la consulta.').slice(0, 300) });
    const c = j.result && j.result.content && j.result.content[0], txt = c && c.text;
    let data = null; try { data = txt ? JSON.parse(txt) : (j.result || null); } catch (e) { data = { texto: String(txt || '').slice(0, 2000) }; }
    if (j.result && j.result.isError) return res.status(400).json({ ok: false, error: String((data && (data.error || data.message || data.texto)) || 'Aliclik rechazó la consulta.').slice(0, 300) });
    if (memo.size > 150) memo.clear(); memo.set(llave, { t: Date.now(), d: data });
    return res.status(200).json({ ok: true, data });
  } catch (e) { return res.status(502).json({ ok: false, error: 'No se pudo conectar con Aliclik.' }); }
};
