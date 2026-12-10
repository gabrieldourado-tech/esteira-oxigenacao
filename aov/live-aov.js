// Central AOV ao vivo: o robô fica ligado e relê o ClickUp a cada minuto.
// Cada rodada busca só o que mudou (a cada 15 min faz uma busca completa) e publica
// aov-data.json no branch "dados-aov", que o painel lê direto (sem esperar o GitHub Pages).
const fs = require('fs');
const { execSync } = require('child_process');
const { rodada } = require('./sync-aov.js');

const MIN = 60e3;
const DURACAO = Number(process.env.DURACAO_MIN || 340) * MIN; // o GitHub encerra jobs em 6h; o robô se religa
const FULL_CADA = 15 * MIN;
const OUT = process.env.AOV_OUT || '/tmp/aov-data.json';
const sh = (c) => execSync(c, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] }).trim();
const horaFortaleza = () => Number(new Intl.DateTimeFormat('en-US', { timeZone: 'America/Fortaleza', hour: 'numeric', hourCycle: 'h23' }).format(new Date()));
const noHorario = () => horaFortaleza() >= 6; // das 6h à meia-noite (Fortaleza)

// Além do aov-data.json, cada rodada grava uma cópia com o minuto no nome (m-AAAAMMDDhhmm.json):
// um endereço novo a cada minuto não fica preso no cache do GitHub.
const MANTER = 10;
const historico = [];
const chaveMinuto = (ms) => new Date(ms).toISOString().slice(0, 16).replace(/[-:T]/g, '');
function publica() {
  const blob = sh(`git hash-object -w ${OUT}`);
  historico.push({ nome: `m-${chaveMinuto(Date.now())}.json`, blob });
  while (historico.length > MANTER) historico.shift();
  const linhas = [`100644 blob ${blob}\taov-data.json`, ...historico.map((h) => `100644 blob ${h.blob}\t${h.nome}`)];
  const unicas = [...new Map(linhas.map((l) => [l.split('\t')[1], l])).values()].join('\n');
  const tree = sh(`printf '${unicas}\n' | git mktree`);
  const commit = sh(`git -c user.name=esteira-bot -c user.email=esteira-bot@users.noreply.github.com commit-tree ${tree} -m "Central AOV ao vivo"`);
  sh(`git push -q -f origin ${commit}:refs/heads/dados-aov`);
}

// Se o turno começar de madrugada, o robô espera até as 6h em vez de sair
// (o agendamento do GitHub é instável de manhã e às vezes não religa o robô).
const msAte6 = () => { const a = new Date(); const alvo = new Date(a); alvo.setUTCHours(9, 0, 0, 0); if (alvo <= a) alvo.setUTCDate(alvo.getUTCDate() + 1); return alvo - a; };

(async () => {
  if (!process.env.CLICKUP_TOKEN) throw new Error('Falta CLICKUP_TOKEN');
  const T0 = Date.now(); // o limite do turno conta desde o início do job, inclusive a espera
  if (!noHorario()) {
    const espera = Math.min(msAte6(), DURACAO - 5 * MIN);
    console.log(`Fora do horário: esperando ${Math.round(espera / MIN)} min até as 6h.`);
    await new Promise((r) => setTimeout(r, espera));
    if (!noHorario()) { console.log('Ainda antes das 6h: o próximo turno continua esperando.'); return; }
  }
  const inicio = Date.now(); const estado = {};
  let ultimaFull = 0, ultimaBusca = 0, falhas = 0, rodadas = 0;
  do {
    const t = Date.now();
    try {
      const full = !estado.tasks || t - ultimaFull > FULL_CADA;
      const r = await rodada(estado, { incremental: !full, desde: ultimaBusca - 2 * MIN });
      ultimaBusca = r.inicio; if (full) ultimaFull = t;
      fs.writeFileSync(OUT, JSON.stringify(r.dados));
      publica();
      falhas = 0; rodadas++;
    } catch (e) {
      console.log('Falha na rodada:', e.message);
      if (++falhas >= 5) throw e;
    }
    const espera = MIN - (Date.now() - t);
    if (espera > 0) await new Promise((r) => setTimeout(r, espera));
  } while (Date.now() - T0 < DURACAO && noHorario());
  console.log(`Fim do turno do robô da Central AOV: ${rodadas} rodadas.`);
})().catch((e) => { console.error(e.stack || e.message); process.exit(1); });
