// Conecta a página à API da Cloudflare (Pages Functions + D1).
// Oferece a mesma interface que a página usa: claude.use('db'), claude.use('assets'), claude.use('user').
(function () {
  'use strict';
  if (window.claude) return;

  const META = { fromCache: false, hasPendingWrites: false };
  const cache = {};          // coleção -> [{id, data}]
  const ouvintes = {};       // coleção -> Set(fn)
  const ouvintesDoc = {};    // 'col/id' -> Set(fn)
  const carregando = {};

  function erro(code, message) { return { code, message }; }

  async function chamar(metodo, caminho, corpo, tipo) {
    const opts = { method: metodo, credentials: 'same-origin', headers: {} };
    if (corpo !== undefined) {
      if (corpo instanceof Blob) { opts.body = corpo; opts.headers['content-type'] = tipo || corpo.type; }
      else { opts.body = JSON.stringify(corpo); opts.headers['content-type'] = 'application/json'; }
    }
    let r;
    try { r = await fetch(caminho, opts); } catch { throw erro('unavailable', 'Sem conexão.'); }
    if (r.status === 401) { mostrarLogin(); throw erro('not_granted', 'Faça login.'); }
    if (!r.ok) {
      let m = r.statusText, c = null;
      try { const j = await r.json(); m = j.error || m; c = j.code || null; } catch { /* sem corpo */ }
      const code = c || (r.status === 400 ? 'invalid_argument' : r.status === 413 ? 'too_large' : r.status === 415 ? 'unsupported_type' : 'unavailable');
      throw erro(code, m);
    }
    return r.status === 204 ? null : r.json();
  }

  function snapDoc(col, id) {
    const x = (cache[col] || []).find((d) => d.id === id);
    return { id, exists: !!x, data: () => (x ? x.data : undefined), metadata: META };
  }

  function emitir(col) {
    const linhas = cache[col] || [];
    const docs = linhas.map((x) => ({ id: x.id, exists: true, data: () => x.data, metadata: META }));
    const snap = { docs, size: docs.length, empty: !docs.length, metadata: META, docChanges: () => [] };
    (ouvintes[col] || []).forEach((f) => { try { f(snap); } catch (e) { console.error(e); } });
    for (const chave in ouvintesDoc) {
      if (!chave.startsWith(col + '/')) continue;
      const s = snapDoc(col, chave.slice(col.length + 1));
      ouvintesDoc[chave].forEach((f) => { try { f(s); } catch (e) { console.error(e); } });
    }
  }

  async function atualizar(col) {
    if (carregando[col]) return carregando[col];
    carregando[col] = (async () => {
      try {
        const linhas = await chamar('GET', '/api/db/' + col);
        const antes = JSON.stringify(cache[col]);
        cache[col] = linhas;
        if (antes !== JSON.stringify(linhas)) emitir(col);
      } finally { carregando[col] = null; }
    })();
    return carregando[col];
  }

  function colecoesOuvidas() {
    const s = new Set(Object.keys(ouvintes).filter((c) => ouvintes[c].size));
    Object.keys(ouvintesDoc).forEach((k) => { if (ouvintesDoc[k].size) s.add(k.split('/')[0]); });
    return [...s];
  }

  // Atualiza sozinho a cada 15 s (e ao voltar para a aba), para ver mudanças feitas em outro aparelho.
  setInterval(() => { if (document.visibilityState === 'visible') colecoesOuvidas().forEach((c) => atualizar(c).catch(() => {})); }, 15000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') colecoesOuvidas().forEach((c) => atualizar(c).catch(() => {})); });

  const ID_OK = /^[A-Za-z0-9_.\-:@+~]{1,128}$/;
  function novoId() { return [...crypto.getRandomValues(new Uint8Array(10))].map((b) => b.toString(16).padStart(2, '0')).join(''); }

  function docRef(col, id) {
    if (!ID_OK.test(id)) throw new TypeError('id inválido');
    const url = '/api/db/' + col + '/' + encodeURIComponent(id);
    return {
      id, path: col + '/' + id,
      async get() { await atualizar(col); return snapDoc(col, id); },
      async set(data) { await chamar('PUT', url, data); await atualizar(col); },
      async update(data) {
        try { await chamar('PATCH', url, data); }
        catch (e) { if (/encontrado/i.test(e.message)) throw erro('invalid_argument', e.message); throw e; }
        await atualizar(col);
      },
      async delete() { await chamar('DELETE', url); await atualizar(col); },
      onSnapshot(next, onErr) {
        const k = col + '/' + id;
        (ouvintesDoc[k] = ouvintesDoc[k] || new Set()).add(next);
        if (cache[col]) setTimeout(() => next(snapDoc(col, id)));
        atualizar(col).catch((e) => onErr && onErr(e));
        return () => ouvintesDoc[k].delete(next);
      },
    };
  }

  function colRef(col) {
    return {
      path: col,
      doc(id) { return docRef(col, id || novoId()); },
      async add(data) { const r = await chamar('POST', '/api/db/' + col, data); await atualizar(col); return docRef(col, r.id); },
      async get() {
        await atualizar(col);
        const docs = (cache[col] || []).map((x) => ({ id: x.id, exists: true, data: () => x.data, metadata: META }));
        return { docs, size: docs.length, empty: !docs.length, metadata: META, docChanges: () => [] };
      },
      onSnapshot(next, onErr) {
        (ouvintes[col] = ouvintes[col] || new Set()).add(next);
        if (cache[col]) setTimeout(() => emitir(col));
        atualizar(col).then(() => { if (cache[col]) next({ docs: cache[col].map((x) => ({ id: x.id, exists: true, data: () => x.data, metadata: META })), size: cache[col].length, empty: !cache[col].length, metadata: META, docChanges: () => [] }); })
          .catch((e) => onErr && onErr(e));
        return () => ouvintes[col].delete(next);
      },
    };
  }

  const db = {
    collection: (c) => colRef(c),
    doc: (p) => { const [c, id] = String(p).split('/'); return docRef(c, id); },
  };

  // Reduz a foto no próprio aparelho antes de enviar (até 1000 px, JPEG).
  async function reduzir(blob) {
    if (!/^image\/(jpeg|png|webp)$/.test(blob.type)) return blob;
    try {
      const img = await createImageBitmap(blob);
      const k = Math.min(1, 1000 / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
      const out = await new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.82));
      return out && out.size < blob.size ? out : blob;
    } catch { return blob; }
  }

  const assets = {
    async upload(blob, opcoes) {
      const b = await reduzir(blob);
      return chamar('POST', '/api/fotos', b, (opcoes && opcoes.type) || b.type);
    },
    async delete(ref) {
      const id = String(ref).replace(/^.*\/_blob\//, '');
      return chamar('DELETE', '/api/fotos/' + encodeURIComponent(id));
    },
    async list() { return { assets: [], usage: {} }; },
  };

  const user = { can: async () => true, canEdit: async () => true, isOwner: async () => true, id: async () => 'dono' };

  // ---------- login ----------
  let pronto, liberar;
  pronto = new Promise((ok) => { liberar = ok; });

  function el(tag, attrs, filhos) {
    const e = document.createElement(tag);
    Object.entries(attrs || {}).forEach(([k, v]) => { if (k === 'style') e.style.cssText = v; else e.setAttribute(k, v); });
    (filhos || []).forEach((f) => e.append(f));
    return e;
  }

  let telaLogin = null;
  function mostrarLogin() {
    if (telaLogin) return;
    const msg = el('p', { style: 'min-height:20px;color:#c4241b;font-size:14px;margin:8px 0 0' });
    const campo = el('input', { type: 'password', autocomplete: 'current-password', required: '', placeholder: 'Senha', 'aria-label': 'Senha',
      style: 'width:100%;font:16px Inter,system-ui,sans-serif;padding:12px 14px;border:1px solid #d8d2cb;border-radius:10px;min-height:48px;box-sizing:border-box' });
    const botao = el('button', { type: 'submit', style: 'width:100%;margin-top:12px;min-height:48px;border:0;border-radius:10px;background:#ee4d2d;color:#fff;font:700 16px Inter,system-ui,sans-serif;cursor:pointer' }, ['Entrar']);
    const form = el('form', { style: 'background:#fff;color:#1b1714;border-radius:16px;padding:28px;width:min(360px,92vw);box-shadow:0 20px 60px rgba(0,0,0,.3)' }, [
      el('h2', { style: 'margin:0 0 4px;font:700 26px "Inter Tight",Inter,system-ui,sans-serif' }, ['Estoque da loja']),
      el('p', { style: 'margin:0 0 16px;color:#6d655d;font-size:14px' }, ['Digite a senha para entrar.']),
      campo, msg, botao,
    ]);
    telaLogin = el('div', { role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Entrar',
      style: 'position:fixed;inset:0;z-index:1000;display:grid;place-items:center;background:rgba(20,15,10,.72);backdrop-filter:blur(4px)' }, [form]);
    form.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      botao.disabled = true; msg.textContent = '';
      try {
        const r = await fetch('/api/login', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ senha: campo.value }) });
        if (r.ok) { location.reload(); return; }
        let m = 'Não foi possível entrar.'; try { m = (await r.json()).error || m; } catch { /* */ }
        msg.textContent = m; campo.select();
      } catch { msg.textContent = 'Sem conexão. Tente de novo.'; }
      botao.disabled = false;
    });
    const por = () => { document.body.append(telaLogin); campo.focus(); };
    document.body ? por() : document.addEventListener('DOMContentLoaded', por);
  }

  function botaoSair() {
    const h = document.querySelector('header');
    if (!h || document.getElementById('sair')) return;
    const b = el('button', { id: 'sair', type: 'button', 'aria-label': 'Sair do sistema',
      style: 'position:absolute;top:14px;right:max(5vw,16px);background:rgba(255,255,255,.18);color:#fff;border:1px solid rgba(255,255,255,.4);border-radius:99px;padding:8px 16px;font:600 14px Inter,system-ui,sans-serif;cursor:pointer;min-height:40px' }, ['Sair']);
    b.addEventListener('click', async () => { try { await fetch('/api/logout', { method: 'POST', credentials: 'same-origin' }); } finally { location.reload(); } });
    h.style.position = 'relative'; h.append(b);
  }

  (async function verificar() {
    try {
      const r = await fetch('/api/me', { credentials: 'same-origin' });
      if (r.ok) {
        liberar();
        document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', botaoSair) : botaoSair();
      } else if (r.status === 401) mostrarLogin();
      else {
        let m = 'Erro ao conectar ao servidor.'; try { m = (await r.json()).error || m; } catch { /* */ }
        console.error(m); const st = () => { const s = document.getElementById('status'); if (s) { s.className = 'msg e'; s.textContent = m; } };
        document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', st) : st();
      }
    } catch { mostrarLogin(); }
  })();

  window.claude = Object.freeze({
    async use(nome) {
      await pronto;
      return nome === 'db' ? db : nome === 'assets' ? assets : nome === 'user' ? user : null;
    },
  });
})();
