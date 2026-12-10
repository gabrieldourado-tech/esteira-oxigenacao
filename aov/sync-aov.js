// Central AOV (painel do Kaplan) — coleta no ClickUp tudo o que está em aberto:
//  A) a pasta Squad AOV inteira (tasks e subtasks), com os mesmos filtros da view "AOV Daily"
//     (sem standby/feito/cancelado e sem Segmentação "Implementação" e "Follow-up");
//  B) as tasks dos editores de AOV em qualquer lugar do ClickUp (inclusive o espaço Marketing).
// Uso direto: `node aov/sync-aov.js` grava aov/data.json (cópia de reserva no site).
// O robô ao vivo (live-aov.js) usa a função rodada() a cada minuto.
const fs = require('fs');
const path = require('path');

const TEAM = '3076960';
const DIR = __dirname;
const CONFIG = JSON.parse(fs.readFileSync(path.join(DIR, 'config.json'), 'utf8'));
const CAMPO_SEG = '7b4ffd6c-5484-4ecb-a389-1306c2b1cb60';
const CAMPO_PRODUTO = '566f3dee-b212-4274-8c34-e21044d34445';
const INSTITUTO = CONFIG.instituto;

let ultima = 0;
const dorme = (ms) => new Promise((r) => setTimeout(r, ms));
async function api(p, tentativa = 0) {
  const espera = 650 - (Date.now() - ultima);
  if (espera > 0) await dorme(espera);
  ultima = Date.now();
  const r = await fetch('https://api.clickup.com/api/v2' + p, { headers: { Authorization: process.env.CLICKUP_TOKEN } });
  if (r.status === 429 && tentativa < 6) {
    const reset = Number(r.headers.get('x-ratelimit-reset')) * 1000;
    await dorme(Math.min(65000, reset ? Math.max(2000, reset - Date.now() + 500) : 15000));
    return api(p, tentativa + 1);
  }
  if (r.status >= 500 && tentativa < 3) { await dorme(3000); return api(p, tentativa + 1); }
  if (!r.ok) throw new Error(`ClickUp ${r.status} em ${p}: ${(await r.text()).slice(0, 200)}`);
  return r.json();
}
async function tarefasTime(query, max = 40) {
  const todas = [];
  for (let page = 0; page < max; page++) {
    const r = await api(`/team/${TEAM}/task?${query}&page=${page}`);
    todas.push(...(r.tasks || []));
    if (r.last_page !== false || !(r.tasks || []).length) break;
  }
  return todas;
}
const qs = (o) => Object.entries(o).flatMap(([k, v]) => (Array.isArray(v) ? v.map((x) => `${encodeURIComponent(k)}[]=${encodeURIComponent(x)}`) : [`${encodeURIComponent(k)}=${encodeURIComponent(v)}`])).join('&');
const num = (v) => (v == null || v === '' ? null : Number(v));
const semAcento = (x) => String(x || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
const RX_FORA = new RegExp(CONFIG.status_fora);
const PRI = { urgent: 1, high: 2, normal: 3, low: 4 };

const editores = CONFIG.pessoas.filter((p) => p.papel === 'editor' || p.papel === 'lider').map((p) => p.id);

function segIds(t) {
  const c = (t.custom_fields || []).find((x) => x.id === CAMPO_SEG);
  if (!c || !Array.isArray(c.value)) return [];
  return c.value.map((v) => (v && v.id) || v).filter(Boolean);
}
function segNome(t) {
  const c = (t.custom_fields || []).find((x) => x.id === CAMPO_SEG);
  if (!c || !Array.isArray(c.value) || !c.value.length) return null;
  const ops = (c.type_config && c.type_config.options) || [];
  const v = c.value[0]; const o = ops.find((x) => x.id === ((v && v.id) || v));
  return o ? (o.label || o.name) : null;
}
// nome do produto (campo 🍯 Produto, dropdown); null se vazio
function produtoNome(t) {
  const c = (t.custom_fields || []).find((x) => x.id === CAMPO_PRODUTO);
  if (!c || c.value == null || c.value === '') return null;
  const ops = (c.type_config && c.type_config.options) || [];
  const v = c.value;
  const o = ops.find((x) => x.id === v) || ops.find((x) => String(x.orderindex) === String(v));
  return o ? String(o.name || o.label || '').trim() || null : null;
}
// a task ainda está em aberto para o painel?
function aberta(t) {
  const tipo = (t.status && t.status.type) || '';
  if (tipo === 'closed' || tipo === 'done') return false;
  if (RX_FORA.test(semAcento(t.status && t.status.status))) return false;
  if (t.archived) return false;
  return true;
}
function origemDe(t) {
  if (t.folder && String(t.folder.id) === CONFIG.pasta_aov) return 'AOV';
  const esp = t.space && CONFIG.espacos[String(t.space.id)];
  return esp === 'Marketing' ? 'Marketing' : esp || 'Outro';
}
// devolve o registro do painel ou null (fora do escopo)
function normaliza(t) {
  if (!aberta(t)) return null;
  const naAov = t.folder && String(t.folder.id) === CONFIG.pasta_aov;
  const resp = (t.assignees || []).map((u) => u.id).filter((id) => id !== INSTITUTO);
  const temEditor = resp.some((id) => editores.includes(id));
  if (!naAov && !temEditor) return null; // fora da pasta AOV só entra task de editor
  if (segIds(t).some((id) => CONFIG.segmentacao_fora.includes(id))) return null;
  const soInstituto = (t.assignees || []).length > 0 && resp.length === 0;
  const espera = (t.dependencies || []).filter((d) => d.task_id === t.id && d.depends_on).map((d) => d.depends_on);
  return {
    id: t.id,
    url: t.url,
    nome: t.name || '',
    pai: t.parent || null,
    lista: { id: t.list && t.list.id, nome: t.list && t.list.name },
    pasta: { id: t.folder && t.folder.id, nome: t.folder && t.folder.name },
    origem: origemDe(t),
    status: String((t.status && t.status.status) || '').toLowerCase(),
    cor: (t.status && t.status.color) || null,
    pri: t.priority ? PRI[t.priority.priority] || null : null,
    prazo: num(t.due_date),
    inicio: num(t.start_date),
    criado: num(t.date_created),
    atualizado: num(t.date_updated),
    ordem: Number(t.orderindex) || 0,
    resp,
    container: soInstituto, // task mãe do "Instituto Experience": só dá nome às subtasks
    espera,
    seg: segNome(t),
    produto: produtoNome(t),
  };
}

// ---------- uma rodada ----------
async function rodada(estado, { incremental = false, desde = 0 } = {}) {
  const inicio = Date.now();
  if (!estado.listasAov || !incremental) {
    estado.listasAov = (await api(`/folder/${CONFIG.pasta_aov}/list?archived=false`)).lists.map((l) => l.id);
  }
  const base = incremental
    ? { include_closed: 'true', subtasks: 'true', date_updated_gt: Math.floor(desde), order_by: 'updated' }
    : { include_closed: 'false', subtasks: 'true' };
  const brutasAov = await tarefasTime(qs({ ...base, list_ids: estado.listasAov }));
  const brutasEd = await tarefasTime(qs({ ...base, assignees: editores }));

  if (!incremental || !estado.tasks) { estado.tasks = new Map(); }
  if (!estado.nomes) estado.nomes = new Map();
  if (!estado.status) estado.status = new Map();
  let alteradas = 0;
  const vistas = new Set();
  for (const t of [...brutasAov, ...brutasEd]) {
    if (vistas.has(t.id)) continue; vistas.add(t.id);
    estado.nomes.set(t.id, { nome: t.name || '', url: t.url, pai: t.parent || null, produto: produtoNome(t) });
    const r = normaliza(t);
    const antes = estado.tasks.get(t.id);
    if (r) { if (!antes || JSON.stringify(antes) !== JSON.stringify(r)) { estado.tasks.set(t.id, r); alteradas++; } }
    else if (antes) { estado.tasks.delete(t.id); alteradas++; }
  }

  // nome das tasks mãe que não vieram na busca (Marketing ou mães já concluídas)
  const faltam = [...new Set([...estado.tasks.values()].map((x) => x.pai).filter((id) => id && !estado.nomes.has(id)))].slice(0, 40);
  for (const id of faltam) {
    try { const t = await api(`/task/${id}`); estado.nomes.set(id, { nome: t.name || '', url: t.url, pai: t.parent || null, produto: produtoNome(t) }); }
    catch (e) { estado.nomes.set(id, { nome: '', url: `https://app.clickup.com/t/${id}`, pai: null, produto: null }); }
  }
  // status de cada lista (para o Kaplan trocar o status pelo painel)
  if (!incremental) estado.status = new Map();
  const listas = [...new Set([...estado.tasks.values()].map((x) => x.lista.id).filter(Boolean))].filter((id) => !estado.status.has(id)).slice(0, 40);
  for (const id of listas) {
    try {
      const l = await api(`/list/${id}`);
      estado.status.set(id, (l.statuses || []).map((s) => ({ s: String(s.status).toLowerCase(), cor: s.color, tipo: s.type })));
    } catch (e) { /* sem a lista: o painel só não oferece a troca de status */ }
  }

  // pessoas: as da configuração + quem mais aparecer como responsável
  const pessoas = CONFIG.pessoas.map((p) => ({ ...p }));
  const conhecidas = new Set(pessoas.map((p) => p.id));
  if (!estado.extras) estado.extras = new Map();
  for (const t of [...brutasAov, ...brutasEd]) for (const u of t.assignees || []) {
    if (u.id !== INSTITUTO && !conhecidas.has(u.id)) estado.extras.set(u.id, String(u.username || '').replace(/\s*\|.*$/, '').trim());
  }
  const emUso = new Set([...estado.tasks.values()].flatMap((x) => x.resp));
  for (const [id, nome] of estado.extras) if (emUso.has(id)) pessoas.push({ id, nome, curto: nome.split(' ')[0], papel: 'outro', cor: '#94A3B8' });

  const usados = new Set([...estado.tasks.values()].map((x) => x.pai).filter(Boolean));
  const pais = {};
  for (const id of usados) { const n = estado.nomes.get(id); if (n) pais[id] = n; }
  const dados = {
    versao: 1,
    sincronizado_em: new Date(inicio).toISOString(),
    pessoas,
    supervisores: CONFIG.supervisores,
    status_listas: Object.fromEntries(estado.status),
    pais,
    tasks: [...estado.tasks.values()],
    regras: { agora: CONFIG.status_agora, revisao: CONFIG.status_revisao, bloqueado: CONFIG.status_bloqueado },
  };
  console.log(`${incremental ? 'incremental' : 'completa'}: ${dados.tasks.length} tasks abertas · ${Object.keys(pais).length} mães · alteradas ${alteradas}`);
  return { dados, alteradas, inicio };
}

module.exports = { rodada, normaliza };

if (require.main === module) {
  if (!process.env.CLICKUP_TOKEN) { console.error('Falta o segredo CLICKUP_TOKEN.'); process.exit(1); }
  rodada({}, { incremental: false })
    .then(({ dados }) => { fs.writeFileSync(path.join(DIR, 'data.json'), JSON.stringify(dados)); console.log('ok: aov/data.json'); })
    .catch((e) => { console.error(e); process.exit(1); });
}
