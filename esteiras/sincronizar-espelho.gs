/* ---------------- Espelho das Esteiras: botão ↻ Sincronizar (SOMENTE LEITURA) ----------------
   O painel manda POST {acao:'espelho', pin, desde:<ms>} e recebe, na hora:
     - as tasks do ClickUp (esteiras + demandas) que mudaram desde <desde>;
     - todos os materiais do Affiliate Center (Nutrição), lidos pelo endpoint somente leitura do dev.
   O painel junta isso com a última leitura do robô e refaz a conferência no navegador.

   Propriedades do script (Configurações do projeto → Propriedades do script):
     CLICKUP_TOKEN     já existe (o mesmo do Funnel Ops / Torre)
     ESPELHO_CRM_KEY   chave somente leitura do Affiliate Center (ESPELHO_READ_KEY do dev)
     ESPELHO_PIN       código que o painel envia; sem ele o web app não devolve nada

   COMO INSTALAR neste web app:
   1) arquivo novo "espelho" com este bloco;
   2) no doPost, antes de "Ação desconhecida", a linha:  if (b.acao === 'espelho') return espelhoSincronizar(b);
   3) Implantar → Gerenciar implantações → lápis → Versão: Nova versão → Implantar (a URL continua a mesma). */

const ESPELHO = {
  listas: ['901329157823', '901329213413', '901329213562', '1400720000008507', '1400720000008505', '1400720000008506',
    '901329177364', '901329177473', '901329177474', '901329176656'],
  campos: ['01a3df6e-0eee-4b92-88c0-0d5c407446b4', 'e41cdd08-6562-40ba-a28f-b0b5697032ef', '35501bc4-3e1b-468b-8976-0fe4ce59cf5a',
    'c8c0a547-8c39-4e17-96a3-1983bff342c1', '75cefdc4-9a26-4968-b689-73b308e5ea92', '2b88a7ce-6cb2-4dc0-8e14-73bb3f5164bf',
    'b9ee9dec-d77a-4f93-8908-8ea23cea662d', '21387878-96d8-4d13-8f6a-ee92f6a570f4', '566f3dee-b212-4274-8c34-e21044d34445',
    '7dca7c7a-8b14-4020-ae6c-06af8c35a513', '7b4ffd6c-5484-4ecb-a389-1306c2b1cb60', '1dab4f72-b030-461c-b159-d655de5ee16e'],
  crm: 'https://affiliatecenter.replit.app/api/espelho/materiais',
};

function espelhoSincronizar(b) {
  const pinCerto = PROPS.getProperty('ESPELHO_PIN');
  if (!pinCerto || String(b.pin || '') !== pinCerto) return json({ ok: false, erro: 'Código do painel inválido.' });
  const token = PROPS.getProperty('CLICKUP_TOKEN');
  if (!token) return json({ ok: false, erro: 'Falta a propriedade CLICKUP_TOKEN no script.' });
  const agora = Date.now();
  let desde = Number(b.desde || 0);
  if (!desde || desde < agora - 6 * 3600e3) desde = agora - 6 * 3600e3;

  // 1) ClickUp: só o que mudou (1 pedido a cada 100 tasks)
  const listas = ESPELHO.listas.map(function (id) { return 'list_ids[]=' + id; }).join('&');
  const tasks = [];
  for (let p = 0; p < 10; p++) {
    const r = UrlFetchApp.fetch('https://api.clickup.com/api/v2/team/' + TEAM + '/task?subtasks=true&include_closed=true&date_updated_gt=' +
      Math.floor(desde) + '&' + listas + '&page=' + p, { headers: { Authorization: token }, muteHttpExceptions: true });
    if (r.getResponseCode() !== 200) return json({ ok: false, erro: 'ClickUp respondeu ' + r.getResponseCode() });
    const j = JSON.parse(r.getContentText());
    (j.tasks || []).forEach(function (t) { tasks.push(espelhoEnxuta(t)); });
    if (j.last_page || (j.tasks || []).length < 100) break;
  }

  // 2) Affiliate Center: todos os materiais de Nutrição
  let crm = null; let crmErro = null;
  const chave = PROPS.getProperty('ESPELHO_CRM_KEY');
  if (!chave) crmErro = 'Falta a propriedade ESPELHO_CRM_KEY no script.';
  else {
    try {
      crm = [];
      for (let pg = 0; pg < 20; pg++) {
        const r = UrlFetchApp.fetch(ESPELHO.crm + '?pagina=' + pg, { headers: { Authorization: 'Bearer ' + chave }, muteHttpExceptions: true });
        if (r.getResponseCode() !== 200) throw new Error('Affiliate Center respondeu ' + r.getResponseCode());
        const j = JSON.parse(r.getContentText());
        (j.itens || []).forEach(function (x) {
          if (x.nutricao === false || x.tipo === 'oferta' || x.tipo === 'oferta_producao') return;
          crm.push(x);
        });
        if (j.proxima_pagina === null || j.proxima_pagina === undefined) break;
        pg = Number(j.proxima_pagina) - 1;
      }
    } catch (e) { crm = null; crmErro = String(e.message || e).slice(0, 200); }
  }
  return json({ ok: true, agora: agora, desde: desde, tasks: tasks, crm: crm, crmErro: crmErro });
}

// Só o que o painel usa (sem as opções dos campos, que vêm do robô)
function espelhoEnxuta(t) {
  return {
    id: t.id, name: t.name, url: t.url, parent: t.parent || null,
    list: { id: t.list && t.list.id }, status: { status: t.status && t.status.status, type: t.status && t.status.type },
    date_created: t.date_created,
    assignees: (t.assignees || []).map(function (a) { return { id: a.id, username: a.username, email: a.email }; }),
    custom_fields: (t.custom_fields || []).filter(function (f) { return ESPELHO.campos.indexOf(f.id) >= 0; })
      .map(function (f) { return { id: f.id, type: f.type, value: f.value }; }),
  };
}
