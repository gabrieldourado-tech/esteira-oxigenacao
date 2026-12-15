// Robô ao vivo do Espelho das Esteiras (mesmo padrão da Torre e da Central AOV).
// Fica ligado ~5h40 relendo ClickUp + CRM a cada 5 minutos, das 6h à meia-noite (Fortaleza),
// e publica os dados CRIPTOGRAFADOS no branch "dados-esteiras":
//   esteiras-data.json  +  m-AAAAMMDDhhmm.json (cópia com o minuto no nome, foge do cache do GitHub)
// O workflow religa o robô no fim de cada turno.

import { writeFileSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { gerar } from './sync.mjs';
import { encryptJson } from './crypto.mjs';

const MIN = 60e3;
const CADA = 5 * MIN;
const DURACAO = Number(process.env.DURACAO_MIN || 340) * MIN;
const RAMO = 'dados-esteiras';
const sh = (c) => execSync(c, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] }).trim();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const hora = () => Number(new Intl.DateTimeFormat('en-US', { timeZone: 'America/Fortaleza', hour: 'numeric', hourCycle: 'h23' }).format(new Date()));
const chaveMinuto = (d = new Date()) => d.toISOString().slice(0, 16).replace(/[-T:]/g, '');

function publicar(json) {
  const out = '/tmp/esteiras-data.json';
  writeFileSync(out, json);
  const blob = sh(`git hash-object -w ${out}`);
  const linhas = [`100644 blob ${blob}\testeiras-data.json`, `100644 blob ${blob}\tm-${chaveMinuto()}.json`];
  const tree = sh(`printf '${linhas.join('\\n')}\\n' | git mktree`);
  const commit = sh(`git -c user.name=esteira-bot -c user.email=esteira-bot@users.noreply.github.com commit-tree ${tree} -m "Espelho das Esteiras"`);
  sh(`git push -q -f origin ${commit}:refs/heads/${RAMO}`);
}

async function main() {
  if (!process.env.CLICKUP_TOKEN) throw new Error('Falta o segredo CLICKUP_TOKEN.');
  if (!process.env.DATA_KEY) throw new Error('Falta o segredo DATA_KEY.');
  const fim = Date.now() + DURACAO;
  let falhas = 0;
  while (Date.now() < fim) {
    if (hora() < 6) { console.log('Fora do horário (antes das 6h). Encerrando.'); return; }
    const inicio = Date.now();
    try {
      const dados = await gerar();
      publicar(JSON.stringify(await encryptJson(dados, process.env.DATA_KEY)));
      falhas = 0;
    } catch (e) {
      falhas++;
      console.error(`rodada falhou (${falhas}):`, e.message);
      if (falhas >= 6) throw e;
    }
    const resto = CADA - (Date.now() - inicio);
    if (Date.now() + resto >= fim) break;
    await sleep(Math.max(resto, 10e3));
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
