// Servidor local que imita o Cloudflare Pages + Functions + D1, só para testes.
// Uso: node test/servidor-local.mjs  (porta 8788; senha de teste: senha-teste-123)
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath, pathToFileURL } from 'node:url';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sqlite = new DatabaseSync(':memory:');
sqlite.exec(fs.readFileSync(path.join(raiz, 'migrations/0001_inicial.sql'), 'utf8'));

// Imitação mínima da API do D1.
const DB = {
  prepare(sql) {
    let args = [];
    const st = {
      bind(...a) { args = a; return st; },
      async first() { return sqlite.prepare(sql).get(...args) ?? null; },
      async all() { return { results: sqlite.prepare(sql).all(...args) }; },
      async run() { const r = sqlite.prepare(sql).run(...args); return { meta: { changes: Number(r.changes) } }; },
    };
    return st;
  },
};
const env = { DB, APP_PASSWORD: 'senha-teste-123', SESSION_SECRET: 'x'.repeat(40) };

const imp = (p) => import(pathToFileURL(path.join(raiz, p)).href);
const mw = await imp('functions/_middleware.js');
const rotas = [
  [/^\/api\/login$/, 'functions/api/login.js'],
  [/^\/api\/logout$/, 'functions/api/logout.js'],
  [/^\/api\/me$/, 'functions/api/me.js'],
  [/^\/api\/db\/(.+)$/, 'functions/api/db/[[path]].js', (m) => ({ path: m[1].split('/') })],
  [/^\/api\/fotos$/, 'functions/api/fotos/index.js'],
  [/^\/api\/fotos\/([^/]+)$/, 'functions/api/fotos/[id].js', (m) => ({ id: m[1] })],
  [/^\/_blob\/([^/]+)$/, 'functions/_blob/[id].js', (m) => ({ id: m[1] })],
];
const cabecalhos = fs.readFileSync(path.join(raiz, 'public/_headers'), 'utf8').split('\n/*.js')[0]
  .split('\n').filter((l) => /^\s+\S+:/.test(l)).map((l) => { const i = l.indexOf(':'); return [l.slice(0, i).trim(), l.slice(i + 1).trim()]; })
  .filter(([k]) => k !== 'Strict-Transport-Security');
const tipos = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css' };

async function despachar(request, url) {
  for (const [re, arq, prm] of rotas) {
    const m = url.pathname.match(re);
    if (!m) continue;
    const mod = await imp(arq);
    const fn = mod['onRequest' + request.method[0] + request.method.slice(1).toLowerCase()] || mod.onRequest;
    if (!fn) return new Response('Método não permitido', { status: 405 });
    return fn({ request, env, params: prm ? prm(m) : {} });
  }
  return null;
}

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost:8788');
  const corpo = await new Promise((ok) => { const c = []; req.on('data', (d) => c.push(d)); req.on('end', () => ok(Buffer.concat(c))); });
  const request = new Request(url, { method: req.method, headers: req.headers, body: ['GET', 'HEAD'].includes(req.method) ? undefined : corpo });
  let resp = await mw.onRequest({ request, env, next: () => despachar(request, url) });
  if (!resp) {
    let arq = path.join(raiz, 'public', url.pathname === '/' ? 'index.html' : url.pathname);
    if (!arq.startsWith(path.join(raiz, 'public')) || !fs.existsSync(arq) || fs.statSync(arq).isDirectory()) { res.writeHead(404); return res.end('404'); }
    res.writeHead(200, { 'content-type': tipos[path.extname(arq)] || 'application/octet-stream', ...Object.fromEntries(cabecalhos) });
    return res.end(fs.readFileSync(arq));
  }
  const h = {}; resp.headers.forEach((v, k) => { h[k] = v; });
  res.writeHead(resp.status, h);
  res.end(Buffer.from(await resp.arrayBuffer()));
}).listen(8788, () => console.log('ok http://localhost:8788'));
