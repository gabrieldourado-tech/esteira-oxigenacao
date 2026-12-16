// Painel do time de Infra (Afiliados) — puxa 100% das tasks de Vini Malvas, Pablo Gabriel e Luis Alexandre
// e grava infra/data.json. Roda no GitHub Actions com o segredo CLICKUP_TOKEN.
//
// O que ele calcula por task:
//  - papel (execução, revisão, deploy, demanda direta), categoria e peso
//  - tempo em cada status (fila x execução x ajuste)
//  - lead time edição → infra (da subtask de edição feita até o done da subtask de infra)
//  - se voltou para ajuste e por quê (status "ajuste/ajustar", campo ⚠️ Quantidade de Alterações e comentários)
const fs = require('fs');
const path = require('path');

const TOKEN = process.env.CLICKUP_TOKEN;
const TEAM = '3076960';
const DIR = __dirname;
const OUT = process.env.INFRA_OUT || path.join(DIR, 'data.json');
const CACHE = path.join(DIR, 'cache.json');
const CONFIG = JSON.parse(fs.readFileSync(path.join(DIR, 'config.json'), 'utf8'));
const PESSOAS = CONFIG.pessoas; // [{id, nome, cor}]
const JANELA_DIAS = CONFIG.janela_detalhe_dias || 120;   // comentários e task-mãe só para tasks mexidas nesse período ou abertas
const ORCAMENTO_MS = (CONFIG.orcamento_minutos || 22) * 60e3; // tempo máximo por rodada; o resto continua na próxima
const JANELA_DADOS_DIAS = CONFIG.janela_dados_dias || 365;
const IDS = PESSOAS.map((p) => String(p.id));

if (!TOKEN && !process.env.MOCK_API) { console.error('Falta o segredo CLICKUP_TOKEN.'); process.exit(1); }

// ---------- API com controle de ritmo (ClickUp: ~100 req/min por token) ----------
let ultima = 0; let chamadas = 0;
const dorme = (ms) => new Promise((r) => setTimeout(r, ms));
async function api(p, tentativa = 0) {
  if (process.env.MOCK_API) return require(process.env.MOCK_API)(p);
  const espera = 680 - (Date.now() - ultima);
  if (espera > 0) await dorme(espera);
  ultima = Date.now(); chamadas++;
  const r = await fetch('https://api.clickup.com/api/v2' + p, { headers: { Authorization: TOKEN } });
  if (r.status === 429 && tentativa < 6) {
    const reset = Number(r.headers.get('x-ratelimit-reset')) * 1000;
    const ms = reset ? Math.max(2000, reset - Date.now() + 500) : 15000;
    console.log(`Limite da API, aguardando ${Math.round(ms / 1000)}s`);
    await dorme(Math.min(ms, 65000));
    return api(p, tentativa + 1);
  }
  if (r.status >= 500 && tentativa < 3) { await dorme(3000); return api(p, tentativa + 1); }
  if (!r.ok) throw new Error(`ClickUp ${r.status} em ${p}: ${(await r.text()).slice(0, 300)}`);
  return r.json();
}

// ---------- utilidades ----------
const num = (v) => (v == null || v === '' ? null : Number(v));
const limpa = (s) => String(s || '').replace(/^[^\p{L}\p{N}\[]+/u, '').trim();
const semAcento = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const campo = (cfs, trecho) => {
  const f = (cfs || []).find((c) => semAcento(c.name).includes(semAcento(trecho)));
  if (!f || f.value == null || f.value === '' || (Array.isArray(f.value) && !f.value.length)) return null;
  const t = f.type_config || {};
  if (f.type === 'drop_down' && Array.isArray(t.options)) {
    const o = t.options.find((o) => o.id === f.value || o.orderindex === f.value || o.orderindex === Number(f.value));
    return o ? o.name : null;
  }
  if (f.type === 'labels' && Array.isArray(f.value) && Array.isArray(t.options)) {
    return f.value.map((v) => { const o = t.options.find((o) => o.id === (v.id || v)); return o ? (o.label || o.name) : null; }).filter(Boolean).join(', ') || null;
  }
  if (Array.isArray(f.value)) return f.value.map((v) => v.label || v.name || v).join(', ');
  if (typeof f.value === 'object') return f.value.name || f.value.label || null;
  return String(f.value);
};
const statusNome = (s) => (s && (s.status || s)) || '';
const statusTipo = (s) => (s && s.type) || '';
const fechada = (t) => ['closed', 'done'].includes(statusTipo(t.status)) || !!t.date_done || !!t.date_closed;
const feita = (t) => /^(feito|conclu[ií]do|complete|done)$/i.test(statusNome(t.status).trim()) || statusTipo(t.status) === 'closed';
const cancelada = (t) => /cancel|n[aã]o feito/i.test(statusNome(t.status));
const fim = (t) => num(t.date_done) || num(t.date_closed) || (fechada(t) ? num(t.date_updated) : null);

// ---------- classificação ----------
function papelDe(nome, temPai) {
  const n = semAcento(nome);
  if (/revis/.test(n)) return 'revisao';
  if (/subir no apolo|apolo|deploy|publicar/.test(n)) return 'deploy';
  if (/implement|configura|implant/.test(n)) return 'execucao';
  return temPai ? 'execucao' : 'demanda';
}
function categoriaDe(texto) {
  const n = semAcento(texto);
  for (const c of CONFIG.categorias) if (new RegExp(c.regex, 'i').test(n)) return c.nome;
  return 'Outros';
}
function plataformaDe(texto) {
  const n = semAcento(texto);
  for (const [nome, re] of Object.entries(CONFIG.plataformas)) if (new RegExp(re, 'i').test(n)) return nome;
  return null;
}
const RE_AJUSTE = new RegExp(CONFIG.ajuste_regex, 'i');
function motivoDe(texto) {
  const n = semAcento(texto);
  const achados = CONFIG.motivos.filter((m) => new RegExp(m.regex, 'i').test(n)).map((m) => m.nome);
  return achados.length ? achados : ['Não classificado'];
}
function textoComentario(c) {
  if (c.comment_text) return c.comment_text;
  return (c.comment || []).map((x) => x.text || '').join('');
}
const tiraLinks = (s) => String(s || '').replace(/https?:\/\/\S+/g, '[link]').replace(/\s+/g, ' ').trim();
function ehAjuste(texto) {
  const t = tiraLinks(texto);
  const so_links = !t.replace(/\[link\]/g, '').replace(/[\s\-–—•:;,.]/g, '');
  if (so_links) return false;
  if (/^\s*(#?ajuste|ajustar|erro)\b/i.test(texto)) return true;
  if (RE_AJUSTE.test(semAcento(t))) return true;
  return false;
}

const compacta = (o) => { for (const k of Object.keys(o)) { const v = o[k]; if (v == null || v === false || v === '' || (Array.isArray(v) && !v.length) || (typeof v === 'object' && !Array.isArray(v) && !Object.keys(v).length) || (k === 'n_ajustes' && v === 0) || (k === 'min_ajuste' && v === 0) || (k === 'n_comentarios' && v === 0)) delete o[k]; } return o; };

function classifica(texto) {
  const limpo = semAcento(tiraLinks(texto)).trim();
  const confirmacao = limpo.length < 60 && /^(ajustad|corrigid|resolvid|arrumad|feito|pronto|ok)/.test(limpo);
  const aj = !confirmacao && ehAjuste(texto);
  return { ajuste: aj, confirmou: confirmacao && /ajust|corrig|arrum/.test(limpo), motivos: aj ? motivoDe(texto) : [], texto: aj || confirmacao ? tiraLinks(texto).slice(0, 320) : null };
}

// ---------- coleta ----------
// rodada completa (busca todas as tasks) ou incremental (só as alteradas desde opts.desde).
// "estado" guarda cache e tasks em memória entre rodadas quando o robô fica rodando em loop.
async function rodada(estado = {}, opts = {}) {
  const t0 = Date.now(); chamadas = 0;
  if (!estado.cache) {
    const cache = fs.existsSync(CACHE) ? JSON.parse(fs.readFileSync(CACHE, 'utf8')) : { tasks: {}, pais: {} };
    cache.tasks = cache.tasks || {}; cache.pais = cache.pais || {};
    // reclassifica comentários já guardados com as regras atuais do config.json
    for (const c of Object.values(cache.tasks)) for (const x of c.coms || []) if (x.texto) Object.assign(x, classifica(x.texto));
    estado.cache = cache;
  }
  const cache = estado.cache;
  const incremental = !!(opts.incremental && estado.brutas && opts.desde);

  // 1) tasks e subtasks das 3 pessoas, abertas e fechadas (todas, ou só as alteradas)
  const qsA = IDS.map((id) => `assignees[]=${id}`).join('&');
  const filtro = incremental ? `&date_updated_gt=${Math.floor(opts.desde)}` : '';
  const vistas = new Map();
  // O ClickUp passou a cortar a consulta em 300 tasks (3 páginas), mesmo havendo mais.
  // Por isso a busca completa vai em fatias de tempo (data de atualização); fatia que enche é dividida ao meio.
  const pagina = async (extra) => {
    let n = 0;
    for (let page = 0; page < 150; page++) {
      const res = await api(`/team/${TEAM}/task?${qsA}&include_closed=true&subtasks=true&order_by=updated&page=${page}${extra}`);
      const arr = res.tasks || []; n += arr.length;
      for (const t of arr) vistas.set(t.id, t);
      if (res.last_page !== false || !arr.length) break;
    }
    return n;
  };
  const fatia = async (gt, lt, prof = 0) => {
    const n = await pagina(`&date_updated_gt=${Math.floor(gt)}&date_updated_lt=${Math.floor(lt)}`);
    if (n >= 100 && n % 100 === 0 && lt - gt > 2 * 3600e3 && prof < 10) { // página cheia: pode ter cortado, divide
      const meio = (gt + lt) / 2;
      await fatia(gt, meio, prof + 1); await fatia(meio, lt, prof + 1);
    }
  };
  if (incremental) await pagina(filtro);
  else {
    const fimJ = Date.now() + 60e3, iniJ = Date.now() - JANELA_DADOS_DIAS * 864e5, passo = 14 * 864e5;
    for (let lt = fimJ; lt > iniJ; lt -= passo) await fatia(Math.max(iniJ, lt - passo), lt);
  }
  if (incremental) for (const [id, t] of vistas) estado.brutas.set(id, t);
  else estado.brutas = vistas;
  const brutas = estado.brutas;
  console.log(incremental ? `Alteradas desde a última busca: ${vistas.size}` : `Tasks encontradas: ${brutas.size}`);

  const corte = Date.now() - JANELA_DIAS * 864e5;
  const recente = (t) => !fechada(t) || Number(t.date_updated) >= corte;
  const mudou = (t) => !cache.tasks[t.id] || cache.tasks[t.id].upd !== String(t.date_updated);
  // mais recentes primeiro: se o orçamento acabar, o que falta é o mais antigo
  const novas = [...brutas.values()].filter(mudou).sort((a, b) => Number(b.date_updated) - Number(a.date_updated));
  const estourou = () => Date.now() - t0 > ORCAMENTO_MS;
  let pendentes = 0;
  console.log(`Novas ou alteradas desde a última rodada: ${novas.length}`);

  // 2) tempo em cada status (em lotes de 100)
  for (let i = 0; i < novas.length; i += 100) {
    const lote = novas.slice(i, i + 100);
    const q = lote.map((t) => `task_ids=${t.id}`).join('&');
    let res = {};
    try { res = await api(`/task/bulk_time_in_status/task_ids?${q}`); } catch (e) { console.log('Tempo em status indisponível:', e.message); }
    for (const t of lote) {
      const h = res[t.id];
      const tempos = {};
      if (h) for (const s of [...(h.status_history || [])]) {
        const k = String(s.status || '').toLowerCase();
        tempos[k] = (tempos[k] || 0) + Number((s.total_time && s.total_time.by_minute) || 0);
      }
      cache.tasks[t.id] = { ...(cache.tasks[t.id] || {}), tempos, hist: h ? (h.status_history || []).map((s) => ({ s: String(s.status).toLowerCase(), tipo: s.type, desde: num(s.total_time && s.total_time.since) })) : [] };
    }
  }

  // 3) tasks-mãe (para ler a subtask de edição e montar o lead time edição → infra)
  // todas as mães (definem categoria e o lead time); as de tasks mexidas mais recentemente primeiro
  const ultimoFilho = new Map();
  for (const t of brutas.values()) {
    if (!t.parent) continue;
    const precisa = incremental
      ? (!cache.pais[t.parent] || vistas.has(t.id))
      : (!cache.pais[t.parent] || (!fechada(t) && recente(t)) || (recente(t) && (!cache.tasks[t.id] || cache.tasks[t.id].paiUpd !== String(t.date_updated))));
    if (precisa) ultimoFilho.set(t.parent, Math.max(ultimoFilho.get(t.parent) || 0, Number(t.date_updated)));
  }
  const paisPrecisam = [...ultimoFilho.entries()].sort((a, b) => b[1] - a[1]).map(([id]) => id);
  console.log(`Tasks-mãe para ler: ${paisPrecisam.length}`);
  for (const pid of paisPrecisam) {
    if (estourou()) { pendentes++; continue; }
    try {
      const p = await api(`/task/${pid}?include_subtasks=true`);
      cache.pais[pid] = {
        nome: limpa(p.name), url: p.url, status: statusNome(p.status), criado: num(p.date_created),
        segmentacao: campo(p.custom_fields, 'Segmenta'), produto: campo(p.custom_fields, 'Produto'),
        squad: campo(p.custom_fields, 'Squad') || (p.folder && p.folder.name) || null,
        tipo_tarefa: campo(p.custom_fields, 'Tipo de Tarefa'), classificacao: campo(p.custom_fields, 'Classifica'),
        subs: (p.subtasks || []).map((s) => ({ id: s.id, nome: limpa(s.name), status: statusNome(s.status), tipo: statusTipo(s.status), fim: fim(s), criado: num(s.date_created) })),
      };
    } catch (e) { console.log('Mãe indisponível', pid, e.message); cache.pais[pid] = cache.pais[pid] || { nome: null, subs: [] }; }
  }
  for (const t of brutas.values()) if (t.parent && cache.pais[t.parent] && cache.tasks[t.id]) cache.tasks[t.id].paiUpd = String(t.date_updated);
  // 4) comentários: só nas tasks de execução (onde o ajuste é comentado) e recentes
  for (const t of novas) {
    let coms = [];
    const querComentario = recente(t) && papelDe(t.name, !!t.parent) !== 'revisao' && papelDe(t.name, !!t.parent) !== 'deploy';
    if (querComentario) {
      if (estourou()) { pendentes++; continue; } // fica para a próxima rodada (upd não é gravado)
      try {
        const res = await api(`/task/${t.id}/comment`);
        coms = res.comments || [];
      } catch (e) { console.log('Comentários indisponíveis em', t.id, e.message); }
    }
    const assignees = (t.assignees || []).map((a) => String(a.id));
    cache.tasks[t.id].coms = coms.map((c) => {
      const texto = textoComentario(c);
      return { data: num(c.date), autor: (c.user && c.user.username) || '', autor_id: c.user && c.user.id, ...classifica(texto) };
    });
    cache.tasks[t.id].upd = String(t.date_updated);
  }

  // descobrir campos que a busca do time não traz completos (squad/pasta) já vêm no objeto da task.

  // 5) monta as linhas
  const tasks = [];
  const corteDados = Date.now() - JANELA_DADOS_DIAS * 864e5;
  for (const t of brutas.values()) {
    if (fechada(t) && Number(t.date_updated) < corteDados) continue;
    const c = cache.tasks[t.id] || {};
    const pai = t.parent ? cache.pais[t.parent] : null;
    const nome = limpa(t.name);
    const papel = papelDe(t.name, !!t.parent);
    const cfs = t.custom_fields || [];
    const classif = campo(cfs, 'Classificação da Demanda') || (pai && pai.classificacao);
    const seg = campo(cfs, 'Segmenta') || (pai && pai.segmentacao);
    const textoCat = [pai && pai.nome, seg, pai && pai.tipo_tarefa, nome].filter(Boolean).join(' · ');
    const categoria = categoriaDe(textoCat);
    const pesoCampo = num(campo(cfs, 'Peso'));
    const peso = pesoCampo || (CONFIG.pesos[categoria] || CONFIG.pesos.Outros || 1) * (CONFIG.multiplicador_papel[papel] || 1);
    const tempos = c.tempos || {};
    const hist = c.hist || [];
    const reaberta = !fechada(t) && hist.some((h) => h.tipo === 'closed' || h.tipo === 'done');
    const minAjuste = Object.entries(tempos).filter(([k]) => /ajust/.test(k)).reduce((a, [, v]) => a + v, 0);
    const passouAjuste = hist.some((h) => /ajust/.test(h.s));
    const comsAj = (c.coms || []).filter((x) => x.ajuste);
    const qtdCampo = num(campo(cfs, 'Quantidade de Altera'));
    // ajuste só conta se a task passou pelo status de ajuste (ou foi reaberta depois de feita)
    const voltou = passouAjuste || reaberta;
    const confirmacoes = (c.coms || []).filter((x) => x.confirmou).length;
    const n_ajustes = voltou ? Math.max(1, comsAj.length, confirmacoes) : 0;
    const desdeAj = hist.filter((h) => /ajust/.test(h.s) && h.desde).map((h) => h.desde);
    const ajuste_em = voltou ? (desdeAj.length ? Math.max(...desdeAj) : (reaberta ? Number(t.date_updated) : null)) : null;

    // edição → infra
    let edicao_fim = null, lead_edicao_h = null, tem_edicao = false, antes_da_edicao = false;
    if (pai) {
      const todas = pai.subs.filter((s) => /edi[cç][aã]o|editar v[ií]deo/i.test(s.nome) && !/cancel/i.test(s.status || ''));
      tem_edicao = todas.length > 0;
      const ed = todas.filter((s) => s.fim);
      if (ed.length && ed.length === todas.length) edicao_fim = Math.max(...ed.map((s) => s.fim));
      const f = fim(t);
      if (edicao_fim && f && feita(t)) {
        const h = Math.round(((f - edicao_fim) / 36e5) * 10) / 10;
        if (h >= 0) lead_edicao_h = h; else antes_da_edicao = true; // infra entregue antes da edição terminar
      }
    }
    // edição → implementação: até a task ir para "revisão" (ou até o feito, se não passou por revisão)
    // revisão: tempo que a task ficou no status "revisão" (até ser concluída ou voltar para ajuste)
    const histRev = hist.filter((h) => /revis/.test(h.s) && h.desde).map((h) => h.desde);
    const rev_em = histRev.length ? Math.max(...histRev) : null;
    const minRev = Object.entries(tempos).filter(([k]) => /revis/.test(k)).reduce((a, [, v]) => a + v, 0);
    let lead_impl_h = null;
    if (edicao_fim && feita(t)) {
      const fimImpl = rev_em || fim(t);
      if (fimImpl) { const h = Math.round(((fimImpl - edicao_fim) / 36e5) * 10) / 10; if (h >= 0) lead_impl_h = h; }
    }
    const rev_h = feita(t) && minRev > 0 ? Math.round((minRev / 60) * 10) / 10 : null;
    // tasks práticas (sem edição): conta de quando a task ficou liberada até o feito.
    // liberada = a mais tarde entre a criação e a data de início (se a task não foi feita antes dela);
    // o tempo em status de espera (não executar, standby, esperando, aguardando, bloqueado) é descontado.
    let lib_em = null, espera_h = null, lead_pratica_h = null;
    const fimT = fim(t), criadoT = num(t.date_created), inicioT = num(t.start_date);
    if (!tem_edicao && feita(t) && fimT && criadoT) {
      lib_em = inicioT && inicioT > criadoT && inicioT <= fimT ? inicioT : criadoT;
      const ESPERA = /n[aã]o execut|do not exec|stand ?bye?|esperando|aguard|bloque/;
      let esperaMs = 0;
      for (const h of hist) {
        if (!ESPERA.test(h.s) || !h.desde) continue;
        const ini = h.desde, fimE = h.desde + (tempos[h.s] || 0) * 60e3;
        esperaMs += Math.max(0, Math.min(fimE, fimT) - Math.max(ini, lib_em));
      }
      espera_h = Math.round((esperaMs / 36e5) * 10) / 10;
      lead_pratica_h = Math.max(0, Math.round(((fimT - lib_em - esperaMs) / 36e5) * 10) / 10);
    }
    const lista = t.list && t.list.name;
    const pasta = t.folder && t.folder.name;
    const espaco = t.space && t.space.id;
    tasks.push(compacta({
      id: t.id, nome, pai_id: t.parent || null, pai_nome: pai ? pai.nome : null,
      lista, pasta, espaco,
      squad: (pai && pai.squad) || campo(cfs, 'Squad') || (espaco === '90135421767' ? 'Demanda direta (Infra)' : null) || (pasta && pasta !== 'hidden' ? pasta : null) || lista,
      produto: campo(cfs, 'Produto') || (pai && pai.produto),
      plataforma: campo(cfs, 'Platform') || plataformaDe(textoCat),
      classificacao: classif || null, segmentacao: seg || null, sprint: campo(cfs, 'Tipo de Sprint'),
      papel, categoria, peso: Math.round(peso * 10) / 10,
      status: statusNome(t.status), status_tipo: statusTipo(t.status),
      cancelada: cancelada(t), feita: feita(t),
      assignees: (t.assignees || []).map((a) => a.id).filter((id) => IDS.includes(String(id))),
      criado: num(t.date_created), inicio: num(t.start_date), prazo: num(t.due_date), fim: fim(t),
      tempos, reaberta, passou_ajuste: passouAjuste, min_ajuste: minAjuste, n_ajustes,
      ajustes: voltou ? comsAj.map((x) => ({ data: x.data, autor: x.autor, texto: x.texto, motivos: x.motivos })) : [],
      ajuste_em,
      n_comentarios: (c.coms || []).length,
      edicao_fim, lead_edicao_h, tem_edicao, antes_da_edicao, rev_em, lead_impl_h, rev_h,
      lib_em, espera_h, lead_pratica_h,
    }));
  }

  // limpa cache de tasks que sumiram (só na rodada completa, que enxerga tudo)
  if (!incremental) {
    for (const id of Object.keys(cache.tasks)) if (!brutas.has(id)) delete cache.tasks[id];
    const paisUsados = new Set(tasks.map((t) => t.pai_id).filter(Boolean));
    for (const id of Object.keys(cache.pais)) if (!paisUsados.has(id)) delete cache.pais[id];
  }

  const agora = new Date().toISOString();
  fs.writeFileSync(OUT, JSON.stringify({ gerado_em: agora, sincronizado_em: agora, modo: 'real', ao_vivo: !!opts.aoVivo, completo: pendentes === 0, pendentes, pessoas: PESSOAS, config: { pesos: CONFIG.pesos, multiplicador_papel: CONFIG.multiplicador_papel, sla_horas: CONFIG.sla_horas }, tasks }));
  fs.writeFileSync(CACHE, JSON.stringify(cache));
  console.log(`Ficou para a próxima rodada: ${pendentes}`);
  console.log(`${incremental ? 'Incremental' : 'Completa'}: ${tasks.length} tasks · ${novas.length} alteradas · ${chamadas} chamadas · ${Math.round((Date.now() - t0) / 1000)}s`);
  return { alteradas: novas.length, total: tasks.length, inicio: t0 };
}
module.exports = { rodada };
if (require.main === module) rodada().catch((e) => { console.error(e.stack || e.message); process.exit(1); });
