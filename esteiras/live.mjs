// Robô ao vivo do Espelho das Esteiras (mesmo padrão da Torre e da Central AOV).
// Fica ligado ~5h40 (o workflow religa), das 6h à meia-noite (Fortaleza):
//   - a cada 10 s pergunta ao ClickUp SÓ o que mudou (1–2 pedidos); o CRM real é relido a cada 1 min;
//   - a cada 10 min faz a leitura completa (pega tasks apagadas ou movidas);
//   - publica os dados CRIPTOGRAFADOS no branch "dados-esteiras":
//       esteiras-data.json + s-<bloco de 10 s>.json (nome novo a cada publicação, foge do cache do GitHub).

import { writeFileSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { ESTEIRAS, DEMANDAS, WORKSPACE_ID } from './config.mjs';
import { createClickUp } from './clickup.mjs';
import { normalizeTask } from './normalize.mjs';
import { montar } from './sync.mjs';
import { loadCrm, mockFromClickUp } from './crm.mjs';
import { encryptJson } from './crypto.mjs';

const MIN = 60e3;
const CICLO = 10e3;
const SLOT = 10e3;
const COMPLETA_CADA = 10 * MIN;
const CRM_CADA = 60e3; // CRM real: 1 leitura por minuto, para não pesar no servidor do Affiliate Center
const DURACAO = Number(process.env.DURACAO_MIN || 340) * MIN;
const RAMO = 'dados-esteiras';
const GUARDAR = 18; // últimos 18 arquivos s-*.json no branch (3 min), caso o GitHub demore a enxergar o mais novo
const sh = (c) => execSync(c, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] }).trim();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const hora = () => Number(new Intl.DateTimeFormat('en-US', { timeZone: 'America/Fortaleza', hour: 'numeric', hourCycle: 'h23' }).format(new Date()));
const log = (...a) => console.log(new Date().toISOString(), ...a);

const LISTAS = [...Object.keys(ESTEIRAS), ...Object.keys(DEMANDAS)];
const cu = createClickUp({ token: process.env.CLICKUP_TOKEN, minIntervalMs: 1000, log });
const estado = { raw: new Map(), defs: new Map(), ultimaCompleta: 0, ultimaLeitura: 0, publicados: [], crm: null, desde: new Map() };
const CRM_MODE = process.env.CRM_MODE || 'mock';

async function leituraCompleta() {
  const raw = new Map();
  for (const id of LISTAS) {
    for (const f of await cu.listFields(id)) estado.defs.set(f.id, { type: f.type, options: f.type_config?.options || [] });
    const esteira = Boolean(ESTEIRAS[id]);
    // esteiras: só cards de topo (subtasks copiadas pelo ClickBot são ignoradas); demandas: só abertas, com subtasks
    for (const t of await cu.listTasks(id, { includeClosed: esteira, subtasks: !esteira })) raw.set(t.id, t);
  }
  estado.raw = raw;
}

async function leituraIncremental(desde) {
  const mudaram = await cu.updatedSince(WORKSPACE_ID, LISTAS, desde);
  for (const t of mudaram) {
    const lista = String(t.list?.id ?? '');
    if (!LISTAS.includes(lista)) { estado.raw.delete(t.id); continue; } // saiu das listas conferidas
    if (t.parent && ESTEIRAS[lista]) continue;                           // subtask copiada no card da esteira
    estado.raw.set(t.id, t);
    estado.desde.delete(t.id); // mudou: relê desde quando está no status
  }
  return mudaram.length;
}

function publicar(json) {
  const slot = Math.floor(Date.now() / SLOT);
  const out = '/tmp/esteiras-data.json';
  writeFileSync(out, json);
  const blob = sh(`git hash-object -w ${out}`);
  estado.publicados = [...estado.publicados.filter((p) => p.slot !== slot), { slot, blob }].slice(-GUARDAR);
  const linhas = [`100644 blob ${blob}\testeiras-data.json`, ...estado.publicados.map((p) => `100644 blob ${p.blob}\ts-${p.slot}.json`)];
  const tree = sh(`printf '${linhas.join('\\n')}\\n' | git mktree`);
  const commit = sh(`git -c user.name=esteira-bot -c user.email=esteira-bot@users.noreply.github.com commit-tree ${tree} -m "Espelho das Esteiras"`);
  sh(`git push -q -f origin ${commit}:refs/heads/${RAMO}`);
}

async function rodada() {
  const inicio = Date.now();
  let modo; let mudaram = 0;
  const antes = cu.stats().requests;
  if (!estado.ultimaCompleta || inicio - estado.ultimaCompleta > COMPLETA_CADA) {
    await leituraCompleta(); estado.ultimaCompleta = inicio; modo = 'completa'; estado.desde.clear();
  } else {
    mudaram = await leituraIncremental(estado.ultimaLeitura - 30e3); modo = 'incremental'; // 30 s de folga contra relógio
  }
  estado.ultimaLeitura = inicio;
  const seen = new Set();
  const tasks = [...estado.raw.values()].filter((t) => !seen.has(t.id) && seen.add(t.id)).map((t) => normalizeTask(t, estado.defs));
  let crmPronto = null;
  if (CRM_MODE === 'http') {
    if (!estado.crm || estado.crm.erro || Date.now() - estado.crm.at > CRM_CADA) {
      if (Date.now() - (estado.crmTentativa || 0) >= (estado.crm?.erro ? CRM_CADA : 0)) {
        estado.crmTentativa = Date.now();
        try {
          estado.crm = { items: await loadCrm({ mode: 'http', url: process.env.CRM_URL, apiKey: process.env.CRM_API_KEY }), at: Date.now() };
        } catch (e) {
          console.error('CRM falhou:', e.message);
          // mantém a última leitura boa; se nunca leu, segue só com o ClickUp e avisa na tela
          if (!estado.crm || estado.crm.erro) estado.crm = { items: null, at: 0, erro: e.message };
          else estado.crm.erroRecente = e.message;
        }
      }
    }
    crmPronto = estado.crm.items ? estado.crm : { items: mockFromClickUp(tasks), at: Date.now(), erro: estado.crm.erro };
  }
  const dados = await montar({ tasks, requests: cu.stats().requests - antes, clickupAt: inicio, modo, crmPronto });
  // há quanto tempo cada card está em "materiais prontos" (tooltip do "aguardando CX"); falha aqui não derruba a rodada
  const prontos = dados.rows.filter((r) => r.cu?.state === 'pronto').flatMap((r) => r.cu.cardIds || []);
  const faltam = prontos.filter((id) => !estado.desde.has(id));
  if (faltam.length) {
    try { for (const [id, ms] of await cu.desdeStatusAtual(faltam)) estado.desde.set(id, ms); } catch (e) { console.error('tempo no status falhou:', e.message); }
  }
  dados.prontosDesde = Object.fromEntries(prontos.filter((id) => estado.desde.has(id)).map((id) => [id, estado.desde.get(id)]));
  // base para o botão ↻ Sincronizar do painel refazer a conferência no navegador (dentro do pacote criptografado)
  dados.base = { tasks, crm: crmPronto?.items || null, defs: Object.fromEntries(estado.defs) };
  dados.hash = createHash('sha1').update(JSON.stringify([dados.rows, dados.internal, dados.scoreboard, dados.ignored, dados.unclassified])).digest('hex').slice(0, 12);
  publicar(JSON.stringify(await encryptJson(dados, process.env.DATA_KEY)));
  if (modo === 'completa' || mudaram) log(`${modo}: ${tasks.length} tasks, ${mudaram} mudaram, ${dados.totals.divergencias} divergências, ${Date.now() - inicio} ms`);
}

async function main() {
  if (!process.env.CLICKUP_TOKEN) throw new Error('Falta o segredo CLICKUP_TOKEN.');
  if (!process.env.DATA_KEY) throw new Error('Falta o segredo DATA_KEY.');
  const fim = Date.now() + DURACAO;
  let falhas = 0;
  while (Date.now() < fim) {
    if (hora() < 6) { log('Fora do horário (antes das 6h). Encerrando.'); return; }
    const t0 = Date.now();
    try { await rodada(); falhas = 0; } catch (e) {
      falhas++; console.error(`rodada falhou (${falhas}):`, e.message);
      if (falhas >= 12) throw e;
      if (falhas % 3 === 0) estado.ultimaCompleta = 0; // força leitura completa depois de falhas seguidas
    }
    await sleep(Math.max(CICLO - (Date.now() - t0), 1000));
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
