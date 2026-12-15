// Criptografa o JSON publicado no GitHub Pages (que é público).
// gzip -> AES-256-GCM com chave derivada da senha (PBKDF2-SHA256).
// O navegador faz o caminho inverso com a chave que vem no #k= do link.

import { gzipSync, gunzipSync } from 'node:zlib';
import { webcrypto as crypto } from 'node:crypto';

const ITER = 210000;
const b64 = (u8) => Buffer.from(u8).toString('base64');
const unb64 = (s) => new Uint8Array(Buffer.from(s, 'base64'));

async function deriveKey(pass, salt) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pass), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: ITER, hash: 'SHA-256' }, base,
    { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

export async function encryptJson(obj, pass) {
  if (!pass || pass.length < 16) throw new Error('DATA_KEY precisa ter 16+ caracteres');
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(pass, salt);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, gzipSync(JSON.stringify(obj))));
  return { v: 1, kdf: 'PBKDF2-SHA256', iter: ITER, salt: b64(salt), iv: b64(iv), ct: b64(ct) };
}

export async function decryptJson(env, pass) {
  const key = await deriveKey(pass, unb64(env.salt));
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(env.iv) }, key, unb64(env.ct));
  return JSON.parse(gunzipSync(Buffer.from(pt)).toString('utf8'));
}
