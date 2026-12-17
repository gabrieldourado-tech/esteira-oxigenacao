# Espelho das Esteiras

Conferência **ClickUp × Affiliate Center (CRM)** das esteiras de Nutrição, para a call de sexta.
Embutido no ClickUp (espaço Afiliados → pasta Esteiras → visualização "🪞 Espelho das Esteiras").

**Somente leitura**: só GET no ClickUp e no CRM. O teste `engine.test.mjs` quebra o robô se aparecer POST/PUT/PATCH/DELETE.

## Como funciona
- `.github/workflows/esteiras-ao-vivo.yml` liga o robô `live.mjs` das 6h à meia-noite (Fortaleza).
- A cada 5 min ele lê ClickUp (`sync.mjs`, devagar: 30 req/min, porque o token é o mesmo da Torre/AOV/Funnel Ops) e o CRM,
  roda a conferência (`engine.mjs`) e publica os dados **criptografados** no branch `dados-esteiras`.
- `app.html` baixa os dados e descriptografa no navegador com a chave do link (`#k=...`). Sem a chave, não mostra nada.

## Segredos e variáveis (Settings → Secrets and variables → Actions)
| Tipo | Nome | Para quê |
|---|---|---|
| Secret | `CLICKUP_TOKEN` | Já existe (o mesmo dos outros painéis). Trocar por usuário dedicado só-leitura quando ele existir |
| Secret | `ESTEIRAS_DATA_KEY` | Chave da criptografia (hex). A mesma vai no link do ClickUp |
| Variable | `ESTEIRAS_CRM_MODE` | `mock` (padrão) até o dev liberar; depois `http` |
| Variable | `ESTEIRAS_CRM_URL` | `https://affiliatecenter.replit.app` |
| Secret | `ESTEIRAS_CRM_API_KEY` | Chave só-leitura do dev |

## Trocar o CRM de exemplo pelo real
Quando o dev liberar o endpoint: `ESTEIRAS_CRM_MODE=http`, preencher URL e chave, rodar o workflow. O selo amarelo "CRM = DADOS DE EXEMPLO" some.

### Contrato de leitura
O pedido completo ao dev (endpoint `/api/espelho/materiais`, campos e perguntas) está em `PROMPT-DEV.md`. O conector que lê esse formato é `crm.mjs` (`fromApi`).

## Regras que o painel aplica
- **Casamento:** Tracking ID (campo pode ter vários, separados por vírgula) → senão `clickup_task_id` do CRM → senão "sem par". Ads: pelo número do `[PACKnnn]` no título.
- PACK em vários cards = 1 material (pack dividido entre editores). Track ID repetido = 1 material.
- **Em produção (ClickUp):** demanda mãe em pendente, fazendo, ajuste ou revisão, classificada pelo título. Lead e Microlead contam N; leva de Ads e leva de Presell contam 1 (igual ao CRM).
- **Equivalência:** demanda aberta = CRM Em produção · "materiais prontos" = Disponível com afiliado em "A enviar" (ou material já Enviado/Em teste/Validado com algum afiliado ainda em "A enviar": conta como "aguardando envio da CX", não como erro) · "enviado pros afiliados" = Enviado/Em teste/Controle e nada em "A enviar" · Presell/BackRedirect devem estar enviados.
- **Checagem interna:** subtask aberta, sem filhas, sem responsável (Instituto Experience não conta), nas demandas. Subtasks copiadas dentro dos cards das esteiras são ignoradas.
- **Ignorados (cinza):** Lead/Microlead/Troca sem Tracking (legado), Ads sem PACK, Closes na esteira de Troca criados antes de 11/12/2026 18h, levas de Ads tipo "Variações".
- **Gravidade:** status errado > sem par > campo divergente.

Configuração em `src/config.mjs`. Nomes de pessoas, produtos, nichos e afiliados vêm da API.


## Rodar local
```
node --test esteiras/*.test.mjs
node esteiras/sync.mjs --demo --plain      # depois abra esteiras/app.html?plain=1 num servidor local
```
Configuração (IDs de listas e campos) em `config.mjs`. Nomes de pessoas, produtos, nichos e afiliados vêm da API.
