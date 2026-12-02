import { json } from '../../../lib/seguranca.js';

const TIPOS = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);
const MAX = 1.2 * 1024 * 1024; // a página reduz a foto antes de enviar

function paraBase64(buf) {
  const bytes = new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

function assinaturaConfere(tipo, b) {
  if (tipo === 'image/jpeg') return b[0] === 0xff && b[1] === 0xd8;
  if (tipo === 'image/png') return b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47;
  if (tipo === 'image/gif') return b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46;
  if (tipo === 'image/webp') return b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45;
  return false;
}

export async function onRequestPost({ request, env }) {
  const tipo = (request.headers.get('content-type') || '').split(';')[0].trim();
  if (!TIPOS.has(tipo)) return json({ error: 'Use uma foto JPG, PNG, WEBP ou GIF.', code: 'unsupported_type' }, 415);
  const buf = await request.arrayBuffer();
  if (!buf.byteLength) return json({ error: 'Arquivo vazio.' }, 400);
  if (buf.byteLength > MAX) return json({ error: 'Foto grande demais.', code: 'too_large' }, 413);
  if (!assinaturaConfere(tipo, new Uint8Array(buf))) return json({ error: 'O arquivo não é uma imagem válida.', code: 'unsupported_type' }, 415);
  const id = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');
  await env.DB.prepare('INSERT INTO fotos (id, tipo, dados, criado) VALUES (?, ?, ?, ?)').bind(id, tipo, paraBase64(buf), Date.now()).run();
  return json({ id, url: `/_blob/${id}`, sizeBytes: buf.byteLength, contentType: tipo }, 201);
}
