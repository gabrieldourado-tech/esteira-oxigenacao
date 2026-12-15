// Converte a tarefa crua da API v2 do ClickUp no formato que o motor usa.
// Dropdowns e labels são resolvidos pelas definições de campo vindas da própria API.

import { FIELDS } from './config.mjs';

/** fieldDefs: Map<fieldId, { type, options: [{id, name|label, orderindex}] }> */
export function normalizeTask(raw, fieldDefs = new Map()) {
  const cf = new Map((raw.custom_fields || []).map((f) => [f.id, f]));
  const val = (id) => readField(cf.get(id), fieldDefs.get(id));
  return {
    id: raw.id,
    name: raw.name,
    url: raw.url || `https://app.clickup.com/t/${raw.id}`,
    listId: String(raw.list?.id ?? ''),
    parentId: raw.parent || null,
    status: raw.status?.status ?? '',
    statusType: raw.status?.type ?? '',
    dateCreated: Number(raw.date_created || 0),
    assignees: (raw.assignees || []).map((a) => ({ id: a.id, name: a.username, email: a.email })),
    fields: {
      nomeMaterial: val(FIELDS.nomeMaterial),
      tracking: val(FIELDS.tracking),
      drive: val(FIELDS.drive),
      html: val(FIELDS.html),
      quantidade: numOrNull(val(FIELDS.quantidade)),
      afiliados: val(FIELDS.afiliados) || [],
      copywriter: val(FIELDS.copywriter) || [],
      produto: val(FIELDS.produto),
      nicho: val(FIELDS.nicho),
      segmentacao: val(FIELDS.segmentacao) || [],
      squad: (val(FIELDS.squad) || [])[0] || null,
    },
  };
}

function numOrNull(v) {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function readField(f, def) {
  if (!f || f.value === undefined || f.value === null || f.value === '') return null;
  const type = f.type || def?.type;
  const options = f.type_config?.options || def?.options || [];
  const v = f.value;
  switch (type) {
    case 'drop_down': {
      const o = options.find((x) => x.id === v || String(x.orderindex) === String(v));
      return o ? (o.name ?? o.label) : (typeof v === 'object' ? v.name : String(v));
    }
    case 'labels': {
      const ids = Array.isArray(v) ? v : [v];
      return ids.map((id) => {
        if (typeof id === 'object') return id.label ?? id.name;
        const o = options.find((x) => x.id === id);
        return o ? (o.label ?? o.name) : null;
      }).filter(Boolean);
    }
    case 'users':
      return (Array.isArray(v) ? v : [v]).map((u) => ({ id: u.id, name: u.username, email: u.email }));
    case 'tasks':
    case 'list_relationship':
      return (Array.isArray(v) ? v : [v]).map((t) => ({ id: t.id, name: t.name }));
    default:
      return typeof v === 'object' ? JSON.stringify(v) : String(v);
  }
}
