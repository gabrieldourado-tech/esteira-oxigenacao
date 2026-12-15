// Fonte do CRM (Affiliate Center). Duas implementações com a mesma interface:
//   mock -> cópia do ClickUp (sem divergências inventadas), até o CRM real ser liberado
//   http -> endpoint somente leitura liberado pelo dev (contrato no README)
// Troque com a variável CRM_MODE.

import { reconcile, fold } from './engine.mjs';

export async function loadCrm({ mode = 'mock', url, apiKey, tasks, fetchImpl = fetch }) {
  if (mode === 'http') return loadHttp({ url, apiKey, fetchImpl });
  return mockFromClickUp(tasks);
}

async function loadHttp({ url, apiKey, fetchImpl }) {
  if (!url) throw new Error('CRM_URL ausente');
  const items = [];
  let page = 0;
  for (; page < 500; page++) {
    const u = new URL('/api/readonly/materials', url);
    u.searchParams.set('page', String(page));
    u.searchParams.set('limit', '500');
    const res = await fetchImpl(u, { headers: { Authorization: `Bearer ${apiKey}`, Accept: 'application/json' } });
    if (!res.ok) throw new Error(`CRM GET ${u.pathname} -> ${res.status}`);
    const data = await res.json();
    items.push(...(data.items || []));
    if (data.next_page === null || data.next_page === undefined) break;
    page = Number(data.next_page) - 1;
  }
  return items;
}

const TYPE_LABEL = { ads: 'Ads/Pack', lead: 'Lead', microlead: 'Microlead', troca: 'Troca de Pote', close: 'Close', presell: 'Presell', backredirect: 'BackRedirect' };
const STATUS_FOR = { producao: 'Em produção', pronto: 'Disponível', enviado: 'Enviado' };

/** CRM de exemplo = cópia exata do ClickUp, sem divergências inventadas.
 *  Assim, enquanto o CRM real não chega, tudo o que o painel acusa é problema de verdade do ClickUp. */
export function mockFromClickUp(tasks) {
  const { rows } = reconcile({ tasks, crm: [] });
  const items = [];
  for (const r of rows) {
    if (!r.cu) continue;
    const status = STATUS_FOR[r.cu.state] || 'Disponível';
    const queueStatus = status === 'Disponível' ? 'A enviar' : 'Enviado';
    const base = {
      type: TYPE_LABEL[r.type],
      status,
      product: r.cu.produto,
      niche: r.cu.nicho,
      copywriter: r.cu.copy[0] || null,
      editors: r.cu.editores,
      drive_url: r.cu.drive,
      files_count: r.cu.qtd,
      affiliate_queue: (r.cu.afiliados || []).map((a) => ({ affiliate_name: String(a.name).replace(/\s*<>.*$/, ''), status: queueStatus })),
      clickup_task_id: r.cu.links[0]?.id,
      crm_url: null,
    };
    if (r.key.startsWith('TASK:')) {
      for (let i = 0; i < (r.cu.n || 1); i++) items.push({ ...base, id: `mock-${r.key}-${i}`, track_id: null, name: `${r.name} #${i + 1}` });
    } else {
      const pack = r.key.match(/^PACK(\d+)$/);
      items.push({ ...base, id: `mock-${r.key}`, track_id: r.key, pack_number: pack ? Number(pack[1]) : null, name: r.name });
    }
  }
  return items.filter((i) => fold(i.status));
}
