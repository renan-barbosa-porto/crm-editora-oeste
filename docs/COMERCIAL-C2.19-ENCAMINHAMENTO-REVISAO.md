# COMERCIAL C.2.19 — Encaminhamento da revisão independente

Data: 17/12/2026. PR [#2](https://github.com/renan-barbosa-porto/crm-editora-oeste/pull/2) em rascunho; HEAD de referência `944a014a08505d8c55c790c51c8ff023cab73089`. Último código validado `79c816b78e4d9044aba9976f80e09aac8472a435`. [CI 50124272519](https://github.com/renan-barbosa-porto/crm-editora-oeste/actions/runs/50124272519) **PASS**, testes focados Node 6/6, Go e builds aprovados.

## Encaminhamento

A leitura da PR confirmou **zero revisões formais registradas**, sem responsável independente identificado. Não há parecer a aprovar nesta etapa. A documentação preliminar C.2.18 e os testes prévios são reaproveitados sem reexecução. Este documento é o **pacote de entrega ao revisor**, não um substituto de sua análise.

## Arquivos e evidências mínimas para o revisor

1. `commercial-core/pocketbase-runner/ingress_install.go` — ordenação do `OnServe`, invólucro HTTP, fail-closed, host, origem, CORS, corpo, concorrência e timeouts.
2. `commercial-core/pocketbase-runner/ingress_policy.go`, `ingress_contract.json`, `ingress_cases.json` — regras do contrato canônico, equivalência Go/Node e alvos HTTP brutos.
3. `commercial-core/goja/gateway-policy.mjs` — política Node de referência e correção C2.18-01; conferir que `Access-Control-Allow-Headers` deriva do JSON.
4. `commercial-core/goja/commercial-lib.js`, `commercial.pb.js`, `002_lock_native_api.js` — segurança da autenticação, sessão, papéis, isolamento de organização, vínculo com conversa/contato e acesso nativo.
5. `commercial-core/test/c217-guarded-runner.test.mjs`, `c217-ingress-contract.test.mjs` e testes históricos C.2.8/C.2.9/C.2.14 — separar cobertura funcional de testes sintéticos e limites ainda não comprovados.
6. Relatórios C.2.11 a C.2.18, especialmente [C.2.18](https://github.com/renan-barbosa-porto/crm-editora-oeste/blob/944a014a08505d8c55c790c51c8ff023cab73089/docs/COMERCIAL-C2.18-REVISAO-INDEPENDENTE.md), e CI acima.

## O que o revisor deve responder

- A proteção dentro do único runner PocketBase 0.36.0 realmente é aplicada antes de qualquer rota, inclusive rotas administrativas e requisições sem `Origin`, nas condições locais ensaiadas?
- O contrato e os testes Go/Node estão alinhados? Há regressões introduzidas pela C2.18-01?
- As regras nos hooks e no banco exigem sessão vigente, perfil autorizado e organização/conversa corretas; quais provas dependem ainda da futura autoridade HTTPS Auth/RPC/RLS segregada?
- Há problemas demonstrados com idempotência, criação/leitura de objetos, limites de corpo e concorrência, ou apenas riscos residuais não demonstrados?
- Existem testes focados adicionais indispensáveis antes da HML? Evitar repetir automaticamente os 47 históricos.
- O modelo de implantação sem porta pública e sem serviço proxy permanente é viável *condicionalmente* a prova de TLS, Traefik/EasyPanel, DNS e isolamento lateral?

## Formato exigido do parecer independente

Registrar na PR:
- identificador do revisor **distinto do implementador**;
- data, HEAD de código analisado, método e escopo;
- achados por severidade com evidência reproduzível e correção mínima;
- distinção entre resultado comprovado localmente e requisito operacional futuro;
- decisão explícita `APPROVE`, `REQUEST_CHANGES` ou `NO-GO`.

O revisor deve ser autorizado a acessar o repositório antes de receber material privado. Não atribuir nominalmente uma pessoa ou simular revisão sem sua ação real.

## Gates separados da futura HML

**Parecer independente favorável não autoriza implantação.** Ainda são necessários: autoridade Auth/RPC/RLS sintética acessível e segregada; configuração efetiva TLS/DNS/Traefik; isolamento de rede sem acesso lateral ou porta direta; capacidade da VPS; reconstrução/restauração local C.2.11; plano de rollback e aprovação expressa do gestor.

## Resultado desta etapa

**GO para entrega do pacote a um revisor independente autorizado. NO-GO para homologação, merge, deploy ou operação.**

Sem alterações de código, CI repetido, alterações operacionais, novas credenciais, serviços, migrations ou custos. BFF Node e trabalhos paralelos preservados.
