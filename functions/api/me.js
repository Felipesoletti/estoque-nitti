import { json } from '../../lib/seguranca.js';

// Só responde para quem passou pelo login (o _middleware confere a sessão).
export async function onRequestGet() {
  return json({ ok: true });
}
