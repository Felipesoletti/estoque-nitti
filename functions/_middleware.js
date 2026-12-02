import { json, sessaoValida, mesmaOrigem, configurado } from '../lib/seguranca.js';

// Protege toda a API e as fotos: só passa quem tem sessão válida.
export async function onRequest({ request, env, next }) {
  const caminho = new URL(request.url).pathname;
  const protegido = caminho.startsWith('/api/') || caminho.startsWith('/_blob/');
  if (!protegido) return next();

  if (!['GET', 'HEAD'].includes(request.method) && !mesmaOrigem(request)) {
    return json({ error: 'Origem não permitida.' }, 403);
  }
  if (!configurado(env)) {
    return json({ error: 'Sistema não configurado: defina APP_PASSWORD, SESSION_SECRET e o banco DB.' }, 500);
  }
  if (caminho === '/api/login' || caminho === '/api/logout') return next();

  if (!(await sessaoValida(request, env))) return json({ error: 'Faça login.' }, 401);
  return next();
}
