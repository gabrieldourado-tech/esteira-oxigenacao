import { test } from 'node:test';
import assert from 'node:assert/strict';
import { encryptJson, decryptJson } from './crypto.mjs';
import { createClickUp } from './clickup.mjs';
import { mockFromClickUp, fromApi, limparChave } from './crm.mjs';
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

test('Contrato do dev: fromApi classifica a esteira e filtra fora do escopo', () => {
  const base = { id: 'of_1', nome: 'x', status: 'Enviado', nutricao: true };
  assert.equal(fromApi({ ...base, tipo: 'pack', pack_numero: 107 }).esteira, 'ads');
  assert.equal(fromApi({ ...base, tipo: 'lead', categoria: 'troca_de_pote', close: 2 }).esteira, 'troca');
  assert.equal(fromApi({ ...base, tipo: 'lead', categoria: 'leads_microleads', close: 2 }).esteira, 'close');
  assert.equal(fromApi({ ...base, tipo: 'microlead', categoria: 'leads_microleads', close: 1 }).esteira, 'microlead');
  assert.equal(fromApi({ ...base, tipo: 'presell' }).esteira, 'presell');
  assert.equal(fromApi({ ...base, tipo: 'oferta_producao' }).fora_do_escopo, true);
  assert.equal(fromApi({ ...base, tipo: 'oferta', categoria: null }).fora_do_escopo, true);
  assert.equal(fromApi({ ...base, tipo: 'lead', nutricao: false }).fora_do_escopo, true);
  assert.equal(fromApi({ ...base, tipo: 'lead', status: 'Arquivado' }).archived, true);
  assert.equal(fromApi({ ...base, tipo: 'lead' }).crm_url, 'https://affiliatecenter.replit.app/materials?material=of_1');
  const a = fromApi({ ...base, tipo: 'lead', afiliados: [{ id: 'w', nome: 'Wahaha', status: 'A enviar' }], copy: [{ nome: 'Vinicius Rosendo' }] });
  assert.deepEqual(a.affiliate_queue, [{ affiliate_id: 'w', affiliate_name: 'Wahaha', status: 'A enviar' }]);
  assert.equal(a.copywriter.name, 'Vinicius Rosendo');
});

test('ClickUp: updatedSince manda list_ids[] repetido e date_updated_gt', async () => {
  let seen;
  const fakeFetch = async (url) => { seen = new URL(url); return { status: 200, ok: true, headers: new Map(), json: async () => ({ tasks: [], last_page: true }) }; };
  const cu = createClickUp({ token: 'x', minIntervalMs: 0, fetchImpl: fakeFetch });
  await cu.updatedSince('3076960', ['1', '2'], 1234.7);
  assert.equal(seen.pathname, '/api/v2/team/3076960/task');
  assert.deepEqual(seen.searchParams.getAll('list_ids[]'), ['1', '2']);
  assert.equal(seen.searchParams.get('date_updated_gt'), '1234');
  assert.equal(seen.searchParams.get('include_closed'), 'true');
});

test('Chave do CRM: aceita com prefixo, Bearer, aspas e espaços', () => {
  for (const k of ['abc123', ' abc123\n', 'ESPELHO_READ_KEY=abc123', 'Bearer abc123', '"abc123"', 'ESPELHO_READ_KEY= abc123 ']) assert.equal(limparChave(k), 'abc123');
});
