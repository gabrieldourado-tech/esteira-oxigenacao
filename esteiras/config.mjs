// Configuração fixa do Espelho das Esteiras (IDs do ClickUp da GEX).
// Nomes de pessoas, produtos, nichos e afiliados NÃO ficam aqui: vêm da API.

export const WORKSPACE_ID = '3076960';

// Esteiras: lista -> tipo base
export const ESTEIRAS = {
  '901329157823': 'ads',
  '901329213413': 'leadmicro', // separa em lead/microlead pela Segmentação ou pelo Track ID (-MLn-)
  '901329213562': 'troca',
  '1400720000008507': 'close',
  '1400720000008505': 'presell',
  '1400720000008506': 'backredirect',
};

// Demandas: lista -> squad
export const DEMANDAS = {
  '901329177364': 'S1',
  '901329177473': 'S2',
  '901329177474': 'S3',
  '901329176656': 'S4',
};

// Fora do escopo: nunca buscar nem mostrar
export const FORA_DO_ESCOPO = ['901329213480'];

export const FIELDS = {
  nomeMaterial: '01a3df6e-0eee-4b92-88c0-0d5c407446b4',
  tracking: 'e41cdd08-6562-40ba-a28f-b0b5697032ef',
  drive: '35501bc4-3e1b-468b-8976-0fe4ce59cf5a',
  html: 'c8c0a547-8c39-4e17-96a3-1983bff342c1',
  quantidade: '75cefdc4-9a26-4968-b689-73b308e5ea92',
  afiliados: '2b88a7ce-6cb2-4dc0-8e14-73bb3f5164bf',
  copywriter: 'b9ee9dec-d77a-4f93-8908-8ea23cea662d',
  cx: '21387878-96d8-4d13-8f6a-ee92f6a570f4',
  produto: '566f3dee-b212-4274-8c34-e21044d34445',
  nicho: '7dca7c7a-8b14-4020-ae6c-06af8c35a513',
  segmentacao: '7b4ffd6c-5484-4ecb-a389-1306c2b1cb60',
  squad: '1dab4f72-b030-461c-b159-d655de5ee16e',
};

// Status de demanda (task mãe) que contam como "Em produção" (decisão de 15/12/2026)
export const DEMANDA_EM_PRODUCAO = ['pendente', 'fazendo', 'ajuste', 'revisão'];

// Status das esteiras
export const ESTEIRA_PRONTO = 'materiais prontos';
export const ESTEIRA_ENVIADO = 'enviado pros afiliados';

// Usuário "placeholder" que não conta como responsável
export const INSTITUTO_EXPERIENCE_ID = 3139651;

// Closes antigos que ficaram na esteira de Troca de Pote: ignorados se criados antes disso
export const CLOSE_CUTOFF_MS = Date.parse('2026-12-11T18:00:00-03:00');

// Status do CRM -> estado normalizado
export const CRM_STATE = {
  'em produção': 'producao',
  'em producao': 'producao',
  'disponível': 'pronto',
  'disponivel': 'pronto',
  'enviado': 'enviado',
  'em teste': 'enviado',
  'controle': 'enviado',
  'validado': 'enviado',
  'nao testado': 'enviado',
  'nao validado': 'enviado',
  'arquivado': 'arquivado',
};

export const TIPOS = [
  { id: 'ads', label: 'Ads' },
  { id: 'lead', label: 'Lead' },
  { id: 'microlead', label: 'Microlead' },
  { id: 'troca', label: 'Troca de Pote' },
  { id: 'close', label: 'Close' },
  { id: 'presell', label: 'Presell' },
  { id: 'backredirect', label: 'BackRedirect' },
];

export const SEV = { STATUS: 3, SEM_PAR: 2, CAMPO: 1 };

// Nicho no ClickUp (dropdown "Nicho") -> nome usado no Affiliate Center. Só para comparar; nada é alterado.
export const NICHO_EQUIV = {
  'rejuvenation': 'skin',
  'fungus': 'fungi',
  'blood sugar': 'diabetes',
  'nerve pain': 'neuropathy',
  'ear health': 'tinnitus/hearing',
  'hearing': 'tinnitus/hearing',
  "men's health": 'male enhancement',
  'memory': 'memory loss',
  'joint': 'joint pain',
  'hair loss': 'hair loss',
};

// Afiliado com nomes diferentes no ClickUp e no Affiliate Center (só para comparar)
export const AFILIADO_EQUIV = {
  // Mesma tabela de equivalência do robô do Aff Center (decisões do Douradex, 17/12/2026).
  'grupo lds': 'lds',
  'douglas skaetta': 'lds',
  'nathan (p.a)': 'nathan',
  'nathan (pa)': 'nathan',
  'allan droppa': 'alex droppa',
  'grupo nexis': 'nexis - alex barbosa',
};

// Legado definido na conferência (15/12/2026): fica em "Legado e exceções", fora do confronto.
// Casa pelo Track ID/PACK exato ou pelo começo do código (ex.: "MT137" pega "MT137-NST-…").
export const LEGADO_MANUAL = ['PACK14', 'PACK35', 'MT137', 'MT470', 'OLV-OT-VSL1-L1'];
