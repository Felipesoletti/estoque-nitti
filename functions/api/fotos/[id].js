import { json } from '../../../lib/seguranca.js';

export async function onRequestDelete({ env, params }) {
  if (!/^[a-f0-9]{32}$/.test(params.id)) return json({ error: 'Foto inválida.' }, 400);
  const r = await env.DB.prepare('DELETE FROM fotos WHERE id = ?').bind(params.id).run();
  return json({ deleted: (r.meta && r.meta.changes > 0) || false });
}
