// Motor de conferência ClickUp × CRM. Puro: sem rede, sem disco, sem relógio (recebe `now`).
//
// Entrada:
//   tasks: tarefas normalizadas do ClickUp (ver normalize.mjs)
//   crm:   itens do CRM no formato do contrato de leitura
// Saída: placar, linhas da tabela com divergências, checagens internas, ignorados.

import {
  ESTEIRAS, DEMANDAS, DEMANDA_EM_PRODUCAO, ESTEIRA_PRONTO, ESTEIRA_ENVIADO,
  INSTITUTO_EXPERIENCE_ID, CLOSE_CUTOFF_MS, CRM_STATE, TIPOS, SEV, NICHO_EQUIV, AFILIADO_EQUIV, LEGADO_MANUAL,
} from './config.mjs';

// ---------- utilidades ----------
export const fold = (s) => String(s ?? '')
  .normalize('NFD').replace(/[̀-ͯ]/g, '')
  .toLowerCase().trim();

const alnum = (s) => fold(s).replace(/[^a-z0-9]/g, '');
const singular = (s) => alnum(s).replace(/s$/, '');
const uniq = (a) => [...new Set(a.filter(Boolean))];

const TRACK_RE = /\b(MT\d+(?:-[A-Z0-9]+)*|PACK\d+|PS\d+(?:-[A-Z0-9]+)*|BR\d+(?:-[A-Z0-9]+)*)\b/gi;

/** Normaliza um Track ID para a chave de casamento. PACK007/P7 -> PACK7. */
export function trackKey(raw) {
  const t = String(raw ?? '').trim().toUpperCase();
  if (!t) return null;
  const p = t.match(/^(?:PACK|P)\s*0*(\d+)$/);
  if (p) return `PACK${Number(p[1])}`;
  return t;
}

/** Quebra o campo Tracking (pode ter vários IDs separados por vírgula). */
export function splitTracking(value) {
  if (!value) return [];
  return uniq(String(value).split(/[,;|\n]+/).map((s) => s.trim()).filter(Boolean).map(trackKey));
}

export function trackFromTitle(title) {
  const m = String(title ?? '').match(/\bMT\d+(?:-[A-Z0-9]+)+/i);
  return m ? trackKey(m[0]) : null;
}

export function packFromTitle(title) {
  const m = String(title ?? '').match(/\[\s*PACK\s*0*(\d+)\s*\]/i);
  return m ? `PACK${Number(m[1])}` : null;
}

export function driveId(url) {
  if (!url) return null;
  const m = String(url).match(/\/d\/([\w-]{10,})|folders\/([\w-]{10,})|[?&]id=([\w-]{10,})/);
  return m ? (m[1] || m[2] || m[3]) : String(url).trim();
}

const stripAff = (name) => { const n = fold(String(name ?? '').replace(/\s*<>.*$/, '')); return AFILIADO_EQUIV[n] || n; };
const legadoManual = (key) => LEGADO_MANUAL.some((x) => key === x || key.startsWith(x + '-'));

/** Criativos únicos de um pack: sem 16x9 e sem arquivo repetido (mesmo AD ou mesmo nome). */
export function criativosUnicos(arquivos) {
  const vistos = new Set();
  for (const a of arquivos || []) {
    const nome = String(a?.nome ?? a ?? '');
    if (!nome || /16\s*[x:×]\s*9/i.test(nome)) continue;
    const ad = nome.match(/\bAD\s*0*(\d+)\b/i);
    const chave = ad ? `AD${Number(ad[1])}` : fold(nome).replace(/\.[a-z0-9]{2,4}$/, '').replace(/\s*(\(\d+\)|- ?c[oó]pia|copy)\s*$/i, '').replace(/[^a-z0-9]/g, '');
    vistos.add(chave);
  }
  return vistos.size;
}

/** Classifica uma demanda (task mãe) pelo título; fallback pela Segmentação. */
export function classifyDemand(title, segmentacao = []) {
  const t = fold(title);
  let m;
  // "Leva de N Novos Ads" vem antes: o título pode citar variações no meio ("[2 Bodys Novos + Variações]") e continua sendo leva de Ads
  if ((m = t.match(/leva de 0*(\d+) nov[oa]s? ads?\b/))) return { type: 'ads', n: Number(m[1]) };
  // só é Variações quando a própria leva é de variações: "Leva de N Variações"
  if (/leva de 0*\d+ varia[cç]/.test(t)) return { type: 'ads', n: 0, variacoes: true };
  if ((m = t.match(/cria(?:c|ç)ao de 0*(\d+) novas? microleads?/))) return { type: 'microlead', n: Number(m[1]) };
  if ((m = t.match(/cria(?:c|ç)ao de 0*(\d+) novas? leads?/))) return { type: 'lead', n: Number(m[1]) };
  if (/troca de pote/.test(t)) return { type: 'troca', n: 1 };
  if (/novo close|adapta(?:c|ç)ao de pre(?:c|ç)o/.test(t)) return { type: 'close', n: 1 };
  if ((m = t.match(/leva de 0*(\d+) novas? presells?/))) return { type: 'presell', n: Number(m[1]) };
  if (/backredirect|back redirect/.test(t)) return { type: 'backredirect', n: 1 };
  const seg = segmentacao.map(fold);
  if (seg.includes('microlead')) return { type: 'microlead', n: 1, bySeg: true };
  if (seg.includes('lead')) return { type: 'lead', n: 1, bySeg: true };
  if (seg.includes('troca de pote')) return { type: 'troca', n: 1, bySeg: true };
  if (seg.includes('close')) return { type: 'close', n: 1, bySeg: true };
  if (seg.includes('presell') || seg.includes('presell btv')) return { type: 'presell', n: 1, bySeg: true };
  if (seg.includes('backredirect')) return { type: 'backredirect', n: 1, bySeg: true };
  return null;
}

/** Tipo de um card de esteira. */
export function cardType(task, keyHint) {
  const base = ESTEIRAS[task.listId];
  const seg = (task.fields?.segmentacao || []).map(fold);
  if (base === 'leadmicro') {
    if (seg.includes('microlead')) return 'microlead';
    if (seg.includes('lead')) return 'lead';
    return /-ML\d+/i.test(keyHint || '') ? 'microlead' : 'lead';
  }
  if (base === 'troca' && seg.includes('close')) return 'close';
  return base;
}

const cardState = (status) => {
  const s = fold(status);
  if (s === fold(ESTEIRA_PRONTO)) return 'pronto';
  if (s === fold(ESTEIRA_ENVIADO)) return 'enviado';
  return 'outro';
};

export const crmState = (status) => CRM_STATE[fold(status)] || CRM_STATE[fold(status).normalize('NFD').replace(/[\u0300-\u036f]/g, '')] || 'outro';

const STATE_LABEL = { producao: 'Em produção', pronto: 'Pronto', enviado: 'Enviado', outro: 'Outro', parado: 'Parado' };

const noAssignee = (t) => !(t.assignees || []).some((a) => Number(a.id) !== INSTITUTO_EXPERIENCE_ID);

function samePerson(a, b) {
  if (!a || !b) return false;
  if (a.email && b.email && fold(a.email) === fold(b.email)) return true; // e-mails diferentes não bastam: o CRM usa o e-mail da empresa
  const ta = fold(a.name).split(/[^a-z0-9]+/).filter((x) => x.length >= 3);
  const tb = fold(b.name).split(/[^a-z0-9]+/).filter((x) => x.length >= 3);
  return ta.some((x) => tb.includes(x));
}
const personList = (arr) => (arr || []).map((p) => p.name).filter(Boolean).join(', ');

// ---------- motor ----------
export function reconcile({ tasks = [], crm = [], now = Date.now() } = {}) {
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const children = new Map();
  for (const t of tasks) {
    if (t.parentId) {
      if (!children.has(t.parentId)) children.set(t.parentId, []);
      children.get(t.parentId).push(t);
    }
  }
  const topOf = (t) => { let c = t; while (c.parentId && byId.has(c.parentId)) c = byId.get(c.parentId); return c; };

  const materials = new Map(); // key -> material
  const ignored = [];
  const unclassified = [];
  const internal = [];
  const producaoCU = Object.fromEntries(TIPOS.map((x) => [x.id, 0]));

  const getMat = (key, type) => {
    if (!materials.has(key)) materials.set(key, { key, type, cards: [], demands: [], crm: [], chips: [] });
    const m = materials.get(key);
    if (!m.type && type) m.type = type;
    return m;
  };

  // 1) Cards das esteiras (só tasks de topo)
  for (const t of tasks) {
    if (t.parentId || !ESTEIRAS[t.listId]) continue;
    const base = ESTEIRAS[t.listId];
    let keys = []; let viaTitulo = false;
    if (base === 'ads') {
      const pk = packFromTitle(t.name);
      if (pk) keys = [pk];
    } else {
      keys = splitTracking(t.fields?.tracking);
      if (!keys.length) { const k = trackFromTitle(t.name); if (k) { keys = [k]; viaTitulo = true; } }
    }
    const type = cardType(t, keys[0]);

    if (base === 'troca' && type === 'close' && t.dateCreated < CLOSE_CUTOFF_MS) {
      ignored.push({ reason: 'Close antigo na esteira de Troca de Pote', task: brief(t), type });
      continue;
    }
    if (!keys.length) {
      if (['ads', 'leadmicro', 'troca'].includes(base)) {
        ignored.push({ reason: base === 'ads' ? 'Card sem número de PACK (legado)' : 'Sem Tracking ID (legado)', task: brief(t), type });
        continue;
      }
      // Close/Presell/BackRedirect sem Tracking = erro
      const m = getMat(`TASK:${t.id}`, type);
      m.cards.push(t);
      m.chips.push({ text: 'Sem Tracking', sev: SEV.SEM_PAR });
      continue;
    }
    for (const k of keys) {
      const m = getMat(k, type);
      m.cards.push(t);
      if (viaTitulo) m.chips.push({ text: 'Tracking só no título (campo vazio)', sev: SEV.CAMPO });
      if (base === 'troca' && type === 'close') m.chips.push({ text: 'Close na esteira de Troca de Pote', sev: SEV.CAMPO });
    }
  }

  // 2) Demandas abertas (task mãe nas listas de Demandas)
  for (const t of tasks) {
    if (t.parentId || !DEMANDAS[t.listId]) continue;
    const st = fold(t.status);
    const emProducao = DEMANDA_EM_PRODUCAO.map(fold).includes(st);
    const cls = classifyDemand(t.name, t.fields?.segmentacao);

    // checagem interna: subtask (folha) aberta sem responsável
    if (t.statusType !== 'closed' && t.statusType !== 'done') {
      const stack = [...(children.get(t.id) || [])];
      while (stack.length) {
        const s = stack.pop();
        const kids = children.get(s.id) || [];
        stack.push(...kids);
        const closed = s.statusType === 'closed' || s.statusType === 'done';
        if (!kids.length && !closed && noAssignee(s)) {
          internal.push({
            sev: SEV.STATUS, text: 'Subtask sem responsável', squad: DEMANDAS[t.listId],
            task: brief(s), demand: brief(t), type: cls?.type || null,
          });
        }
      }
    }

    if (!cls) { if (emProducao) unclassified.push(brief(t)); continue; }
    if (cls.variacoes) { ignored.push({ reason: 'Ads tipo Variações (sem item Em produção no CRM)', task: brief(t), type: 'ads' }); continue; }
    if (!emProducao) continue;
    // Unidade igual à do CRM: leva de Ads e leva de Presell = 1 item "Em produção"; Lead/Microlead = N
    const unidades = ['ads', 'presell'].includes(cls.type) ? 1 : cls.n;
    producaoCU[cls.type] += unidades;

    const keys = splitTracking(t.fields?.tracking);
    const targets = keys.length ? keys : [`TASK:${t.id}`];
    for (const k of targets) {
      const m = getMat(k, cls.type);
      m.demands.push({ ...t, squad: DEMANDAS[t.listId], n: unidades });
    }
  }

  // 3) CRM: casa por Track ID; senão pela task de origem; senão "só no CRM"
  // tipo de cada demanda e "subtask -> demanda mãe" (o CRM às vezes aponta a subtask de produção)
  const demandType = new Map();
  for (const t of tasks) {
    if (t.parentId || !DEMANDAS[t.listId]) continue;
    const c = classifyDemand(t.name, t.fields?.segmentacao);
    if (c && !c.variacoes) demandType.set(t.id, c.type);
  }
  const topDemand = (id) => { const t = byId.get(String(id)); return t && DEMANDAS[t.listId] ? topOf(t).id : null; };
  const taskKeyIndex = new Map(); // task id -> material key
  for (const m of materials.values()) {
    for (const c of m.cards) taskKeyIndex.set(c.id, m.key);
    for (const d of m.demands) taskKeyIndex.set(d.id, m.key);
  }
  const producaoCRM = Object.fromEntries(TIPOS.map((x) => [x.id, 0]));
  const producaoCRMIds = []; // para tirar do placar o que depois cair no legado
  const linkErrado = new Set();
  // início de cada esteira no ClickUp: material do CRM mais antigo que isso e sem par é legado
  const inicioEsteira = {};
  for (const t of tasks) {
    if (t.parentId || !ESTEIRAS[t.listId] || !t.dateCreated) continue;
    const ty = cardType(t, splitTracking(t.fields?.tracking)[0]);
    inicioEsteira[ty] = Math.min(inicioEsteira[ty] ?? Infinity, t.dateCreated);
  }
  for (const it of crm) {
    if (it.archived || it.fora_do_escopo || crmState(it.status) === 'arquivado') continue;
    const top = it.clickup_task_id ? topDemand(it.clickup_task_id) : null;
    // a esteira dita pelo próprio CRM vale primeiro; a da demanda do ClickUp só completa quando o CRM não diz
    const type = it.esteira || (top && demandType.get(top)) || normCrmType(it.type);
    if (crmState(it.status) === 'producao' && type) { producaoCRM[type] += 1; producaoCRMIds.push([type, it.id]); }
    let key = normCrmType(it.type) === 'ads' && it.pack_number != null
      ? `PACK${Number(it.pack_number)}` : trackKey(it.track_id);
    if (!key || !materials.has(key)) {
      const id = it.clickup_task_id && String(it.clickup_task_id);
      const viaTask = id && (taskKeyIndex.get(id) || (top && taskKeyIndex.get(top)));
      const tipoAlvo = viaTask && materials.get(viaTask)?.type;
      if (viaTask && (!type || !tipoAlvo || tipoAlvo === type)) key = viaTask;
      else if (viaTask) { linkErrado.add(`CRM:${it.id}`); key = null; }
    }
    if (!key) key = `CRM:${it.id}`;
    getMat(key, type).crm.push(it);
    if (linkErrado.has(key)) materials.get(key).chips.push({ text: 'No CRM, o link "Task no ClickUp" aponta para uma demanda de outro tipo', sev: SEV.SEM_PAR });
  }

  // 4) Avalia cada material
  const rows = [];
  const crmBrief = (x) => ({ id: x.id, name: x.name, url: x.crm_url, status: x.status });
  for (const m of materials.values()) {
    if (legadoManual(m.key)) {
      const t = m.cards[0] || m.demands[0];
      ignored.push({ reason: 'Legado definido na conferência', type: m.type, task: t ? brief(t) : crmBrief(m.crm[0]) });
      continue;
    }
    if (!m.cards.length && !m.demands.length && m.crm.length && !linkErrado.has(m.key)) {
      const x = m.crm[0];
      const semCopy = !(x.copywriter && x.copywriter.name);
      const semEditor = !(x.editors || []).some((e) => e && e.name);
      if (semCopy || semEditor) {
        ignored.push({ reason: 'Legado do CRM: sem card no ClickUp e sem copy/editor', type: m.type, task: crmBrief(x) });
        continue;
      }
      const criado = Date.parse(x.created_at || '');
      const ini = inicioEsteira[m.type];
      if (ini && criado && criado < ini) {
        ignored.push({ reason: 'Material do CRM anterior à esteira do ClickUp (legado)', type: m.type, task: crmBrief(x) });
        continue;
      }
    }
    rows.push(evaluate(m, children));
  }
  rows.sort((a, b) => b.severity - a.severity || a.type.localeCompare(b.type) || a.key.localeCompare(b.key));

  // material do CRM que foi para o legado não entra no placar (senão sobra -1 em "Em produção" sem item na lista)
  const legadoIds = new Set(ignored.map((i) => i.task?.id));
  for (const [ty, id] of producaoCRMIds) if (legadoIds.has(id)) producaoCRM[ty] -= 1;

  // 5) Placar
  const scoreboard = {};
  for (const { id } of TIPOS) {
    const of = rows.filter((r) => r.type === id);
    const count = (side, state) => of.filter((r) => r[side] && r[side].state === state).length;
    scoreboard[id] = {
      producao: { cu: producaoCU[id], crm: producaoCRM[id] },
      pronto: { cu: count('cu', 'pronto'), crm: count('crm', 'pronto') },
      enviado: { cu: count('cu', 'enviado'), crm: count('crm', 'enviado') },
    };
  }

  const divergentes = rows.filter((r) => r.chips.length).length + internal.length;
  return {
    generatedAt: now,
    scoreboard,
    rows,
    internal,
    ignored,
    unclassified,
    totals: { materiais: rows.length, divergencias: divergentes, ignorados: ignored.length },
  };
}

function normCrmType(t) {
  const s = fold(t).replace(/[^a-z]/g, '');
  if (!s) return null;
  if (s.startsWith('ads') || s.startsWith('pack')) return 'ads';
  if (s.startsWith('microlead')) return 'microlead';
  if (s.startsWith('lead')) return 'lead';
  if (s.startsWith('troca')) return 'troca';
  if (s.startsWith('close')) return 'close';
  if (s.startsWith('presell')) return 'presell';
  if (s.startsWith('backredirect') || s.startsWith('br')) return 'backredirect';
  return null;
}

function brief(t) {
  return { id: t.id, name: t.name, url: t.url, status: t.status };
}

function evaluate(m, children) {
  const chips = [...m.chips];
  const type = m.type || 'ads';
  const first = m.cards[0] || m.demands[0] || null;
  const f = first?.fields || {};

  // --- lado ClickUp ---
  let cu = null;
  if (m.cards.length) {
    const states = uniq(m.cards.map((c) => cardState(c.status)));
    if (states.length > 1) chips.push({ text: 'Cards do mesmo material em status diferentes', sev: SEV.STATUS });
    const state = states.includes('pronto') ? 'pronto' : states[0];
    cu = { state, statusText: uniq(m.cards.map((c) => c.status)).join(' / '), cardIds: m.cards.map((c) => c.id) };
  } else if (m.demands.length) {
    cu = { state: 'producao', statusText: `demanda: ${uniq(m.demands.map((d) => d.status)).join(' / ')}` };
  }
  const editores = uniq(m.cards.flatMap((c) => (c.assignees || []).filter((a) => Number(a.id) !== INSTITUTO_EXPERIENCE_ID).map((a) => JSON.stringify({ id: a.id, name: a.name, email: a.email }))))
    .map((s) => JSON.parse(s));
  const squad = m.demands[0]?.squad || (f.squad ? (String(f.squad).match(/squad\s*(\d)/i)?.[1] ? `S${String(f.squad).match(/squad\s*(\d)/i)[1]}` : null) : null);
  if (cu) {
    Object.assign(cu, {
      links: [...m.cards, ...m.demands].map((t) => ({ id: t.id, name: t.name, url: t.url, kind: m.cards.includes(t) ? 'card' : 'demanda' })),
      n: m.key.startsWith('TASK:') ? m.demands.reduce((s, d) => s + (d.n || 0), 0) || 1 : 1,
      produto: f.produto || null,
      nicho: f.nicho || null,
      copy: f.copywriter || [],
      editores,
      afiliados: f.afiliados || [],
      drive: f.drive || null,
      // Ads: soma a quantidade de todos os cards do mesmo PACK
      qtd: type === 'ads' && m.cards.length
        ? (m.cards.some((c) => c.fields?.quantidade != null) ? m.cards.reduce((s, c) => s + (Number(c.fields?.quantidade) || 0), 0) : null)
        : (f.quantidade ?? null),
    });
  }

  // --- lado CRM ---
  let crm = null;
  if (m.crm.length) {
    const it = m.crm[0];
    const states = uniq(m.crm.map((x) => crmState(x.status)));
    const fila = m.crm.flatMap((x) => x.affiliate_queue || []);
    crm = {
      state: states.length === 1 ? states[0] : (states.includes('pronto') ? 'pronto' : states[0]),
      statusText: uniq(m.crm.map((x) => x.status)).join(' / '),
      url: it.crm_url || null,
      produto: it.product || null,
      nicho: it.niche || null,
      copy: it.copywriter ? [it.copywriter] : [],
      editores: it.editors || [],
      fila,
      drive: it.drive_url || null,
      // Ads: criativos únicos (sem 16x9 e sem repetidos); só compara quando o CRM manda a lista de arquivos
      qtd: type === 'ads' ? (Array.isArray(it.arquivos) ? criativosUnicos(it.arquivos) : null) : (it.files_count ?? null),
    };
  }

  // --- sem par ---
  if (cu && !crm) chips.push({ text: 'Só no ClickUp', sev: SEV.SEM_PAR });
  if (crm && !cu) chips.push({ text: 'Só no CRM', sev: SEV.SEM_PAR });

  // --- status ---
  if (cu && crm) {
    const filaStates = crm.fila.map((q) => fold(q.status));
    const aEnviar = filaStates.includes('a enviar');
    const lbl = (s) => STATE_LABEL[s] || s;
    if (cu.state === 'producao' && crm.state !== 'producao') {
      chips.push({ text: `Status: ClickUp em produção × CRM ${crm.statusText}`, sev: SEV.STATUS });
    } else if (cu.state === 'pronto') {
      // Regra da esteira (dev, 17/12/2026): o card fica em "materiais prontos" enquanto houver afiliado "A enviar",
      // mesmo com o material já Enviado/Em teste/Validado (a catraca do CRM só anda pra frente). Isso é envio
      // pendente da CX, não divergência: não conta como erro (aparece em "aguardandoCX").
      if (crm.state !== 'pronto' && !aEnviar) chips.push({ text: `Status: ClickUp prontos × CRM ${crm.statusText}`, sev: SEV.STATUS });
      else if ((cu.afiliados || []).length && !aEnviar) chips.push({ text: "CRM Disponível sem afiliado em 'A enviar'", sev: SEV.STATUS });
    } else if (cu.state === 'enviado') {
      if (crm.state !== 'enviado') chips.push({ text: `Status: ClickUp enviado × CRM ${crm.statusText}`, sev: SEV.STATUS });
      else if (aEnviar) chips.push({ text: "Enviado no ClickUp, mas ainda há afiliado em 'A enviar' no CRM", sev: SEV.STATUS });
    } else if (cu.state !== crm.state) {
      chips.push({ text: `Status: ClickUp ${lbl(cu.state)} × CRM ${crm.statusText}`, sev: SEV.STATUS });
    }
  }
  if (cu && ['presell', 'backredirect'].includes(type) && cu.state === 'pronto') {
    chips.push({ text: `${type === 'presell' ? 'Presell' : 'BackRedirect'} deveria estar em "enviado pros afiliados"`, sev: SEV.STATUS });
  }

  // --- campos ---
  if (cu && crm) {
    if (cu.produto && crm.produto) {
      const code = (m.key.split('-')[1] || '').toUpperCase();
      const semParenteses = (x) => singular(String(x).replace(/\(.*?\)/g, ''));
      if (semParenteses(cu.produto) !== semParenteses(crm.produto) && String(crm.produto).toUpperCase() !== code) {
        chips.push({ text: `Produto: ${cu.produto} × ${crm.produto}`, sev: SEV.CAMPO });
      }
    }
    const a = singular(NICHO_EQUIV[fold(cu.nicho)] || cu.nicho); const b = singular(crm.nicho);
    if (cu.nicho && crm.nicho && a !== b && !a.includes(b) && !b.includes(a)) { // "Memory" = "Memory Loss", "Lung" = "Lungs"
      chips.push({ text: `Nicho: ${cu.nicho} × ${crm.nicho}`, sev: SEV.CAMPO });
    }
    if (cu.copy.length && crm.copy.length && !crm.copy.some((c) => cu.copy.some((x) => samePerson(c, x)))) {
      chips.push({ text: `Copywriter: ${personList(cu.copy)} × ${personList(crm.copy)}`, sev: SEV.CAMPO });
    }
    if (cu.editores.length && crm.editores.length) {
      // só acusa quando não há NENHUM editor em comum (o CRM às vezes lista o copy junto como editor)
      const comum = crm.editores.some((e) => cu.editores.some((x) => samePerson(e, x)));
      if (!comum) chips.push({ text: `Editor: ${personList(cu.editores)} × ${personList(crm.editores)}`, sev: SEV.CAMPO });
    }
    if (cu.drive && crm.drive && driveId(cu.drive) !== driveId(crm.drive)) {
      chips.push({ text: 'Drive diferente', sev: SEV.CAMPO });
    }
    if (cu.qtd != null && crm.qtd != null && Number(cu.qtd) !== Number(crm.qtd)) {
      chips.push({ text: `Quantidade: ${cu.qtd} × ${crm.qtd}`, sev: SEV.CAMPO });
    }
    const filaNomes = crm.fila.map((q) => stripAff(q.affiliate_name));
    for (const a of cu.afiliados || []) {
      if (!filaNomes.includes(stripAff(a.name))) {
        chips.push({ text: `Afiliado do ClickUp ausente na fila: ${String(a.name).replace(/\s*<>.*$/, '')}`, sev: SEV.CAMPO });
      }
    }
  }

  const severity = chips.reduce((s, c) => Math.max(s, c.sev), 0);
  const trackLabel = m.key.startsWith('TASK:') || m.key.startsWith('CRM:') ? '—' : m.key;
  const nomes = String(f.nomeMaterial || '').split(/\s+\|\s+/).filter(Boolean);
  const name = nomes.find((n) => n.toUpperCase().includes(m.key)) || nomes[0] || first?.name || m.crm[0]?.name || m.key;
  const aguardandoCX = !!(cu && crm && cu.state === 'pronto' && crm.state !== 'pronto'
    && crm.fila.some((q) => fold(q.status) === 'a enviar'));
  return { key: m.key, type, trackLabel, name, squad, cu, crm, chips, severity, aguardandoCX };
}
