import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { reconcile, classifyDemand, splitTracking, trackKey, driveId } from './engine.mjs';
import { normalizeTask } from './normalize.mjs';
import { tasks, crm } from './fixtures-tasks.mjs';
import { SEV } from './config.mjs';

const out = reconcile({ tasks, crm, now: 0 });
const row = (key) => out.rows.find((r) => r.key === key);
const chips = (key) => (row(key)?.chips || []).map((c) => c.text);

test('Track IDs: vários no mesmo campo e normalização de PACK', () => {
  assert.deepEqual(splitTracking('MT487-A, MT488-B'), ['MT487-A', 'MT488-B']);
  assert.equal(trackKey('P0136'), 'PACK136');
  assert.equal(trackKey('pack07'), 'PACK7');
});

test('Classificação das demandas pelos títulos reais', () => {
  const c = (s) => classifyDemand(s);
  assert.deepEqual(c('🔔 Leva de 10 Novos Ads [Rosedil] [Sem Famosos]'), { type: 'ads', n: 10 });
  assert.deepEqual(c('📋 Criação de 02 Novas Microleads [MemoHoney]'), { type: 'microlead', n: 2 });
  assert.deepEqual(c('📋 Criação de 01 Nova Lead [Sodapeak]'), { type: 'lead', n: 1 });
  assert.deepEqual(c('🔄 Troca de Pote [INT] [NailsClean]'), { type: 'troca', n: 1 });
  assert.deepEqual(c('🎬 Novo Close de Natal [MemoHoney]'), { type: 'close', n: 1 });
  assert.deepEqual(c('Adaptação de Preço [X]'), { type: 'close', n: 1 });
  assert.deepEqual(c('🔔 Leva de 1 Nova Presell [Gelagen]'), { type: 'presell', n: 1 });
  assert.deepEqual(c('🔔 Leva de 3 Novas Presells [Gelagen]'), { type: 'presell', n: 3 });
  assert.deepEqual(c('Criação de Novo BackRedirect [X]'), { type: 'backredirect', n: 1 });
  assert.equal(c('📦 Criação Novo Produto [Zumbido]'), null);
  assert.equal(c('🎬 Criação de 5 Vídeos-Reviews - SIX #9'), null);
  assert.equal(c('Leva de 10 Variações de Ads').variacoes, true);
  assert.equal(c('🔔 Leva de 15 Variações [HoneyBreath]').variacoes, true);
  assert.deepEqual(c('🔔 Leva de 15 Novos Ads [Sodatide] [2 Bodys Novos + Variações]'), { type: 'ads', n: 15 });
});

test('Em produção: microleads contam N; leva de Ads conta 1 (igual ao CRM); standby não conta', () => {
  assert.deepEqual(out.scoreboard.microlead.producao, { cu: 2, crm: 2 });
  assert.deepEqual(out.scoreboard.ads.producao, { cu: 1, crm: 1 });
  assert.equal(out.scoreboard.troca.producao.cu, 0); // D4 está em standby
});

test('Demanda com 2 Track IDs gera 2 linhas, sem divergência; produto por código (MMH) aceito', () => {
  assert.deepEqual(chips('MT487-MMH-VT-VSL10-L1-ML1-CL1'), []);
  assert.deepEqual(chips('MT488-MMH-VT-VSL10-L1-ML2-CL1'), []);
  assert.match(row('MT488-MMH-VT-VSL10-L1-ML2-CL1').name, /MT488/);
});

test('Leva de Ads sem Tracking casa pela task de origem', () => {
  assert.deepEqual(chips('TASK:D2'), []);
});

test('Status errado: ClickUp enviado × CRM Disponível, copy diferente, Drive igual em outro formato', () => {
  const c = chips('MT473-EHB-TL-VSL1-L5-CL1');
  assert.ok(c.some((x) => x.startsWith('Status: ClickUp enviado × CRM Disponível')));
  assert.ok(c.some((x) => x.startsWith('Copywriter: Vinícius Rosendo × Titto')));
  assert.ok(!c.includes('Drive diferente'));
  assert.ok(!c.some((x) => x.startsWith('Nicho'))); // Lung × Lungs é o mesmo
  assert.equal(row('MT473-EHB-TL-VSL1-L5-CL1').severity, 3);
});

test('PACK dividido em 3 cards = 1 material; editores somados', () => {
  const r = row('PACK136');
  assert.equal(r.cu.links.length, 3);
  assert.deepEqual(r.chips, []);
  assert.equal(r.cu.editores.length, 3);
  assert.equal(out.scoreboard.ads.pronto.cu, 1);
});

test('Track ID repetido = 1 material, sem erro', () => {
  assert.equal(row('MT413-SRT-BD-VSL1-L14-CL1').cu.links.length, 2);
  assert.deepEqual(chips('MT413-SRT-BD-VSL1-L14-CL1'), []);
});

test('Exceções vão para ignorados, sem contar como erro', () => {
  const ids = out.ignored.map((i) => i.task.id).filter((id) => tasks.some((t) => t.id === id)).sort();
  assert.deepEqual(ids, ['H1', 'L1', 'L2']);
  assert.ok(!out.rows.some((r) => ['H1', 'L1', 'L2'].some((id) => r.cu?.links.some((l) => l.url.endsWith(id)))));
});

test('Presell em "materiais prontos" é erro; Só no ClickUp/Só no CRM', () => {
  assert.ok(chips('PS12-OLC-BD').some((x) => x.startsWith('Presell deveria')));
  assert.ok(chips('PS12-OLC-BD').includes('Só no ClickUp'));
  assert.ok(chips('MT999-ZZZ-CL1').includes('Só no CRM'));
});

test('Checagem interna: só subtask aberta sem responsável real nas demandas; cópias da esteira ignoradas', () => {
  const ids = out.internal.map((i) => i.task.id).sort();
  assert.deepEqual(ids, ['D1a2']);
  assert.ok(!ids.includes('D1a3')); // fechada
  assert.ok(!ids.includes('D1a'));  // tem filhas: não é folha
  assert.ok(!ids.includes('C1s'));  // subtask copiada no card da esteira
});

test('Enviado no ClickUp com afiliado ainda "A enviar" no CRM', () => {
  const t2 = tasks.map((x) => x.id === 'C1' ? x : x);
  const crm2 = crm.map((x) => x.id === 'c3' ? { ...x, status: 'Enviado' } : x);
  const r = reconcile({ tasks: t2, crm: crm2 }).rows.find((x) => x.key === 'MT473-EHB-TL-VSL1-L5-CL1');
  assert.ok(r.chips.some((c) => c.text.includes("'A enviar'")));
});

test('Prontos no ClickUp + material já Enviado + afiliado "A enviar" = aguardando CX, não é erro', () => {
  const t2 = tasks.map((x) => x.id === 'C1' ? { ...x, status: 'materiais prontos', statusType: 'open' } : x);
  const crm2 = crm.map((x) => x.id === 'c3' ? { ...x, status: 'Enviado',
    affiliate_queue: [{ affiliate_name: 'Wahaha', status: 'A enviar' }, { affiliate_name: 'LDS', status: 'Enviado' }] } : x);
  const r = reconcile({ tasks: t2, crm: crm2 }).rows.find((x) => x.key === 'MT473-EHB-TL-VSL1-L5-CL1');
  assert.ok(!r.chips.some((c) => c.sev === SEV.STATUS), JSON.stringify(r.chips));
  assert.equal(r.aguardandoCX, true);
});

test('Prontos no ClickUp + material Enviado + ninguém "A enviar" continua sendo erro de status', () => {
  const t2 = tasks.map((x) => x.id === 'C1' ? { ...x, status: 'materiais prontos', statusType: 'open' } : x);
  const crm2 = crm.map((x) => x.id === 'c3' ? { ...x, status: 'Enviado', affiliate_queue: [{ affiliate_name: 'Wahaha', status: 'Enviado' }] } : x);
  const r = reconcile({ tasks: t2, crm: crm2 }).rows.find((x) => x.key === 'MT473-EHB-TL-VSL1-L5-CL1');
  assert.ok(r.chips.some((c) => c.text.startsWith('Status: ClickUp prontos')));
  assert.equal(r.aguardandoCX, false);
});

test('Ordenação: status errado antes de sem par antes de campo', () => {
  const sev = out.rows.map((r) => r.severity);
  assert.deepEqual(sev, [...sev].sort((a, b) => b - a));
});

test('Afiliado: ignora qualquer sufixo depois de "<>" (ex.: "<> GEX Experience Group")', () => {
  const t2 = tasks.map((x) => x.id === 'C1' ? { ...x, fields: { ...x.fields, afiliados: [{ id: 'z', name: 'PR TEAM <> GEX Experience Group' }] } } : x);
  const crm2 = crm.map((x) => x.id === 'c3' ? { ...x, affiliate_queue: [{ affiliate_name: 'PR TEAM', status: 'A enviar' }] } : x);
  const r = reconcile({ tasks: t2, crm: crm2 }).rows.find((x) => x.key === 'MT473-EHB-TL-VSL1-L5-CL1');
  assert.ok(!r.chips.some((c) => c.text.startsWith('Afiliado')));
});

test('Close: CRM registra como Lead e aponta a subtask; casa com a demanda e conta como Close', () => {
  assert.deepEqual(out.scoreboard.close.producao, { cu: 1, crm: 1 });
  assert.equal(out.rows.find((r) => r.key === 'TASK:DC').crm.statusText, 'Em produção');
  assert.ok(!out.rows.some((r) => r.key === 'MT001-OLD')); // arquivado não entra
});

test('Nicho: "Memory" no ClickUp = "Memory Loss" no CRM', () => {
  const t2 = tasks.map((x) => x.id === 'C1' ? { ...x, fields: { ...x.fields, nicho: 'Memory' } } : x);
  const crm2 = crm.map((x) => x.id === 'c3' ? { ...x, niche: 'Memory Loss' } : x);
  const r = reconcile({ tasks: t2, crm: crm2 }).rows.find((x) => x.key === 'MT473-EHB-TL-VSL1-L5-CL1');
  assert.ok(!r.chips.some((c) => c.text.startsWith('Nicho')));
});

test('Status do CRM: "Não testado" e "Não validado" contam como enviado', async () => {
  const { crmState } = await import('./engine.mjs');
  assert.equal(crmState('Não testado'), 'enviado');
  assert.equal(crmState('Não validado'), 'enviado');
  assert.equal(crmState('Validado'), 'enviado');
});

test('Link do ClickUp errado no CRM (aponta demanda de outro tipo) não casa e vira aviso', () => {
  const crm2 = [...crm, { id: 'px', type: 'presell', esteira: 'presell', name: 'Leva de 2 Novas Presells [Olicept]', status: 'Em produção', clickup_task_id: 'D1a' }];
  const o = reconcile({ tasks, crm: crm2 });
  const r = o.rows.find((x) => x.key === 'CRM:px');
  assert.ok(r && r.chips.some((c) => c.text.includes('outro tipo')));
  assert.equal(o.scoreboard.presell.producao.crm, 1);
  assert.deepEqual(o.rows.find((x) => x.key === 'MT487-MMH-VT-VSL10-L1-ML1-CL1').chips, []);
});

test('Nomenclatura: e-mails diferentes com mesmo nome = mesma pessoa; nicho Rejuvenation = Skin; produto "(caps)"', () => {
  const t2 = tasks.map((x) => x.id === 'C1' ? { ...x, fields: { ...x.fields, nicho: 'Rejuvenation', produto: 'Alkapic', copywriter: [{ name: 'Vinícius Rosendo', email: 'pessoal@gmail.com' }] } } : x);
  const crm2 = crm.map((x) => x.id === 'c3' ? { ...x, niche: 'Skin', product: 'AlkaPic (caps)', copywriter: { name: 'Vinicius Rosendo', email: 'vinicius@empresa.com' } } : x);
  const r = reconcile({ tasks: t2, crm: crm2 }).rows.find((x) => x.key === 'MT473-EHB-TL-VSL1-L5-CL1');
  assert.ok(!r.chips.some((c) => /^(Nicho|Produto|Copywriter)/.test(c.text)), JSON.stringify(r.chips));
});

const card = (id, tracking, extra = {}) => ({ id, listId: '901329213413', name: id, url: 'u-' + id, parentId: null, status: 'enviado pros afiliados', statusType: 'closed', dateCreated: Date.parse('2026-11-01'), assignees: [], ...extra, fields: { tracking, segmentacao: ['Lead'], afiliados: [], copywriter: [], ...(extra.fields || {}) } });
const crmItem = (id, track, extra = {}) => ({ id, type: 'lead', esteira: 'lead', track_id: track, status: 'Enviado', copywriter: { name: 'Allan Brandão' }, editors: [{ name: 'Rapha' }], created_at: '2026-12-01T00:00:00Z', ...extra });

test('Regra 1: só pareia pelo Track ID completo com MT; código sem MT nunca casa', () => {
  const o = reconcile({ tasks: [...tasks, card('Y2', 'SRT-BD-VSL1-L12-CL1')], crm: [...crm, crmItem('y', 'MT411-SRT-BD-VSL1-L12-CL1')] });
  assert.ok(o.rows.find((r) => r.key === 'SRT-BD-VSL1-L12-CL1').chips.some((c) => c.text === 'Só no ClickUp'));
  assert.ok(o.rows.find((r) => r.key === 'MT411-SRT-BD-VSL1-L12-CL1').chips.some((c) => c.text === 'Só no CRM'));
});

test('Regra 2: Material GEX = Externo fora; CRM sem card e sem copy/editor vira legado', async () => {
  const { fromApi } = await import('./crm.mjs');
  assert.equal(fromApi({ id: 'e', tipo: 'lead', status: 'Enviado', nutricao: true, material_gex: false }).fora_do_escopo, true);
  assert.equal(fromApi({ id: 'e', tipo: 'lead', status: 'Enviado', nutricao: true, material_gex: 'Externo' }).fora_do_escopo, true);
  const o = reconcile({ tasks, crm: [...crm, crmItem('s1', 'MT304-X', { copywriter: null, editors: [] }), crmItem('s2', 'MT305-X', { editors: [] })] });
  assert.ok(!o.rows.some((r) => ['MT304-X', 'MT305-X'].includes(r.key)));
  assert.equal(o.ignored.filter((i) => i.reason.startsWith('Legado do CRM')).length, 2);
});

test('Regra 3: Ads soma os cards do PACK e compara com criativos únicos (sem 16x9 nem repetido)', async () => {
  const { criativosUnicos } = await import('./engine.mjs');
  assert.equal(criativosUnicos(['SK-P107-GT-AD01-ML.mp4', 'SK-P107-GT-AD01-ML-16x9.mp4', 'SK-P107-GT-AD02-ML.mp4', 'SK-P107-GT-AD02-ML (1).mp4', 'SK-P107-GT-AD03.mp4']), 3);
  const t2 = tasks.map((x) => x.id === 'P2' ? { ...x, fields: { ...x.fields, quantidade: 3 } } : x.id === 'P3' ? { ...x, fields: { ...x.fields, quantidade: 4 } } : x);
  const files = Array.from({ length: 34 }, (_, i) => `AD${String(i + 1).padStart(2, '0')}.mp4`).concat(['AD01-16x9.mp4', 'AD02 (1).mp4']);
  const c2 = crm.map((x) => x.id === 'c4' ? { ...x, arquivos: files } : x);
  const r = reconcile({ tasks: t2, crm: c2 }).rows.find((x) => x.key === 'PACK136');
  assert.equal(r.cu.qtd, 34); assert.equal(r.crm.qtd, 34);
  assert.ok(!r.chips.some((c) => c.text.startsWith('Quantidade')));
  const r2 = reconcile({ tasks: t2, crm }).rows.find((x) => x.key === 'PACK136'); // sem lista de arquivos: não compara
  assert.ok(!r2.chips.some((c) => c.text.startsWith('Quantidade')));
});

test('Regra 4: "Grupo LDS" no ClickUp = "LDS" no CRM', () => {
  const t2 = tasks.map((x) => x.id === 'C1' ? { ...x, fields: { ...x.fields, afiliados: [{ id: 'l', name: 'Grupo LDS <> Experience Group' }] } } : x);
  const c2 = crm.map((x) => x.id === 'c3' ? { ...x, affiliate_queue: [{ affiliate_name: 'LDS', status: 'A enviar' }] } : x);
  const r = reconcile({ tasks: t2, crm: c2 }).rows.find((x) => x.key === 'MT473-EHB-TL-VSL1-L5-CL1');
  assert.ok(!r.chips.some((c) => c.text.startsWith('Afiliado')));
});

test('CRM em produção que vai pro legado não conta no placar', () => {
  const base = reconcile({ tasks, crm }).scoreboard.lead.producao.crm;
  const o = reconcile({ tasks, crm: [...crm, { id: 'lx', type: 'lead', esteira: 'lead', track_id: 'MT252-SDS-VT-VSL2-L1-CL1', status: 'Em produção', copywriter: null, editors: [], created_at: '2026-10-23T00:00:00Z' }] });
  assert.equal(o.scoreboard.lead.producao.crm, base);
  assert.ok(o.ignored.some((i) => i.task.id === 'lx'));
});

test('Regra 5: PACK14, PACK35, MT137, MT470 e OLV-OT-VSL1-L1 vão para o legado', () => {
  const t2 = [...tasks, card('O1', 'OLV-OT-VSL1-L1-CL1'), card('N1', 'MT137-NST-PS-VSL1-L1-ML1-CL1')];
  const c2 = [...crm, crmItem('p14', null, { type: 'Ads/Pack', esteira: 'ads', pack_number: 14 }), crmItem('m470', 'MT470-YGT-JY-VSL1-L1-CL1')];
  const o = reconcile({ tasks: t2, crm: c2 });
  for (const k of ['OLV-OT-VSL1-L1-CL1', 'MT137-NST-PS-VSL1-L1-ML1-CL1', 'PACK14', 'MT470-YGT-JY-VSL1-L1-CL1']) assert.ok(!o.rows.some((r) => r.key === k), k);
  assert.equal(o.ignored.filter((i) => i.reason === 'Legado definido na conferência').length, 4);
});

test('driveId extrai o mesmo ID de formatos diferentes', () => {
  assert.equal(driveId('https://drive.google.com/file/d/1cfHtoWv8ox6_MSaX/view'), driveId('https://drive.google.com/open?id=1cfHtoWv8ox6_MSaX'));
});

test('normalizeTask resolve dropdown por orderindex e labels por id', () => {
  const defs = new Map([
    ['566f3dee-b212-4274-8c34-e21044d34445', { type: 'drop_down', options: [{ id: 'x', name: 'MemoHoney', orderindex: 154 }] }],
    ['7b4ffd6c-5484-4ecb-a389-1306c2b1cb60', { type: 'labels', options: [{ id: 'cb6', label: 'Lead' }] }],
  ]);
  const n = normalizeTask({
    id: 'a', name: 'x', list: { id: '1' }, status: { status: 'materiais prontos', type: 'open' }, date_created: '1',
    custom_fields: [
      { id: '566f3dee-b212-4274-8c34-e21044d34445', type: 'drop_down', value: 154 },
      { id: '7b4ffd6c-5484-4ecb-a389-1306c2b1cb60', type: 'labels', value: ['cb6'] },
      { id: 'e41cdd08-6562-40ba-a28f-b0b5697032ef', type: 'short_text', value: 'MT1-A' },
    ],
  }, defs);
  assert.equal(n.fields.produto, 'MemoHoney');
  assert.deepEqual(n.fields.segmentacao, ['Lead']);
  assert.equal(n.fields.tracking, 'MT1-A');
});

test('SÓ LEITURA: nenhum código do app usa POST/PUT/PATCH/DELETE', () => {
  for (const f of readdirSync(new URL('./', import.meta.url)).filter((x) => x.endsWith('.mjs') && !x.endsWith('.test.mjs'))) {
    const src = readFileSync(new URL(`./${f}`, import.meta.url), 'utf8');
    assert.ok(!/method\s*:\s*['"`](POST|PUT|PATCH|DELETE)/i.test(src), `${f} tem método de escrita`);
  }
});
