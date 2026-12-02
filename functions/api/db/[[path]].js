import { json } from '../../../lib/seguranca.js';

// Coleções que o sistema usa. Qualquer outra é recusada.
const COLECOES = new Set(['produtos', 'pedidos', 'compras', 'baixas', 'config']);
const ID_OK = /^[A-Za-z0-9_.\-:@+~]{1,128}$/;
const MAX_BYTES = 256 * 1024;

function mesclar(base, novo) {
  const out = { ...base };
  for (const [k, v] of Object.entries(novo)) {
    if (v && typeof v === 'object' && !Array.isArray(v) && out[k] && typeof out[k] === 'object' && !Array.isArray(out[k])) {
      out[k] = mesclar(out[k], v);
    } else out[k] = v;
  }
  return out;
}

async function lerCorpo(request) {
  const texto = await request.text();
  if (texto.length > MAX_BYTES) throw new Error('grande');
  const dados = JSON.parse(texto);
  if (!dados || typeof dados !== 'object' || Array.isArray(dados)) throw new Error('formato');
  return dados;
}

function novoId() {
  return [...crypto.getRandomValues(new Uint8Array(10))].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function onRequest({ request, env, params }) {
  const partes = Array.isArray(params.path) ? params.path : [params.path].filter(Boolean);
  const [col, id] = partes;
  if (!COLECOES.has(col) || partes.length > 2 || (id !== undefined && !ID_OK.test(id))) {
    return json({ error: 'Caminho inválido.' }, 400);
  }
  const db = env.DB;
  const m = request.method;

  try {
    if (m === 'GET' && !id) {
      const { results } = await db.prepare('SELECT id, data FROM docs WHERE col = ? ORDER BY id').bind(col).all();
      return json(results.map((r) => ({ id: r.id, data: JSON.parse(r.data) })));
    }
    if (m === 'GET' && id) {
      const r = await db.prepare('SELECT data FROM docs WHERE col = ? AND id = ?').bind(col, id).first();
      return r ? json({ id, data: JSON.parse(r.data) }) : json({ error: 'Não encontrado.' }, 404);
    }
    if (m === 'POST' && !id) {
      const dados = await lerCorpo(request);
      const nid = novoId();
      await db.prepare('INSERT INTO docs (col, id, data, atualizado) VALUES (?, ?, ?, ?)').bind(col, nid, JSON.stringify(dados), Date.now()).run();
      return json({ id: nid }, 201);
    }
    if (m === 'PUT' && id) {
      const dados = await lerCorpo(request);
      await db.prepare('INSERT INTO docs (col, id, data, atualizado) VALUES (?, ?, ?, ?) ON CONFLICT(col, id) DO UPDATE SET data = excluded.data, atualizado = excluded.atualizado')
        .bind(col, id, JSON.stringify(dados), Date.now()).run();
      return json({ id });
    }
    if (m === 'PATCH' && id) {
      const dados = await lerCorpo(request);
      const r = await db.prepare('SELECT data FROM docs WHERE col = ? AND id = ?').bind(col, id).first();
      if (!r) return json({ error: 'Não encontrado.' }, 404);
      const final = mesclar(JSON.parse(r.data), dados);
      await db.prepare('UPDATE docs SET data = ?, atualizado = ? WHERE col = ? AND id = ?').bind(JSON.stringify(final), Date.now(), col, id).run();
      return json({ id });
    }
    if (m === 'DELETE' && id) {
      await db.prepare('DELETE FROM docs WHERE col = ? AND id = ?').bind(col, id).run();
      return new Response(null, { status: 204 });
    }
  } catch (e) {
    if (e instanceof SyntaxError || e.message === 'formato') return json({ error: 'Dados inválidos.' }, 400);
    if (e.message === 'grande') return json({ error: 'Dados grandes demais.' }, 413);
    return json({ error: 'Erro no servidor.' }, 500);
  }
  return json({ error: 'Método não permitido.' }, 405);
}
