import { json, senhaConfere, criarCookieSessao, ipDe } from '../../lib/seguranca.js';

const MAX_TENTATIVAS = 5;
const JANELA_MS = 15 * 60 * 1000;

export async function onRequestPost({ request, env }) {
  const ip = ipDe(request);
  const agora = Date.now();
  const reg = await env.DB.prepare('SELECT n, ate FROM tentativas WHERE ip = ?').bind(ip).first();
  if (reg && reg.ate > agora && reg.n >= MAX_TENTATIVAS) {
    const min = Math.ceil((reg.ate - agora) / 60000);
    return json({ error: `Muitas tentativas. Tente de novo em ${min} min.` }, 429);
  }

  let senha = '';
  try { senha = (await request.json()).senha; } catch { /* corpo inválido */ }

  if (await senhaConfere(env, senha)) {
    await env.DB.prepare('DELETE FROM tentativas WHERE ip = ?').bind(ip).run();
    return json({ ok: true }, 200, { 'set-cookie': await criarCookieSessao(env) });
  }

  const n = reg && reg.ate > agora ? reg.n + 1 : 1;
  await env.DB.prepare('INSERT INTO tentativas (ip, n, ate) VALUES (?, ?, ?) ON CONFLICT(ip) DO UPDATE SET n = excluded.n, ate = excluded.ate')
    .bind(ip, n, agora + JANELA_MS).run();
  await new Promise((r) => setTimeout(r, 600));
  return json({ error: 'Senha incorreta.' }, 401);
}
