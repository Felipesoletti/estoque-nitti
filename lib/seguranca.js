// Funções de segurança compartilhadas pelas Pages Functions.
const enc = new TextEncoder();
const COOKIE = '__Host-sessao';
const DURACAO_S = 60 * 60 * 24 * 30; // 30 dias

export function json(dados, status = 200, extra = {}) {
  return new Response(JSON.stringify(dados), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
      ...extra,
    },
  });
}

function b64url(buf) {
  let s = '';
  for (const b of new Uint8Array(buf)) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function hmac(segredo, texto) {
  const chave = await crypto.subtle.importKey('raw', enc.encode(segredo), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return b64url(await crypto.subtle.sign('HMAC', chave, enc.encode(texto)));
}

async function sha256(texto) {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(texto)));
}

// Comparação em tempo constante (não revela onde os textos diferem).
function iguais(a, b) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a[i] ^ b[i];
  return d === 0;
}

export function configurado(env) {
  return typeof env.APP_PASSWORD === 'string' && env.APP_PASSWORD.length >= 8 &&
    typeof env.SESSION_SECRET === 'string' && env.SESSION_SECRET.length >= 32 && !!env.DB;
}

export async function senhaConfere(env, senha) {
  if (typeof senha !== 'string' || senha.length > 200) return false;
  return iguais(await sha256(senha), await sha256(env.APP_PASSWORD));
}

export async function criarCookieSessao(env) {
  const exp = Math.floor(Date.now() / 1000) + DURACAO_S;
  const aleatorio = b64url(crypto.getRandomValues(new Uint8Array(16)));
  const corpo = `${exp}.${aleatorio}`;
  const assinatura = await hmac(env.SESSION_SECRET, corpo);
  return `${COOKIE}=${corpo}.${assinatura}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${DURACAO_S}`;
}

export function cookieSaida() {
  return `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0`;
}

export async function sessaoValida(request, env) {
  if (!configurado(env)) return false;
  const cookies = request.headers.get('cookie') || '';
  const m = cookies.match(new RegExp(`(?:^|;\\s*)${COOKIE}=([^;]+)`));
  if (!m) return false;
  const partes = m[1].split('.');
  if (partes.length !== 3) return false;
  const [exp, aleatorio, assinatura] = partes;
  if (!/^\d+$/.test(exp) || Number(exp) < Date.now() / 1000) return false;
  const esperada = await hmac(env.SESSION_SECRET, `${exp}.${aleatorio}`);
  return iguais(enc.encode(esperada), enc.encode(assinatura));
}

// Bloqueia pedidos de escrita vindos de outros sites (proteção contra CSRF).
export function mesmaOrigem(request) {
  const origem = request.headers.get('origin');
  if (!origem) return request.headers.get('sec-fetch-site') !== 'cross-site';
  return origem === new URL(request.url).origin;
}

export function ipDe(request) {
  return request.headers.get('cf-connecting-ip') || 'desconhecido';
}
