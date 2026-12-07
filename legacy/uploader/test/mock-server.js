// Servidor de pruebas que imita la API: node test/mock-server.js
// Guarda en memoria. Sirve para probar el uploader antes de tener Laravel.
import { createServer } from 'node:http';
import { createHash, randomBytes } from 'node:crypto';
import { gunzipSync } from 'node:zlib';

const PORT = Number(process.env.PORT || 8787);
const owners = new Map(); // sha256(clave) -> { publicId, characters: Map }
const byPublicId = new Map();

const sha256 = (s) => createHash('sha256').update(s).digest('hex');
const newPublicId = () => randomBytes(6).toString('base64url');

function send(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(data, null, 2));
}

createServer((req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);

  if (req.method === 'POST' && url.pathname === '/api/snapshots') {
    const auth = req.headers.authorization || '';
    const key = auth.startsWith('Bearer ') ? auth.slice(7) : '';
    if (!/^fa_[A-Za-z0-9_-]{40,}$/.test(key)) return send(res, 401, { error: 'Clave no válida' });
    const chunks = [];
    req.on('data', (c) => { chunks.push(c); });
    req.on('end', () => {
      let payload;
      try {
        let raw = Buffer.concat(chunks);
        if (req.headers['content-encoding'] === 'gzip') raw = gunzipSync(raw);
        payload = JSON.parse(raw.toString('utf8'));
      } catch { return send(res, 422, { error: 'JSON no válido' }); }
      if (!Array.isArray(payload.characters)) return send(res, 422, { error: 'Falta characters' });
      const hash = sha256(key);
      let owner = owners.get(hash);
      if (!owner) {
        owner = { publicId: newPublicId(), characters: new Map() };
        owners.set(hash, owner);
        byPublicId.set(owner.publicId, owner);
      }
      for (const c of payload.characters) owner.characters.set(`${c.realm}-${c.name}`, c);
      console.log(`Recibidos ${payload.characters.length} personaje(s) para ${owner.publicId}`);
      send(res, 200, {
        url: `http://localhost:${PORT}/a/${owner.publicId}`,
        characters: [...owner.characters.keys()],
      });
    });
    return;
  }

  const m = url.pathname.match(/^\/a\/([A-Za-z0-9_-]+)$/);
  if (req.method === 'GET' && m) {
    const owner = byPublicId.get(m[1]);
    if (!owner) return send(res, 404, { error: 'No existe' });
    return send(res, 200, [...owner.characters.values()].map((c) => ({
      name: c.name, realm: c.realm, level: c.level, class: c.class?.name,
      gear: Object.values(c.gear || {}).map((g) => `${g.slotName}: ${g.name} (${g.itemId})`),
    })));
  }

  send(res, 404, { error: 'Ruta no encontrada' });
}).listen(PORT, () => console.log(`API de pruebas en http://localhost:${PORT}`));
