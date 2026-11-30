// Torre de Controle — cálculo dos indicadores para o período escolhido no filtro.
// Roda no navegador (window.Torre) e no Node (require). Puro: sem API, sem DOM.
(function (raiz, fabrica) {
  const m = fabrica();
  if (typeof module === 'object' && module.exports) module.exports = m; else raiz.Torre = m;
})(typeof self !== 'undefined' ? self : this, function () {
  const DIA = 864e5, SEM = 7 * DIA;
  const FUSO = 3 * 3600e3; // America/Fortaleza (UTC-3, sem horário de verão)

  const SQUADS = [
    { id: 'S1', nome: 'Squad 1', sub: 'Ads' },
    { id: 'S2', nome: 'Squad 2', sub: 'Ads' },
    { id: 'S3', nome: 'Squad 3', sub: 'Ads' },
    { id: 'S4', nome: 'Squad 4', sub: 'Leads e Microleads' },
    { id: 'AOV', nome: 'Squad AOV', sub: 'Upsells e ticket médio' },
  ];
  // Responsáveis que aparecem nas subtasks de edição mas não são editores:
  // Allan Brandão, Leonardo Kaplan, Vinícius Rosendo, Eliel, Ruan Titto, Marcelo Lemos (copys),
  // Gabriel Martini (head de edição) e Luiz Luz (líder de edição do AOV, entra junto em quase toda edição do AOV)
  // (os dois líderes contam só quando editam sozinhos)
  const NAO_EDITORES = new Set([55110354, 78763278, 102821166, 290659104, 94125718, 118138042]);
  const LIDERES_EDICAO = new Set([100147486, 82100594]);
  const nomePessoa = (n) => { n = String(n || '').replace(/\s*\|.*$/, '').replace(/\s+TOPG$/i, '').trim(); return n === n.toUpperCase() ? n.toLowerCase().replace(/(^|\s)\S/g, (c) => c.toUpperCase()) : n; };
  // Equipes de edição e como cada editor aparece no painel (por ID do ClickUp)
  const EQUIPES_EDICAO = {
    nutricao: { 118086227: 'Lanaboy', 118100676: 'Arlenzada', 48986687: 'Guedes', 111935147: 'Raphazord', 111908115: 'Tailan', 118091413: 'Borges', 260591197: 'Lucas Araujo' },
    aov: { 106140355: 'Matheus PC da Tesla', 75510797: 'Lucão', 118130433: 'Felipão', 82065766: 'Cleverton' },
  };
  const TIPO_NOME = { ads: 'Pack de ads', lead: 'Lead', micro: 'Microlead', pote: 'Troca de pote' };

  const semAcento = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

  // ---------- datas no fuso de Fortaleza ----------
  const partes = (ts) => { const d = new Date(ts - FUSO); return { a: d.getUTCFullYear(), m: d.getUTCMonth(), d: d.getUTCDate(), dow: (d.getUTCDay() + 6) % 7 }; };
  const diaIni = (a, m, d) => Date.UTC(a, m, d) + FUSO; // 00:00 do dia em Fortaleza
  const inicioDia = (ts) => { const p = partes(ts); return diaIni(p.a, p.m, p.d); };
  const inicioSemana = (ts) => inicioDia(ts) - partes(ts).dow * DIA; // segunda 00:00
  const inicioMes = (ts) => { const p = partes(ts); return diaIni(p.a, p.m, 1); };
  const MESC = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
  const dm = (ts) => { const p = partes(ts); return String(p.d).padStart(2, '0') + '/' + String(p.m + 1).padStart(2, '0'); };
  const faixaDatas = (ini, fimEx) => { const a = partes(ini), b = partes(fimEx - 1); return a.m === b.m ? `${a.d}–${b.d}/${String(b.m + 1).padStart(2, '0')}` : `${dm(ini)}–${dm(fimEx - 1)}`; };

  // Nome da semana em relação à semana atual
  function nomeSemana(ini, agora, curto) {
    const n = Math.round((inicioSemana(agora) - ini) / SEM);
    if (n === 0) return curto ? 'Esta semana' : 'Esta semana (tempo real)';
    if (n === 1) return 'Semana passada';
    if (n === 2) return 'Semana retrasada';
    if (n < 0) return 'Próxima semana';
    return curto ? `Há ${n} semanas` : `Há ${n} semanas`;
  }

  // ---------- atalhos do filtro de data (estilo Looker Studio) ----------
  function atalhos(agora) {
    const s0 = inicioSemana(agora), d0 = inicioDia(agora), m0 = inicioMes(agora);
    const pm = partes(m0 - DIA); const mAnt = diaIni(pm.a, pm.m, 1);
    const ult = (n) => [d0 - (n - 1) * DIA, agora];
    return [
      { k: 'esta', n: 'Esta semana (tempo real)', r: [s0, agora], semanal: true },
      { k: 'passada', n: 'Semana passada', r: [s0 - SEM, s0], semanal: true },
      { k: 'retrasada', n: 'Semana retrasada', r: [s0 - 2 * SEM, s0 - SEM], semanal: true },
      { k: '4sem', n: 'Últimas 4 semanas fechadas', r: [s0 - 4 * SEM, s0], semanal: true },
      { k: '8sem', n: 'Últimas 8 semanas fechadas', r: [s0 - 8 * SEM, s0], semanal: true },
      { k: 'hoje', n: 'Hoje', r: [d0, agora] },
      { k: 'ontem', n: 'Ontem', r: [d0 - DIA, d0] },
      { k: '7d', n: 'Últimos 7 dias', r: ult(7) },
      { k: '28d', n: 'Últimos 28 dias', r: ult(28) },
      { k: '90d', n: 'Últimos 90 dias', r: ult(90) },
      { k: 'mes', n: 'Este mês', r: [m0, agora] },
      { k: 'mesant', n: 'Mês passado', r: [mAnt, m0] },
    ];
  }
  // Período de comparação: semanas comparam com as semanas anteriores (mesmo trecho da semana,
  // se a atual ainda está em andamento); o resto compara com o período anterior de mesma duração.
  function comparacao(ini, fim) {
    const L = fim - ini;
    if (ini === inicioSemana(ini)) { const k = Math.max(1, Math.ceil(L / SEM)); return [ini - k * SEM, fim - k * SEM]; }
    return [ini - L, ini];
  }

  // ---------- classificação das demandas dos squads ----------
  function categoria(nome) {
    const n = semAcento(nome);
    if (/upsell|orderbump|order bump/.test(n)) return 'Upsell';
    if (/follow|aff\b|afiliado|cpa|saque|rev\b|low-ticket|conversar/.test(n) || /📞/.test(nome)) return 'Afiliado';
    if (/\bads?\b|\bhooks?\b|criativ|reviews?/.test(n)) return 'Criativos';
    if (/microlead|lead/.test(n)) return 'Leads';
    if (/troca de pote/.test(n)) return 'Troca de pote';
    if (/preco|offer|oferta|black ?friday|low ?price/.test(n)) return 'Preço e oferta';
    if (/presell|backredirect|layout|pagina/.test(n)) return 'Páginas';
    return 'Outros';
  }
  function quantidade(nome, cat) {
    const p = pecas(nome);
    if (cat === 'Criativos') return p.ads + p.img;
    if (cat === 'Leads') return p.lead + p.micro;
    return 0;
  }
  // Peças produzidas numa demanda, lidas do nome da task mãe:
  // "Leva de 15 Novos Ads" = 15 ads · "Leva de 10 Ads de Imagem" = 10 ads de imagem · "Criação de 3 Presells" = 3 presells
  // "Criação de 02 Novas Microleads" = 2 microleads · "Criação de 1 Nova Lead" = 1 lead. Hooks contam como ads; vídeos-review (SIX) não contam.
  function pecas(nome) {
    const n = semAcento(nome).replace(/\s+/g, ' ');
    const q = (re) => { let t = 0; for (const m of n.matchAll(re)) t += Number(m[1]); return t; };
    const PROD = '(?:criac\\w*|producao|leva|levas)';
    const img = q(/(\d+) (?:novos? )?ads? de imagem/g);
    const reviews = q(/(\d+) (?:novos? )?videos?-?reviews?\b/g);
    // vídeos-review (SIX) não entram em ads
    const ads = q(/(\d+) (?:novos? )?ads\b(?! de imagem)/g) + q(/(\d+) (?:novos? )?hooks?\b/g);
    const pote = q(/(\d+) (?:novas? )?trocas? de pote\b/g) || (/troca de pote/.test(n) ? 1 : 0);
    const presell = q(/(\d+) (?:novas? )?presells?\b/g);
    const micro = q(new RegExp(PROD + ' (?:de )?(\\d+) (?:novas? )?microleads?\\b', 'g'));
    const lead = q(new RegExp(PROD + ' (?:de )?(\\d+) (?:novas? )?(?:variac\\w* de )?leads?\\b', 'g'));
    return { ads, img, presell, lead, micro, pote, reviews };
  }

  const NICHO_PT = {
    lung: 'Pulmão', lungs: 'Pulmão', 'memory loss': 'Memória', memory: 'Memória', 'weight loss': 'Emagrecimento', skin: 'Pele',
    'male enhancement': 'Masculino', diabetes: 'Diabetes', vision: 'Visão', 'hair loss': 'Cabelo', 'joint pain': 'Articulações',
    'blood pressure': 'Pressão', 'blood sugar': 'Glicemia', rejuvenation: 'Rejuvenescimento', 'anti aging': 'Rejuvenescimento', 'teeth': 'Dentes', 'dental': 'Dentes', 'sleep': 'Sono', 'liver': 'Fígado', 'hearing': 'Audição', 'energy': 'Energia', 'nail fungus': 'Fungos', 'fungus': 'Fungos', 'kidney': 'Rins', 'heart': 'Coração', 'brain': 'Cérebro', 'cholesterol': 'Colesterol', hooks: 'Hooks', prostate: 'Próstata', tinnitus: 'Zumbido', neuropathy: 'Neuropatia', 'gut health': 'Intestino',
  };
  const nicho = (x) => (x ? NICHO_PT[semAcento(x)] || x : null);
  const nomeProduto = (p) => {
    const k = semAcento(p).replace(/\s+/g, '');
    const MAP = { sodapeak: 'SodaPeak', memohoney: 'MemoHoney', breathizen: 'BreathiZen', vapocept: 'VapoCept', sugarreset: 'Sugar Reset' };
    return MAP[k] || p;
  };
  const conta = (arr, chave) => {
    const m = new Map();
    arr.forEach((x) => [].concat(chave(x) || []).forEach((k) => { if (!k) return; const id = k.id || k; const r = m.get(id) || { id, nome: k.nome || k, url: k.url || null, n: 0, itens: [] }; r.n++; r.itens.push(x); m.set(id, r); }));
    return [...m.values()].sort((a, b) => b.n - a.n || a.nome.localeCompare(b.nome));
  };

  // ---------- cálculo para um período ----------
  // raw: dados do robô (versao 2) · ini/fim: período [ini, fim) em ms · agora: relógio
  function calcula(raw, { ini, fim, agora = Date.now() }) {
    const [cIni, cFim] = comparacao(ini, fim);
    const dentro = (ts, a, b) => ts != null && ts >= a && ts < b;

    // semanas do gráfico: até 8 semanas terminando na semana do fim do período (mais, se o período for maior)
    const sFim = inicioSemana(agora); // sempre até a semana atual (tempo real)
    const sIni = Math.min(inicioSemana(ini), sFim - 7 * SEM);
    const semanas = [];
    for (let s = sIni; s <= sFim; s += SEM) {
      semanas.push({ ini: s, fim: s + SEM, nome: nomeSemana(s, agora, true), datas: faixaDatas(s, s + SEM), parcial: s === inicioSemana(agora), sel: s + SEM > ini && s < fim });
    }
    const idxSem = (ts) => { const s = inicioSemana(ts); return semanas.findIndex((w) => w.ini === s); };

    // esteira
    // Lead/Microlead vêm da mesma esteira; o campo 🔧 Segmentação separa os dois
    const est = (raw.esteira || []).map((e) => ({ ...e, tipo: e.tipo === 'lead' && /micro/i.test(e.seg || e.nome) ? 'micro' : e.tipo, produto: e.produto ? nomeProduto(e.produto) : null, nichoPt: nicho(e.nicho) }));
    const estP = est.filter((e) => dentro(e.criado, ini, fim));
    const estC = est.filter((e) => dentro(e.criado, cIni, cFim));
    const porTipo = (arr) => ({ ads: arr.filter((e) => e.tipo === 'ads').length, lead: arr.filter((e) => e.tipo === 'lead').length, micro: arr.filter((e) => e.tipo === 'micro').length, pote: arr.filter((e) => e.tipo === 'pote').length });
    const estSemanal = semanas.map((w) => ({ ...w, ads: 0, lead: 0, micro: 0, pote: 0 }));
    est.forEach((e) => { const i = idxSem(e.criado); if (i >= 0) estSemanal[i][e.tipo]++; });
    // corta semanas iniciais sem nenhum dado da esteira (antes de ela existir)
    let k0 = estSemanal.findIndex((w) => w.ads + w.lead + w.micro + w.pote > 0); if (k0 < 0) k0 = 0; k0 = Math.min(k0, Math.max(0, estSemanal.length - 2));

    const afil = conta(estP, (e) => e.afiliados);
    const semAfiliado = estP.filter((e) => !(e.afiliados || []).length).length;
    const abertos = est.filter((e) => e.aberto).map((e) => ({ ...e, dias: Math.max(0, Math.floor((agora - e.criado) / DIA)) })).sort((a, b) => b.dias - a.dias || b.criado - a.criado);
    const produtos = conta(estP.filter((e) => e.tipo !== 'ads'), (e) => e.produto || 'Sem produto');
    const nichos = conta(estP.filter((e) => e.tipo === 'ads'), (e) => e.nichoPt || 'Sem nicho');

    // squads
    const sq = (raw.squads || []).map((t) => { const cat = categoria(t.nome); return { ...t, cat, qtd: quantidade(t.nome, cat), p: pecas(t.nome) }; });
    const sqP = sq.filter((t) => dentro(t.fechado, ini, fim));
    const sqC = sq.filter((t) => dentro(t.fechado, cIni, cFim));
    const squads = SQUADS.map((s) => {
      const a = sqP.filter((t) => t.squad === s.id), b = sqC.filter((t) => t.squad === s.id);
      const mix = {}; a.forEach((t) => { mix[t.cat] = (mix[t.cat] || 0) + 1; });
      const semanal = semanas.map((w) => sq.filter((t) => t.squad === s.id && dentro(t.fechado, w.ini, w.fim)).length);
      return { ...s, url: (raw.listas || {})[s.id] || null, entregas: a.length, anterior: b.length, mix, semanal, itens: a };
    });
    const soma = (arr) => arr.reduce((s, t) => s + t.qtd, 0);
    const daPeca = (arr, k) => arr.map((t) => ({ ...t, qtd: t.p[k] })).filter((t) => t.qtd > 0);
    const criSemanal = semanas.map((w) => sq.filter((t) => dentro(t.fechado, w.ini, w.fim)).reduce((s, t) => s + t.p.ads + t.p.img, 0));
    // editores: subtasks de edição concluídas no período, por pessoa (quem divide a task conta para os dois).
    // Copys e líderes que ficam como responsáveis junto com o editor não entram no ranking.
    const limpa = (e) => {
      let us = e.editores.filter((u) => !NAO_EDITORES.has(Number(u.id)));
      if (us.some((u) => !LIDERES_EDICAO.has(Number(u.id)))) us = us.filter((u) => !LIDERES_EDICAO.has(Number(u.id)));
      return { ...e, editores: us.map((u) => ({ ...u, nome: nomePessoa(u.nome) })) };
    };
    const eds = (raw.edicoes || []).map(limpa).filter((e) => e.editores.length);
    const edP = eds.filter((e) => dentro(e.fechado, ini, fim));
    const edC = eds.filter((e) => dentro(e.fechado, cIni, cFim));
    const antPor = new Map(); edC.forEach((e) => e.editores.forEach((u) => antPor.set(String(u.id), (antPor.get(String(u.id)) || 0) + 1)));
    const todos = conta(edP, (e) => e.editores.map((u) => ({ id: String(u.id), nome: u.nome }))).map((r) => ({ ...r, anterior: antPor.get(r.id) || 0 }));
    const equipe = (k) => {
      const mapa = EQUIPES_EDICAO[k];
      const lista = Object.keys(mapa).map((id) => { const r = todos.find((x) => x.id === id); return { id, nome: mapa[id], n: r ? r.n : 0, itens: r ? r.itens : [], anterior: antPor.get(id) || 0 }; });
      return lista.sort((a, b) => b.n - a.n || a.nome.localeCompare(b.nome));
    };
    const dasEquipes = new Set([...Object.keys(EQUIPES_EDICAO.nutricao), ...Object.keys(EQUIPES_EDICAO.aov)]);
    const editores = { nutricao: equipe('nutricao'), aov: equipe('aov'), outros: todos.filter((r) => !dasEquipes.has(r.id)) };

    // CX
    const cx = (raw.cx || []).filter((p) => !/exemplo/i.test(p.nome || ''));
    const criada = (p) => /demanda criada|criad/.test(p.status);
    const cxP = cx.filter((p) => dentro(p.criado, ini, fim));
    const cxC = cx.filter((p) => dentro(p.criado, cIni, cFim));
    const cxCriadas = cxP.filter(criada);
    const cxOut = {
      pedidos: cxP.length, criadas: cxCriadas.length, criadasAnt: cxC.filter(criada).length,
      canceladas: cxP.filter((p) => /cancel/.test(p.status)).length,
      emFila: cx.filter((p) => /analise|aprovad/.test(semAcento(p.status))),
      afiliados: new Set(cxP.map((p) => p.afiliado).filter(Boolean)).size,
      analistas: conta(cxP, (p) => p.solicitante || 'Sem nome na descrição'),
      tipos: conta(cxP, (p) => p.tipo),
      itens: cxP,
    };

    const K = (id, rotulo, k, detalhe) => { const a = daPeca(sqP, k), b = daPeca(sqC, k); return { id, rotulo, valor: soma(a), anterior: soma(b), detalhe: detalhe(a), itens: a }; };
    const levas = (a) => `${a.length} ${a.length === 1 ? 'demanda concluída' : 'demandas concluídas'}`;
    const kpis = [
      K('ads', 'Ads produzidos', 'ads', levas),
      K('img', 'Ads de imagem', 'img', levas),
      K('presell', 'Presells', 'presell', levas),
      K('lead', 'Leads', 'lead', levas),
      K('micro', 'Microleads', 'micro', levas),
      K('pote', 'Trocas de pote', 'pote', levas),
      { id: 'cx', rotulo: 'Pedidos da CX', valor: cxP.length, anterior: cxC.length, detalhe: `${cxCriadas.length} viraram task sozinhos · ${cxOut.afiliados} afiliados`, itens: cxP },
    ];

    return {
      periodo: { ini, fim, cIni, cFim },
      semanas,
      materiais: { valor: estP.length, anterior: estC.length, tipos: porTipo(estP), itens: estP, todos: est, semanal: estSemanal.slice(k0), afiliados: afil, semAfiliado },
      kpis, squads, criSemanal, abertos, produtos, nichos, cx: cxOut, editores, edicoes: { total: edP.length, anterior: edC.length },
    };
  }

  return { calcula, pecas, atalhos, comparacao, inicioSemana, inicioDia, inicioMes, nomeSemana, faixaDatas, partes, diaIni, categoria, quantidade, TIPO_NOME, SQUADS, DIA, SEM, FUSO, MESC };
});
