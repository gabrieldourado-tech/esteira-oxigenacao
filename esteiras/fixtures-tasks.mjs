// Fixtures baseadas em tarefas reais vistas no ClickUp em 15/12/2026 (dados reduzidos).
const ADS = '901329157823';
const LEADMICRO = '901329213413';
const TROCA = '901329213562';
const PRESELL = '1400720000008505';
const S1 = '901329177364';
const S4 = '901329176656';

const ROSENDO = { id: 102821166, name: 'Vinícius Rosendo', email: 'viniciusrosendosilva@gmail.com' };
const TITTO = { id: 94125718, name: 'Ruan Titto', email: 'tittocopywriter@gmail.com' };
const ARLEN = { id: 118100676, name: 'Arlen Maciel', email: 'arlenmacieloficial@gmail.com' };
const GUEDES = { id: 48986687, name: 'Vinícius Guedes | Editor Afiliados', email: 'vinicguedes24@gmail.com' };
const RAPHA = { id: 111935147, name: 'Rapha | Editor Afiliados', email: 'raphaelscotton@gmail.com' };
const INSTITUTO = { id: 3139651, name: 'Instituto Experience', email: 'diretoria@institutoexperience.com.br' };

export const OLD = Date.parse('2026-12-01T12:00:00-03:00');
export const NEW = Date.parse('2026-12-14T12:00:00-03:00');

const t = (o) => ({
  url: `https://app.clickup.com/t/${o.id}`, parentId: null, statusType: 'open', dateCreated: NEW,
  assignees: [], ...o, fields: { segmentacao: [], afiliados: [], copywriter: [], ...(o.fields || {}) },
});

export const tasks = [
  // Demanda S4: 2 microleads, dois Track IDs no mesmo campo
  t({ id: 'D1', listId: S4, name: '📋 Criação de 02 Novas Microleads [MemoHoney][VSL10][L1][CL1]', status: 'fazendo', statusType: 'custom',
    assignees: [INSTITUTO],
    fields: { tracking: 'MT487-MMH-VT-VSL10-L1-ML1-CL1, MT488-MMH-VT-VSL10-L1-ML2-CL1',
      nomeMaterial: 'MemoHoney: [Vick Trick] [MT487-MMH-VT-VSL10-L1-ML1-CL1] [Pitch: XX:XX] | MemoHoney: [Vick Trick] [MT488-MMH-VT-VSL10-L1-ML2-CL1] [Pitch: XX:XX]', produto: 'MemoHoney', nicho: 'Memory', copywriter: [TITTO], segmentacao: ['Material Nutrição', 'Microlead'] } }),
  t({ id: 'D1a', parentId: 'D1', listId: S4, name: '🎬 Produção Da Microlead 1', status: 'pendente', statusType: 'custom', assignees: [INSTITUTO] }),
  t({ id: 'D1a1', parentId: 'D1a', listId: S4, name: '✍️ Produzir Copy', status: 'pendente', statusType: 'custom', assignees: [TITTO] }),
  t({ id: 'D1a2', parentId: 'D1a', listId: S4, name: '🎥 Editar Vídeos', status: 'não executar', statusType: 'open', assignees: [INSTITUTO] }), // erro: sem responsável real
  t({ id: 'D1a3', parentId: 'D1a', listId: S4, name: '📋 Subir no CRM', status: 'feito', statusType: 'closed', assignees: [] }), // fechada: ok

  // Demanda S1: Novo Close (o CRM registra como Lead "Close 2" e aponta a SUBTASK de produção)
  t({ id: 'DC', listId: S1, name: '🎬 Novo Close [NeuroZen][VSL1][L1][CL2]', status: 'pendente', statusType: 'custom', assignees: [INSTITUTO] }),
  t({ id: 'DCs', parentId: 'DC', listId: S1, name: '✍️ Produzir Copy', status: 'pendente', statusType: 'custom', assignees: [TITTO] }),

  // Demanda S1: Leva de 20 Ads (sem Tracking)
  t({ id: 'D2', listId: S1, name: '🔔 Leva de 20 Novos Ads [Sodatide] [Sem Famosos]', status: 'pendente', statusType: 'custom', assignees: [INSTITUTO] }),
  // Demanda S1 fora do escopo de material
  t({ id: 'D3', listId: S1, name: '📦 Criação Novo Produto [Zumbido] [Itamar Junior]', status: 'pendente', statusType: 'custom', assignees: [INSTITUTO] }),
  // Demanda em standby não conta
  t({ id: 'D4', listId: S1, name: '🔄 Troca de Pote [RIP] [Honey] [HoneyBoost]', status: 'standby', statusType: 'custom', assignees: [INSTITUTO] }),

  // Card Lead enviado, CRM Disponível -> divergência de status
  t({ id: 'C1', listId: LEADMICRO, name: 'HoneyBreath: [Toxic Plaques] [MT473-EHB-TL-VSL1-L5-CL1] [Pitch: 53:56]', status: 'enviado pros afiliados', statusType: 'closed',
    assignees: [ARLEN],
    fields: { tracking: 'MT473-EHB-TL-VSL1-L5-CL1', segmentacao: ['Lead'], produto: 'HoneyBreath', nicho: 'Lung', copywriter: [ROSENDO],
      drive: 'https://drive.google.com/file/d/1cfHtoWv8ox6_MSaXF8nk4GDiAi2pCXzO/view', quantidade: 1,
      afiliados: [{ id: '86ah6wgtg', name: 'Wahaha <> Experience Group' }] } }),
  // subtask copiada pelo ClickBot, aberta: deve ser IGNORADA
  t({ id: 'C1s', parentId: 'C1', listId: LEADMICRO, name: 'HoneyBreath: [Toxic Plaques] ...', status: 'materiais prontos', statusType: 'open', assignees: [] }),

  // PACK136 dividido em 3 cards (1 pack)
  t({ id: 'P1', listId: ADS, name: '[PACK136][Lungs][Toxic Plaques][Dr. Sanjay Gupta]', status: 'materiais prontos', assignees: [GUEDES],
    fields: { produto: 'HoneyBreath', nicho: 'Lung', copywriter: [{ id: 290659104, name: 'Eliel', email: 'eliel2002@outlook.pt' }], quantidade: 27,
      afiliados: [{ id: '86aghpung', name: 'Pareto <> Experience Group' }], drive: 'https://drive.google.com/drive/u/9/folders/1ut1dLv4YBYvta_L1pHjJRTuFR-FxsLqS' } }),
  t({ id: 'P2', listId: ADS, name: '[PACK136][Lungs][Toxic Plaques][Dr. Sanjay Gupta]', status: 'materiais prontos', assignees: [RAPHA] }),
  t({ id: 'P3', listId: ADS, name: '[PACK136][Lungs][Toxic Plaques][Dr. Sanjay Gupta]', status: 'materiais prontos', assignees: [ARLEN] }),

  // Ads sem PACK (legado)
  t({ id: 'H1', listId: ADS, name: 'HOOKS CANELA / VINHO', status: 'enviado pros afiliados', statusType: 'closed', assignees: [RAPHA] }),
  // Troca sem Tracking (legado)
  t({ id: 'L1', listId: TROCA, name: 'Gumitide: [Dr. Mark Hyman + Gummy] [6,3,2 potes] [$49]', status: 'materiais prontos', assignees: [ARLEN] }),
  // Close antigo na esteira de Troca (antes do corte)
  t({ id: 'L2', listId: TROCA, name: 'Sugar Control: [Biblical Drink] [MT486-SGC-BD-VSL1-L1-CL1]', status: 'materiais prontos', dateCreated: OLD,
    fields: { tracking: 'MT486-SGC-BD-VSL1-L1-CL1', segmentacao: ['Close'] } }),

  // Track ID repetido legítimo (2 cards)
  t({ id: 'R1', listId: LEADMICRO, name: 'Sugar Reset: [Biblical Drink] [MT413-SRT-BD-VSL1-L14-CL1] [$29]', status: 'enviado pros afiliados', statusType: 'closed',
    assignees: [ARLEN], fields: { tracking: 'MT413-SRT-BD-VSL1-L14-CL1', segmentacao: ['Lead'] } }),
  t({ id: 'R2', listId: LEADMICRO, name: 'Sugar Reset: [Biblical Drink] [MT413-SRT-BD-VSL1-L14-CL1]', status: 'enviado pros afiliados', statusType: 'closed',
    assignees: [ARLEN], fields: { tracking: 'MT413-SRT-BD-VSL1-L14-CL1', segmentacao: ['Lead'] } }),

  // Presell parado em "materiais prontos" = erro
  t({ id: 'PS1', listId: PRESELL, name: 'Leva de 2 Novas Presells [Olicept]', status: 'materiais prontos', assignees: [RAPHA],
    fields: { tracking: 'PS12-OLC-BD' } }),
];

export const crm = [
  { id: 'c1', type: 'Microlead', track_id: 'MT487-MMH-VT-VSL10-L1-ML1-CL1', status: 'Em produção', product: 'MemoHoney', copywriter: { name: 'Titto' } },
  { id: 'c2', type: 'Microlead', track_id: 'MT488-MMH-VT-VSL10-L1-ML2-CL1', status: 'Em produção', product: 'MMH', copywriter: { name: 'Titto' } },
  // a leva de 20 ads é UM item "Em produção" no CRM, ligado à demanda D2 pela task de origem
  { id: 'ad0', type: 'Ads/Pack', status: 'Em produção', clickup_task_id: 'D2' },
  { id: 'c3', type: 'Lead', track_id: 'MT473-EHB-TL-VSL1-L5-CL1', status: 'Disponível', product: 'HoneyBreath', niche: 'Lungs',
    copywriter: { name: 'Titto', email: 'tittocopywriter@gmail.com' },
    drive_url: 'https://drive.google.com/open?id=1cfHtoWv8ox6_MSaXF8nk4GDiAi2pCXzO', files_count: 1,
    affiliate_queue: [{ affiliate_name: 'Wahaha', status: 'A enviar' }] },
  { id: 'c4', type: 'Ads/Pack', track_id: 'P136', pack_number: 136, status: 'Disponível', product: 'HoneyBreath', niche: 'Lung', files_count: 27,
    editors: [{ name: 'Rapha' }], affiliate_queue: [{ affiliate_name: 'Pareto', status: 'A enviar' }] },
  { id: 'c5', type: 'Lead', track_id: 'MT413-SRT-BD-VSL1-L14-CL1', status: 'Controle', affiliate_queue: [{ affiliate_name: 'X', status: 'Enviado' }] },
  { id: 'c6', type: 'Close', track_id: 'MT999-ZZZ-CL1', status: 'Disponível', copywriter: { name: 'Allan Brandão' }, editors: [{ name: 'Matheus Aguiar' }] },
  { id: 'c7', type: 'Lead', track_id: 'MT479-NZN-VT-VSL1-L1-CL2', status: 'Em produção', clickup_task_id: 'DCs' },
  { id: 'c8', type: 'Lead', track_id: 'MT001-OLD', status: 'Arquivado' },
];
