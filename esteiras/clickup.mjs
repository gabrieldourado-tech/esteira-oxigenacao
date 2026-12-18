// Cliente do ClickUp SOMENTE LEITURA. Este módulo só expõe GET.
// Limite do ClickUp: ~100 req/min POR TOKEN, e o mesmo token é usado pelos robôs da Torre,
// Central AOV e Funnel Ops. Por isso aqui vai devagar: 1 req a cada 2 s (30/min),
// e em 429 espera até o horário de X-RateLimit-Reset.

const BASE = 'https://api.clickup.com/api/v2';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function createClickUp({ token, minIntervalMs = 2000, fetchImpl = fetch, log = () => {} }) {
  if (!token) throw new Error('CLICKUP_TOKEN ausente');
  let last = 0;
  let requests = 0;

  async function get(path, params = {}) {
    const url = new URL(BASE + path);
    for (const [k, v] of Object.entries(params)) {
      if (v === undefined) continue;
      if (Array.isArray(v)) v.forEach((x) => url.searchParams.append(k, String(x)));
      else url.searchParams.set(k, String(v));
    }
    for (let attempt = 0; attempt < 6; attempt++) {
      const wait = last + minIntervalMs - Date.now();
      if (wait > 0) await sleep(wait);
      last = Date.now();
      requests++;
      const res = await fetchImpl(url, { headers: { Authorization: token, Accept: 'application/json' } });
      if (res.status === 429) {
        const reset = Number(res.headers.get('x-ratelimit-reset')) * 1000;
        const ms = Math.min(Math.max((reset || Date.now() + 15000) - Date.now(), 1000), 65000);
        log(`429 do ClickUp, aguardando ${Math.round(ms / 1000)}s`);
        await sleep(ms);
        continue;
      }
      if (res.status >= 500) { await sleep(1000 * 2 ** attempt); continue; }
      if (!res.ok) throw new Error(`ClickUp GET ${url.pathname} -> ${res.status} ${await res.text()}`);
      return res.json();
    }
    throw new Error(`ClickUp GET ${url.pathname}: tentativas esgotadas`);
  }

  /** Todas as tasks (e subtasks) de uma lista, paginando. */
  async function listTasks(listId, { includeClosed, subtasks = true }) {
    const all = [];
    for (let page = 0; page < 200; page++) {
      const data = await get(`/list/${listId}/task`, {
        page, subtasks, include_closed: includeClosed, archived: false,
      });
      all.push(...(data.tasks || []));
      if (data.last_page || !(data.tasks || []).length) break;
    }
    return all;
  }

  async function listFields(listId) {
    const data = await get(`/list/${listId}/field`);
    return data.fields || [];
  }

  /** Só o que mudou desde `sinceMs` nas listas dadas (inclui fechadas e subtasks). 1 pedido por 100 tasks. */
  async function updatedSince(workspaceId, listIds, sinceMs) {
    const all = [];
    for (let page = 0; page < 50; page++) {
      const data = await get(`/team/${workspaceId}/task`, {
        page, subtasks: true, include_closed: true, date_updated_gt: Math.floor(sinceMs), 'list_ids[]': listIds,
      });
      all.push(...(data.tasks || []));
      if (data.last_page || (data.tasks || []).length < 100) break;
    }
    return all;
  }

  /** Desde quando cada task está no status atual (ClickApp "Total time in Status"). Map id → ms. */
  async function desdeStatusAtual(ids) {
    const out = new Map();
    for (let i = 0; i < ids.length; i += 100) {
      const lote = ids.slice(i, i + 100);
      if (!lote.length) break;
      const data = lote.length === 1
        ? { [lote[0]]: await get(`/task/${lote[0]}/time_in_status`) }
        : await get('/task/bulk_time_in_status/task_ids', { task_ids: lote });
      for (const [id, v] of Object.entries(data || {})) {
        const cur = v?.current_status;
        const since = Number(cur?.total_time?.since ?? cur?.since);
        if (since) out.set(id, since);
      }
    }
    return out;
  }

  return { get, listTasks, listFields, updatedSince, desdeStatusAtual, stats: () => ({ requests }) };
}
