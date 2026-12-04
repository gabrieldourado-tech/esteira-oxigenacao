/* ---------------- 4) Central AOV (painel do Kaplan): editar tasks pelo painel ----------------
   O painel manda POST {acao:'aov_editar', pin, id, mudancas:{status, prioridade, prazo, add, rem}}.
   Este bloco confere o código, confere se a task é da pasta Squad AOV ou de alguém do time AOV,
   e altera no ClickUp com o mesmo CLICKUP_TOKEN das propriedades do script.
   No histórico do ClickUp a alteração aparece no nome do dono do token.

   COMO INSTALAR no web app do Funnel Ops (infra/sincronizar-agora.gs):
   1) cole este bloco inteiro no fim do script;
   2) no doPost, logo depois da linha `const b = JSON.parse(...)`, adicione:
        if (b.acao === 'aov_editar') return aovEditar(b);
   3) Configurações do projeto → Propriedades do script → adicione AOV_PIN com o código do Kaplan;
   4) Implantar → Gerenciar implantações → lápis → Versão: Nova versão → Implantar (a URL continua a mesma). */
const AOV = {
  pasta: '901315115212',
  instituto: 3139651,
  // quem pode receber ou perder tasks pelo painel (mesma lista do aov/config.json)
  pessoas: [106140355, 75510797, 118130433, 82065766, 82100594, 78763278, 118125018, 112049379, 55110354, 284538214, 118091413],
};
const AOV_PRI = { urgent: 1, high: 2, normal: 3, low: 4 };

function aovEditar(b) {
  const certo = PROPS.getProperty('AOV_PIN');
  if (!certo) return json({ ok: false, erro: 'O código do painel ainda não foi definido (propriedade AOV_PIN).' });
  if (String(b.pin || '').trim() !== String(certo).trim()) return json({ ok: false, erro: 'Código incorreto.', pin: false });
  const id = String(b.id || '');
  if (!/^[a-z0-9]+$/i.test(id)) return json({ ok: false, erro: 'Task inválida.' });
  const token = PROPS.getProperty('CLICKUP_TOKEN');
  if (!token) return json({ ok: false, erro: 'Falta a propriedade CLICKUP_TOKEN no script.' });

  const antes = aovApi(token, 'get', '/task/' + id);
  const daPasta = antes.folder && String(antes.folder.id) === AOV.pasta;
  const doTime = (antes.assignees || []).some(function (u) { return AOV.pessoas.indexOf(u.id) >= 0; });
  if (!daPasta && !doTime) return json({ ok: false, erro: 'Essa task não é da Squad AOV nem de alguém do time.' });

  const m = b.mudancas || {};
  const corpo = {};
  if (typeof m.status === 'string' && m.status) corpo.status = m.status;
  if ('prioridade' in m) corpo.priority = m.prioridade == null ? null : Math.max(1, Math.min(4, Number(m.prioridade)));
  if ('prazo' in m) { corpo.due_date = m.prazo == null ? null : Number(m.prazo); corpo.due_date_time = false; }
  const add = (m.add || []).map(Number).filter(function (x) { return AOV.pessoas.indexOf(x) >= 0; });
  const rem = (m.rem || []).map(Number).filter(function (x) { return x !== AOV.instituto; });
  if (add.length || rem.length) corpo.assignees = { add: add, rem: rem };
  if (!Object.keys(corpo).length) return json({ ok: false, erro: 'Nada para alterar.' });

  const t = aovApi(token, 'put', '/task/' + id, corpo);
  return json({
    ok: true,
    task: {
      id: t.id,
      status: String((t.status && t.status.status) || '').toLowerCase(),
      cor: (t.status && t.status.color) || null,
      pri: t.priority ? AOV_PRI[t.priority.priority] || null : null,
      prazo: num(t.due_date),
      resp: (t.assignees || []).map(function (u) { return u.id; }).filter(function (x) { return x !== AOV.instituto; }),
      atualizado: num(t.date_updated),
    },
  });
}

function aovApi(token, metodo, caminho, corpo) {
  const op = { method: metodo, headers: { Authorization: token }, muteHttpExceptions: true };
  if (corpo) { op.contentType = 'application/json'; op.payload = JSON.stringify(corpo); }
  const r = UrlFetchApp.fetch('https://api.clickup.com/api/v2' + caminho, op);
  const code = r.getResponseCode();
  if (code === 404) throw new Error('Task não encontrada no ClickUp.');
  if (code >= 300) throw new Error('ClickUp ' + code + ': ' + r.getContentText().slice(0, 160));
  return JSON.parse(r.getContentText());
}
