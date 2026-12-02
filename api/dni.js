/* Función de Vercel: consulta el nombre de un DNI usando TU cuenta en un proveedor de consulta RENIEC con API.
   Variables en Vercel (Settings > Environment Variables):
     DNI_TOKEN     = el token de tu cuenta del proveedor (secreto; nunca en el código ni en el chat)
     DNI_PROVIDER  = decolecta (por defecto, decolecta.com) o apisnet (apis.net.pe)
   Solo responden los correos permitidos de la plataforma. No guarda nada: la consulta solo pasa y vuelve. */
const PROV = {
  apisnet: { url: n => `https://api.apis.net.pe/v2/reniec/dni?numero=${n}`, leer: d => ({ nombres: d.nombres, paterno: d.apellidoPaterno, materno: d.apellidoMaterno }) },
  decolecta: { url: n => `https://api.decolecta.com/v1/reniec/dni?numero=${n}`, leer: d => ({ nombres: d.first_name, paterno: d.first_last_name, materno: d.second_last_name }) },
};
const recientes = []; // límite simple por instancia: 40 consultas por minuto
const limpio = s => String(s || '').replace(/\s+/g, ' ').trim();

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Método no permitido.' });
  const token = process.env.DNI_TOKEN;
  if (!token) return res.status(503).json({ error: 'La consulta de DNI todavía no está conectada.', falta: 'token' });
  const sesion = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  if (!sesion) return res.status(401).json({ error: 'Inicia sesión para consultar.' });
  try { if (!(await require('./_acceso').validar(sesion))) return res.status(401).json({ error: 'Tu sesión venció o tu correo no tiene permiso.' }); }
  catch (e) { return res.status(502).json({ error: 'No se pudo verificar tu sesión.' }); }

  let body = req.body; try { if (typeof body === 'string') body = JSON.parse(body); } catch (e) { body = null; }
  const dni = String((body && body.dni) || '').replace(/\D/g, '');
  if (dni.length !== 8) return res.status(400).json({ error: 'El DNI debe tener 8 números.' });

  const ahora = Date.now(); while (recientes.length && ahora - recientes[0] > 60000) recientes.shift();
  if (recientes.length >= 40) return res.status(429).json({ error: 'Demasiadas consultas seguidas. Espera un minuto.' });
  recientes.push(ahora);

  const pv = PROV[String(process.env.DNI_PROVIDER || 'decolecta').toLowerCase()] || PROV.decolecta;
  try {
    const r = await fetch(pv.url(dni), { headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Accept: 'application/json' }, signal: AbortSignal.timeout(10000) });
    if (r.status === 401 || r.status === 403) return res.status(502).json({ error: 'El token del proveedor no es válido o venció. Crea uno nuevo y guárdalo en Vercel.' });
    if (r.status === 400 || r.status === 404 || r.status === 422) return res.status(404).json({ error: 'No encontré ese DNI.' });
    if (r.status === 429) return res.status(429).json({ error: 'Se acabó el límite de tu plan del proveedor por ahora.' });
    if (!r.ok) return res.status(502).json({ error: `El proveedor no respondió (código ${r.status}). Intenta de nuevo.` });
    const d = pv.leer(await r.json().catch(() => ({})));
    const nombres = limpio(d.nombres), paterno = limpio(d.paterno), materno = limpio(d.materno);
    if (!nombres && !paterno) return res.status(404).json({ error: 'No encontré ese DNI.' });
    return res.status(200).json({ dni, nombres, paterno, materno, completo: limpio(`${nombres} ${paterno} ${materno}`) });
  } catch (e) {
    return res.status(502).json({ error: 'No se pudo conectar con el proveedor.' });
  }
};
