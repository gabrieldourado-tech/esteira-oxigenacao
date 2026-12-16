// Fonte do CRM (Affiliate Center). Duas implementações com a mesma interface:
//   mock -> cópia do ClickUp (sem divergências inventadas), até o CRM real ser liberado
//   http -> endpoint somente leitura liberado pelo dev (contrato no README)
// Troque com a variável CRM_MODE.

import { reconcile, fold } from './engine.mjs';

export async function loadCrm({ mode = 'mock', url, apiKey, tasks, fetchImpl = fetch }) {
  if (mode === 'http') return loadHttp({ url, apiKey, fetchImpl });
  return mockFromClickUp(tasks);
}

/** Aceita a chave colada de vários jeitos: "abc", "ESPELHO_READ_KEY=abc", "Bearer abc", com espaços ou aspas. */
export function limparChave(k) {
  return String(k || '').trim().replace(/^[A-Z_]+\s*=\s*/, '').replace(/^Bearer\s+/i, '').replace(/^["']|["']$/g, '').trim();
}

async function loadHttp({ url, apiKey, fetchImpl }) {
  if (!url) throw new Error('CRM_URL ausente');
  apiKey = limparChave(apiKey);
  if (!apiKey) throw new Error('Falta o segredo ESTEIRAS_CRM_API_KEY');
  const itens = [];
  for (let pagina = 0; pagina < 200; pagina++) {
    const u = new URL('/api/espelho/materiais', url);
    u.searchParams.set('pagina', String(pagina));
    const res = await fetchImpl(u, { headers: { Authorization: `Bearer ${apiKey}`, Accept: 'application/json' } });
    if (!res.ok) throw new Error(`CRM GET ${u.pathname} -> ${res.status}`);
    const data = await res.json();
    itens.push(...(data.itens || []));
    if (data.proxima_pagina === null || data.proxima_pagina === undefined) break;
    pagina = Number(data.proxima_pagina) - 1;
  }
  return itens.map(fromApi);
}

/** Converte um item do endpoint /api/espelho/materiais (contrato combinado com o dev) para o formato do motor. */
export function fromApi(x) {
  const tipo = fold(x.tipo);
  const categoria = fold(x.categoria);
  let esteira = null;
  if (tipo === 'pack') esteira = 'ads';
  else if (tipo === 'presell') esteira = 'presell';
  else if (tipo === 'backredirect') esteira = 'backredirect';
  else if (categoria === 'troca_de_pote') esteira = 'troca';
  else if (Number(x.close) >= 2) esteira = 'close';
  else if (tipo === 'microlead') esteira = 'microlead';
  else if (tipo === 'lead') esteira = 'lead';
  const pessoa = (p) => (p ? { name: p.nome, email: p.email || null } : null);
  return {
    id: x.id,
    type: tipo === 'pack' ? 'Ads/Pack' : x.tipo,
    esteira,
    // fora: o que não é Nutrição, Ofertas de Produção e as VSLs comuns (tipo "oferta", sem categoria)
    // e o que for Material GEX = Externo
    fora_do_escopo: x.nutricao === false || ['oferta', 'oferta_producao'].includes(tipo) || categoria === 'ofertas_producao'
      || x.material_gex === false || /extern/i.test(String(x.material_gex ?? '')),
    track_id: x.track_id || null,
    pack_number: x.pack_numero ?? null,
    name: x.nome,
    status: x.status,
    product: x.produto || null,
    niche: x.nicho || null,
    copywriter: pessoa((x.copy || [])[0]),
    editors: (x.editores || []).map(pessoa),
    drive_url: x.drive_url || x.pasta_drive_url || null,
    files_count: x.qtd_arquivos ?? null,
    arquivos: Array.isArray(x.arquivos) ? x.arquivos : null,
    affiliate_queue: (x.afiliados || []).map((a) => ({ affiliate_id: a.id, affiliate_name: a.nome, status: a.status })),
    clickup_task_id: x.clickup_task_id || null,
    created_at: x.criado_em || null,
    crm_url: x.url || (x.id ? `https://affiliatecenter.replit.app/materials?material=${x.id}` : null),
    archived: fold(x.status) === 'arquivado',
  };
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
