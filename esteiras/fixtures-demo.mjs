// Volume de demonstração (sintético, determinístico) para ver a tela sem token do ClickUp.
import { tasks as base } from './fixtures-tasks.mjs';

const PRODUTOS = [['MemoHoney', 'MMH', 'Memory'], ['Sodapeak', 'SPK', 'Weight Loss'], ['Olicept', 'OLC', 'Diabetes'], ['Gelagen', 'GLG', 'Skin'],
  ['HoneyBreath', 'EHB', 'Lung'], ['VapoCept', 'VPC', 'Lung'], ['Sugar Reset', 'SRT', 'Diabetes'], ['BreathiZen', 'BTZ', 'Lung']];
const EDITORES = [[118100676, 'Arlen Maciel'], [48986687, 'Vinícius Guedes'], [111935147, 'Rapha'], [118086227, 'Rafael Lana'], [111908115, 'Tailan Santos'], [118091413, 'Marcelo Borges'], [260591197, 'Lucas Araujo']];
const COPYS = [[102821166, 'Vinícius Rosendo'], [94125718, 'Ruan Titto'], [290659104, 'Eliel'], [78763278, 'Leonardo Kaplan']];
const AFS = ['Wahaha', 'Pareto', 'Aureon Global Media', 'Blue Ocean', 'Kappa Ads'];
const NOW = Date.parse('2026-12-14T12:00:00-03:00');

let seed = 7;
const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
const pick = (a) => a[Math.floor(rnd() * a.length)];
const user = ([id, name]) => ({ id, name, email: `${name.split(' ')[0].toLowerCase()}@exemplo.com` });

const gen = [];
for (let i = 0; i < 70; i++) {
  const [prod, code, nicho] = pick(PRODUTOS);
  const ml = rnd() < 0.5;
  const mt = 330 + i;
  const track = `MT${mt}-${code}-VT-VSL1-L${1 + (i % 9)}${ml ? `-ML${1 + (i % 5)}` : ''}-CL1`;
  gen.push({
    id: `g${i}`, listId: '901329213413', name: `${prod}: [Vick Trick] [${track}] [Pitch: 50:00]`, url: `https://app.clickup.com/t/g${i}`,
    parentId: null, status: rnd() < 0.75 ? 'enviado pros afiliados' : 'materiais prontos', statusType: 'open', dateCreated: NOW,
    assignees: [user(pick(EDITORES))],
    fields: { tracking: track, nomeMaterial: `${prod}: [Vick Trick] [${track}]`, segmentacao: [ml ? 'Microlead' : 'Lead'], produto: prod, nicho,
      copywriter: [user(pick(COPYS))], afiliados: [{ id: `a${i}`, name: `${pick(AFS)} <> Experience Group` }],
      drive: `https://drive.google.com/drive/folders/DRV${i}xxxxxxxxxxxx`, quantidade: 1 },
  });
}
for (let p = 60; p < 138; p++) {
  const [prod, , nicho] = pick(PRODUTOS);
  const cards = rnd() < 0.15 ? 2 : 1;
  for (let c = 0; c < cards; c++) {
    gen.push({
      id: `pk${p}-${c}`, listId: '901329157823', name: `[PACK${p}][${nicho}][Vick Trick][Dr. Gupta]`, url: `https://app.clickup.com/t/pk${p}-${c}`,
      parentId: null, status: p > 128 && rnd() < 0.6 ? 'materiais prontos' : 'enviado pros afiliados', statusType: 'open', dateCreated: NOW,
      assignees: [user(pick(EDITORES))],
      fields: { produto: prod, nicho, copywriter: [user(pick(COPYS))], quantidade: 20 + (p % 10), segmentacao: ['Criativos'],
        afiliados: [{ id: `ap${p}`, name: `${pick(AFS)} <> Experience Group` }], drive: `https://drive.google.com/drive/folders/PK${p}xxxxxxxxxxxx` },
    });
  }
}
for (let i = 0; i < 25; i++) {
  const [prod, code, nicho] = pick(PRODUTOS);
  const track = `MT${500 + i}-${code}-VT-VSL1-L1-CL${1 + (i % 2)}`;
  const close = i % 3 === 0;
  gen.push({
    id: `tr${i}`, listId: close ? '1400720000008507' : '901329213562', name: `${prod}: [Vick Trick] [${track}] [$49]`, url: `https://app.clickup.com/t/tr${i}`,
    parentId: null, status: rnd() < 0.6 ? 'enviado pros afiliados' : 'materiais prontos', statusType: 'open', dateCreated: NOW,
    assignees: [user(pick(EDITORES))],
    fields: { tracking: track, produto: prod, nicho, copywriter: [user(pick(COPYS))], segmentacao: [close ? 'Close' : 'Troca de Pote'],
      afiliados: [{ id: `at${i}`, name: `${pick(AFS)} <> Experience Group` }] },
  });
}

export const tasks = [...base, ...gen];
