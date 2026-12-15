Você é o Claude do dev do Affiliate Center (affiliatecenter.replit.app, backend no Supabase). Implemente UM acesso SOMENTE LEITURA para o "Espelho das Esteiras", o painel da GEX que confere ClickUp × Affiliate Center. Faça tudo, teste e devolva a resposta no formato do final, de uma vez só.

## Regras
1. SOMENTE LEITURA. Só SELECT. Não altere tabelas, colunas, dados, políticas RLS existentes nem nenhuma tela. Só adicione código novo.
2. Autenticação por header `Authorization: Bearer <ESPELHO_READ_KEY>`. Gere uma chave aleatória (hex, 48+ caracteres) e guarde nos Secrets do Replit como `ESPELHO_READ_KEY`. Sem a chave ou com chave errada → 401. A consulta roda no servidor; nunca exponha a service_role.
3. Quem chama é um robô no GitHub Actions a cada 5 minutos (servidor → servidor, sem CORS). Responder em menos de 3 s, com gzip.
4. Publique (deploy) no mesmo domínio: https://affiliatecenter.replit.app

## Endpoints

### GET /api/espelho/health
`{"ok": true, "agora": "<ISO 8601>"}`

### GET /api/espelho/materiais?pagina=0
TODOS os materiais (todos os tipos e status, inclusive Arquivado e Ofertas de Produção), 500 por página:
```json
{ "gerado_em": "<ISO>", "total": 1015, "pagina": 0, "proxima_pagina": 1, "itens": [ { } ] }
```
`proxima_pagina` = null na última página. Cada item com EXATAMENTE estes campos (sem valor = null; lista vazia = []):

| campo | tipo | o que é |
|---|---|---|
| id | string | id do material (ex.: "of_oyh6jk8n", "at_atno1nw0d") |
| url | string | https://affiliatecenter.replit.app/materials?material=<id> |
| tipo | "lead" \| "microlead" \| "pack" \| "presell" \| "backredirect" \| "oferta_producao" | tipo do material |
| categoria | "leads_microleads" \| "ads" \| "presells" \| "troca_de_pote" \| "back_redirects" \| "ofertas_producao" | a aba em que ele aparece em /materials |
| close | number \| null | o "Close N" do material (ex.: 2) |
| nutricao | boolean | true se entra no filtro "Origem: Nutrição" do dashboard (mesmíssima regra) |
| origem | string \| null | campo Origem como está no banco |
| track_id | string \| null | "Cód. Tracking" exatamente como cadastrado (MT473-EHB-TL-VSL1-L5-CL1, PS02-ML-BD, BRnn-…). Para pack, o código do pack se existir |
| pack_numero | number \| null | número do pack (107 em "[PACK107]"); null se não for pack ou for "[OLDnnn]" |
| nome | string | nome do material |
| status | string | status exato ("Em produção", "Disponível", "Enviado", "Em teste", "Validado", "Controle", "Arquivado"…) |
| produto | string \| null | nome do produto |
| nicho | string \| null | |
| abreviacao | string \| null | ex.: "TL", "GT" |
| copy | [{nome, email}] | email null se não houver |
| editores | [{nome, email}] | email null se não houver |
| drive_url | string \| null | link "VSL (Drive)" / arquivo principal |
| pasta_drive_url | string \| null | pasta do material ou do pack |
| pagina_url | string \| null | página de vendas |
| html_url | string \| null | |
| qtd_arquivos | number \| null | para pack: nº de ads na pasta ("Ads da pasta do Drive"); demais: null |
| afiliados | [{id, nome, status}] | TODOS os afiliados ligados ao material: quem recebeu, fila de envio e "quem vai receber" (em produção). status exato por afiliado: "A enviar", "Enviado", "Em teste", "Validado", "Não validou", "Não testou", "Arquivado" |
| clickup_task_id | string \| null | só o id da "Task no ClickUp" (link Abrir), ex.: "17tya517ebr" |
| previsao_entrega | "YYYY-MM-DD" \| null | |
| criado_em, atualizado_em, concluido_em | ISO \| null | |

### GET /api/espelho/dicionario
Todos os valores que existem hoje no banco, para conferir nomenclatura:
`{"status_material": [], "status_afiliado": [], "tipos": [], "categorias": [], "closes": [], "nichos": [], "produtos": [{"nome", "abreviacao"}], "pessoas": [{"nome", "email", "papel"}], "origens": []}`

## Perguntas (responda olhando o código e o banco, sem supor)
1. Close: como o sistema marca que um material é Close (campo `close`? origem?). "Adaptação de Preço" também vira close ≥ 2?
2. Leva de Ads "Em produção" (ex.: "Leva de 20 Novos Ads [Sodatide]"): na entrega, o mesmo registro vira o PACK ou nasce um registro novo de PACK? O que acontece com o status da leva?
3. Mesma pergunta para leva de Presells ("Leva de 2 Novas Presells [Olicept]" segue "Em produção" enquanto PS01 e PS02 já estão "Enviado").
4. `clickup_task_id` aponta para a task mãe ou para a subtask de produção? Em quais tipos?
5. Packs "[OLDnnn]" e materiais sem Track ID: como identificar cada um?
6. Existe material com mais de um Track ID? O mesmo Track ID pode estar em dois materiais?
7. Regra exata do filtro "Origem: Nutrição".
8. O que significam "Em revisão", "Antigos", "Material GEX" e "No Painel".

## Teste antes de responder
- curl com chave (200) e sem chave (401).
- `total` igual ao "1.015 materiais" da tela /materials (ou explique a diferença).
- Conferir 3 materiais: of_oyh6jk8n (HoneyBreath MT473), at_atno1nw0d (PACK107), at_atl75jfiu (Leva de 20 Novos Ads [Sodatide]).

## Formato da resposta (copie e preencha; nada fora disto)
```
ESPELHO_CRM_URL=https://affiliatecenter.replit.app
ENDPOINT_OK=sim|não
TOTAL_ITENS=
HEALTH=
ITEM_of_oyh6jk8n=<json completo do item>
ITEM_at_atno1nw0d=<json completo do item>
ITEM_at_atl75jfiu=<json completo do item>
DICIONARIO=<json completo>
RESPOSTAS:
1.
2.
3.
4.
5.
6.
7.
8.
OBSERVACOES=<qualquer diferença em relação a este contrato>
```
A chave ESPELHO_READ_KEY NÃO vai nesta resposta: o dev envia separado para o Gabriel Dourado.
