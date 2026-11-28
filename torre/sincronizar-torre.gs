/* ---------------- 3) Torre de Controle: botão Sincronizar ----------------
   Lê no ClickUp, na hora, o que mudou desde a última leitura do robô nas esteiras,
   nos 5 squads e nos pedidos da CX. Só leitura. Chamado com ?acao=torre&desde=<ms>.
   Usa o mesmo CLICKUP_TOKEN das propriedades do script.

   COMO INSTALAR no web app do Funnel Ops (infra/sincronizar-agora.gs):
   1) cole este bloco inteiro no fim do script;
   2) no doGet, troque  `return sincronizar(p);`  por  `return p.acao === 'torre' ? torreSincronizar(p) : sincronizar(p);`
   3) Implantar → Gerenciar implantações → lápis → Versão: Nova versão → Implantar (a URL continua a mesma). */
const TORRE = {
  esteiras: { ads: '901329157823', lead: '901329213413', pote: '901329213562' },
  squads: { S1: '901329177364', S2: '901329177473', S3: '901329177474', S4: '901329176656' },
  pastaAov: '901315115212',
  cx: '1400720000005166',
  campo: {
    afiliados: '2b88a7ce-6cb2-4dc0-8e14-73bb3f5164bf', drive: '35501bc4-3e1b-468b-8976-0fe4ce59cf5a',
    qtd: '75cefdc4-9a26-4968-b689-73b308e5ea92', produto: '566f3dee-b212-4274-8c34-e21044d34445',
    nicho: '7dca7c7a-8b14-4020-ae6c-06af8c35a513', segmentacao: '7b4ffd6c-5484-4ecb-a389-1306c2b1cb60',
    tracking: 'e41cdd08-6562-40ba-a28f-b0b5697032ef',
  },
};

function torreSincronizar(p) {
  const agora = Date.now();
  let desde = Number(p.desde || 0);
  if (!desde || desde < agora - 6 * 3600e3) desde = agora - 6 * 3600e3;
  const token = PROPS.getProperty('CLICKUP_TOKEN');
  if (!token) return json({ ok: false, erro: 'Falta a propriedade CLICKUP_TOKEN no script.' });

  const cache = CacheService.getScriptCache();
  let aov = cache.get('torre_aov');
  if (!aov) {
    const r = UrlFetchApp.fetch('https://api.clickup.com/api/v2/folder/' + TORRE.pastaAov + '/list?archived=false', { headers: { Authorization: token }, muteHttpExceptions: true });
    if (r.getResponseCode() !== 200) throw new Error('ClickUp ' + r.getResponseCode());
    aov = JSON.stringify(JSON.parse(r.getContentText()).lists.map(function (l) { return l.id; }));
    cache.put('torre_aov', aov, 21600);
  }
  aov = JSON.parse(aov);

  const listas = function (ids) { return ids.map(function (i) { return 'list_ids[]=' + i; }).join('&'); };
  const base = '/team/' + TEAM + '/task?include_closed=true&subtasks=false&order_by=updated&date_updated_gt=' + Math.floor(desde);
  const tipoPorLista = {}; Object.keys(TORRE.esteiras).forEach(function (k) { tipoPorLista[TORRE.esteiras[k]] = k; });
  const squadPorLista = {}; Object.keys(TORRE.squads).forEach(function (k) { squadPorLista[TORRE.squads[k]] = k; });
  aov.forEach(function (id) { squadPorLista[id] = 'AOV'; });

  const cards = paginas(token, base + '&' + listas(Object.keys(tipoPorLista)), 3);
  const sq = paginas(token, base + '&' + listas(Object.keys(squadPorLista)), 4);
  const cx = paginas(token, base + '&' + listas([TORRE.cx]), 2);

  const esteira = cards.map(function (t) { return torreEsteira(t, tipoPorLista); }).filter(Boolean);
  const squads = [], squadsFora = [];
  sq.forEach(function (t) { const r = torreSquad(t, squadPorLista); if (r) squads.push(r); else squadsFora.push(t.id); });
  return json({ ok: true, agora: agora, desde: desde, esteira: esteira, squads: squads, squadsFora: squadsFora, cx: cx.map(torreCx) });
}

function torreCampo(t, id) { return (t.custom_fields || []).filter(function (c) { return c.id === id; })[0]; }
function torreOpcao(t, id) {
  const c = torreCampo(t, id); if (!c || c.value == null || c.value === '') return null;
  const ops = (c.type_config && c.type_config.options) || [];
  const o = ops.filter(function (x) { return x.id === c.value || x.orderindex === c.value || String(x.orderindex) === String(c.value); })[0];
  return o ? (o.name || o.label) : null;
}
function torreRotulo(t, id) {
  const c = torreCampo(t, id); if (!c || !Array.isArray(c.value) || !c.value.length) return null;
  const ops = (c.type_config && c.type_config.options) || [];
  const v = c.value[0]; const o = ops.filter(function (x) { return x.id === (v.id || v); })[0];
  return o ? (o.label || o.name) : null;
}
function torreTexto(t, id) { const c = torreCampo(t, id); return c && c.value != null && c.value !== '' ? String(c.value) : null; }
function torreAfiliados(t) {
  const c = torreCampo(t, TORRE.campo.afiliados); if (!c || !Array.isArray(c.value)) return [];
  return c.value.filter(function (a) { return a && a.id && !a.deleted; }).map(function (a) { return { id: a.id, nome: String(a.name || '').trim(), url: a.url || ('https://app.clickup.com/t/' + a.id) }; });
}
function torreEsteira(t, tipoPorLista) {
  const tipo = tipoPorLista[t.list && t.list.id]; if (!tipo) return null;
  const nome = t.name || '';
  let produto = torreOpcao(t, TORRE.campo.produto), nicho = torreOpcao(t, TORRE.campo.nicho);
  if (!produto) produto = tipo === 'ads' ? null : nome.split(':')[0].trim();
  if (tipo === 'ads' && !nicho) { const m = nome.match(/^\[[^\]]+\]\[([^\]]+)\]/); nicho = m ? m[1] : null; }
  const qtd = num(torreTexto(t, TORRE.campo.qtd));
  const tp = (t.status && t.status.type) || '';
  return {
    id: t.id, url: t.url, tipo: tipo, nome: nome, produto: produto, nicho: nicho, seg: torreRotulo(t, TORRE.campo.segmentacao),
    criado: num(t.date_created), aberto: tp !== 'closed' && tp !== 'done', status: st(t), afiliados: torreAfiliados(t),
    drive: torreTexto(t, TORRE.campo.drive), tracking: torreTexto(t, TORRE.campo.tracking), qtd: qtd && qtd > 0 ? qtd : 1,
  };
}
function torreSquad(t, squadPorLista) {
  const squad = squadPorLista[t.list && t.list.id]; const fechado = num(t.date_done) || num(t.date_closed);
  if (!squad || !fechado || st(t) !== 'feito') return null;
  return { id: t.id, url: t.url, squad: squad, nome: t.name || '', fechado: fechado, produto: torreOpcao(t, TORRE.campo.produto), afiliados: torreAfiliados(t) };
}
function torreCx(t) {
  const nome = t.name || ''; const desc = String(t.text_content || t.description || '');
  const tipo = nome.match(/Solicita[cç][aã]o de (.+?)(?: \(|\s+para\s|$)/i);
  const produto = nome.match(/\(([^)]+)\)/);
  const af = torreAfiliados(t)[0];
  const afNome = af ? af.nome : ((nome.match(/para\s+(.+?)\s*$/i) || [])[1] || '').trim();
  const por = desc.match(/Solicitado por:\s*\**\s*([^\n*]+)/i);
  return {
    id: t.id, url: t.url, nome: nome, tipo: tipo ? tipo[1].toLowerCase().trim() : 'material', produto: produto ? produto[1] : null,
    afiliado: afNome || null, afiliado_url: af ? af.url : null, status: st(t), criado: num(t.date_created), solicitante: por ? por[1].trim() : null,
  };
}
