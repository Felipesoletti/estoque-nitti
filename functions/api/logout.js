import { json, cookieSaida } from '../../lib/seguranca.js';

export async function onRequestPost() {
  return json({ ok: true }, 200, { 'set-cookie': cookieSaida() });
}
