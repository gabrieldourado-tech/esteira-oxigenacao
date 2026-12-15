import { test } from 'node:test';
import assert from 'node:assert/strict';
import { encryptJson, decryptJson } from './crypto.mjs';
import { createClickUp } from './clickup.mjs';
import { mockFromClickUp } from './crm.mjs';
import { reconcile } from './engine.mjs';
import { tasks } from './fixtures-tasks.mjs';

test('criptografia: ida e volta; chave errada falha', async () => {
  const env = await encryptJson({ a: 1, nome: 'Ação' }, 'chave-de-teste-1234567');
  assert.deepEqual(await decryptJson(env, 'chave-de-teste-1234567'), { a: 1, nome: 'Ação' });
  await assert.rejects(decryptJson(env, 'chave-errada-xxxxxxxxx'));
});

test('ClickUp: só GET, pagina até last_page e espera em 429', async () => {
  const calls = [];
  let n = 0;
  const fakeFetch = async (url, opts) => {
    calls.push({ url: String(url), method: opts?.method || 'GET' });
    n++;
    if (n === 1) return { status: 429, ok: false, headers: new Map([['x-ratelimit-reset', String(Math.floor(Date.now() / 1000))]]), text: async () => '' };
    const page = Number(new URL(url).searchParams.get('page'));
    return { status: 200, ok: true, headers: new Map(), json: async () => ({ tasks: [{ id: `t${page}` }], last_page: page === 1 }) };
  };
  const cu = createClickUp({ token: 'x', minIntervalMs: 0, fetchImpl: fakeFetch });
  const out = await cu.listTasks('123', { includeClosed: true });
  assert.deepEqual(out.map((t) => t.id), ['t0', 't1']);
  assert.ok(calls.every((c) => c.method === 'GET'));
  assert.equal(calls.length, 3);
});

test('CRM de exemplo é cópia do ClickUp: não inventa divergência de CRM', () => {
  const crm = mockFromClickUp(tasks);
  assert.ok(crm.length > 5);
  const out = reconcile({ tasks, crm });
  const inventadas = out.rows.flatMap((r) => r.chips).filter((c) => /^(Só no CRM|Só no ClickUp|Copywriter|Drive|Produto|Nicho|Editor|Quantidade)/.test(c.text));
  assert.deepEqual(inventadas, []);
});
