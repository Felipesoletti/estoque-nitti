// Entrega a foto de um produto (só para quem está logado: o _middleware confere).
export async function onRequestGet({ env, params }) {
  if (!/^[a-f0-9]{32}$/.test(params.id)) return new Response('Não encontrado', { status: 404 });
  const r = await env.DB.prepare('SELECT tipo, dados FROM fotos WHERE id = ?').bind(params.id).first();
  if (!r) return new Response('Não encontrado', { status: 404 });
  const bin = atob(r.dados);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Response(bytes, {
    headers: {
      'content-type': r.tipo,
      'cache-control': 'private, max-age=31536000, immutable',
      'x-content-type-options': 'nosniff',
      'content-security-policy': "default-src 'none'; sandbox",
    },
  });
}
