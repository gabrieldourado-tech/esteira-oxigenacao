// Espelho das Esteiras: lê ClickUp (só GET) + CRM, confere e devolve o pacote de dados.
// Uso local:
//   node esteiras/sync.mjs --demo --plain    -> dados sintéticos em esteiras/data.json (abrir app.html?plain=1)
//   CLICKUP_TOKEN=... node esteiras/sync.mjs --plain   -> dados reais SEM criptografia (só local!)
// No GitHub quem chama é o robô ao vivo (live.mjs).

import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { ESTEIRAS, DEMANDAS, TIPOS, WORKSPACE_ID } from './config.mjs';
import { createClickUp } from './clickup.mjs';
import { normalizeTask } from './normalize.mjs';
import { reconcile } from './engine.mjs';
import { loadCrm } from './crm.mjs';

const log = (...a) => console.log(new Date().toISOString(), ...a);

async function loadClickUp(env) {
  const cu = createClickUp({ token: env.CLICKUP_TOKEN, log });
  const fieldDefs = new Map();
  const lists = [
    // esteiras: cards de topo (as subtasks copiadas pelo ClickBot são ignoradas)
    ...Object.keys(ESTEIRAS).map((id) => ({ id, includeClosed: true, subtasks: false })),
    // demandas: só abertas, com subtasks (checagem de responsável)
    ...Object.keys(DEMANDAS).map((id) => ({ id, includeClosed: false, subtasks: true })),
  ];
  const raw = [];
  for (const l of lists) {
    for (const f of await cu.listFields(l.id)) fieldDefs.set(f.id, { type: f.type, options: f.type_config?.options || [] });
    const tasks = await cu.listTasks(l.id, l);
    log(`lista ${l.id}: ${tasks.length} tasks`);
    raw.push(...tasks);
  }
  const seen = new Set();
  const tasks = raw.filter((t) => !seen.has(t.id) && seen.add(t.id)).map((t) => normalizeTask(t, fieldDefs));
  return { tasks, requests: cu.stats().requests };
}

export async function gerar({ env = process.env, fonte = 'clickup' } = {}) {
  let tasks; let requests = 0;
  if (fonte === 'demo') ({ tasks } = await import('./fixtures-demo.mjs'));
  else if (fonte === 'fixtures') ({ tasks } = await import('./fixtures-tasks.mjs'));
  else ({ tasks, requests } = await loadClickUp(env));
  return montar({ tasks, requests, clickupAt: Date.now(), env });
}

/** CRM + conferência + pacote final, a partir das tasks já normalizadas. */
export async function montar({ tasks, requests = 0, clickupAt = Date.now(), env = process.env, modo = 'completa', crmPronto = null }) {

  const crmMode = env.CRM_MODE || 'mock';
  const crm = crmPronto ? crmPronto.items : await loadCrm({ mode: crmMode, url: env.CRM_URL, apiKey: env.CRM_API_KEY, tasks });
  const crmAt = crmPronto ? crmPronto.at : Date.now();

  const result = reconcile({ tasks, crm, now: Date.now() });
  const repo = env.GITHUB_REPOSITORY;
  if (modo === 'completa') log(`ok: ${tasks.length} tasks, ${crm.length} itens CRM (${crmMode}), ${result.totals.divergencias} divergências, ${requests} requisições`);
  return {
    ...result,
    tipos: TIPOS,
    sources: { clickup: { at: clickupAt, tasks: tasks.length, requests, modo }, crm: { at: crmAt, mode: crmMode, items: crm.length, erro: crmPronto?.erro || null } },
    meta: { workspace: WORKSPACE_ID, runUrl: repo ? `${env.GITHUB_SERVER_URL || 'https://github.com'}/${repo}/actions/workflows/esteiras-ao-vivo.yml` : null },
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = new Set(process.argv.slice(2));
  const fonte = args.has('--demo') ? 'demo' : args.has('--fixtures') ? 'fixtures' : 'clickup';
  gerar({ fonte })
    .then((d) => { if (args.has('--plain')) writeFileSync(new URL('./data.json', import.meta.url), JSON.stringify(d)); })
    .catch((e) => { console.error(e); process.exit(1); });
}
