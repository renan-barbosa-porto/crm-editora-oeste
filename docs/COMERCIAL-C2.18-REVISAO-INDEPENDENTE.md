# COMERCIAL C.2.18 — Pacote de revisão independente

Data: 17/12/2026  
PR: [#2](https://github.com/renan-barbosa-porto/crm-editora-oeste/pull/2), aberta em rascunho  
SHA de código revisado: `79c816b78e4d9044aba9976f80e09aac8472a435`  
Revisor independente: **pendente, não identificado**  
Parecer deste registro: **preliminar, não constitui aprovação independente**

## Disponibilidade de revisão independente

A PR não contém submissões de review nem comentários de revisão registrados. Esta sessão não tem um responsável distinto do implementador identificado para emitir a aprovação exigida. A inspeção abaixo foi preparada para reduzir o esforço do revisor, mas não satisfaz esse critério.

## Escopo inspecionado

- Ciclo de inicialização do runner PocketBase Goja 0.36.0 e instalação do guard em `OnServe`.
- Contrato `ingress_contract.json`, parser Go e referência Node.
- Filtro de host, origem, rotas, métodos, preflight, tamanho do corpo, concorrência e timeouts.
- Fluxos Goja de autenticação, resolução de contatos e conversas, autorização por organização e tratamento de erros.
- Testes de contrato e integração descartável C.2.17.
- Princípios de segurança, simplicidade, baixo consumo e validação proporcional da Caixa.

## Evidências e avaliação preliminar

O runner registra `OnServe` antes de `app.Start()`. O hook valida as variáveis obrigatórias, remove o CORS padrão curinga, chama `e.Next()` para construir o handler final e envolve `e.Server.Handler` antes de servir requisições. O teste C.2.17 inicia o PocketBase real 0.36.0 com SQLite temporário e dados sintéticos. O código também está vinculado às fontes oficiais da versão em [core/events.go](https://github.com/pocketbase/pocketbase/blob/v0.36.0/core/events.go), [apis/serve.go](https://github.com/pocketbase/pocketbase/blob/v0.36.0/apis/serve.go) e [tools/router/router.go](https://github.com/pocketbase/pocketbase/blob/v0.36.0/tools/router/router.go).

Go incorpora o JSON via `go:embed`. Node carrega o mesmo arquivo e Go e Node percorrem os casos compartilhados. Os padrões atuais são simples e comuns aos dois motores de expressão regular. Na inspeção dos arquivos e casos do C.2.17, não encontrei divergência atual no resultado da matriz de rotas.

O guard verifica host exato, origem CORS configurada, método e caminho bruto antes do mux do PocketBase. Rejeita APIs nativas e administrativas, caminhos codificados ou com traversal, métodos não listados e preflights fora da allowlist. Limita corpo a 64 KiB, concorrência a 32 e define timeouts HTTP. O teste integrado cobre esses bloqueios, idempotência, operação comercial de categoria, leitura e resposta sintética de revogação.

Autenticação JWT, contexto da sessão, papéis, vínculo de organização e validação da conversa/contato permanecem implementados nos hooks Goja e na autoridade Supabase por RPC/RLS. O ensaio C.2.17 usou autoridade HTTPS sintética, que valida o fluxo do runner sem comprovar Auth/RPC/RLS operacional ou todas as combinações entre organização, papel, coleção e contato. A revisão independente deverá conferir esses limites junto com os testes históricos, sem presumir que o teste sintético os cobre. A requisição comercial exercitada pela integração HTTP protegida foi de categorias, com criação/listagem/idempotência. As rotas de itens, templates, oportunidades, propostas, revisões e PDF estão cobertas pelo contrato de ingresso e por evidências históricas, mas seus fluxos completos não foram reexecutados atrás deste guard nesta rodada.

## Achado corrigido

**C2.18-01 — Lista CORS repetida na referência Node.** O allowlist de cabeçalhos já vinha do contrato canônico, porém o valor de `Access-Control-Allow-Headers` era uma string separada. Os valores atuais coincidiam, então não foi observada divergência de resposta no contrato vigente. Essa duplicação permitiria drift em uma futura alteração do JSON.

A referência Node agora monta o valor de resposta a partir de `spec.headers`. O teste focado compara o cabeçalho produzido com a lista carregada do contrato. Correção iniciada em `fa4d3bc99dbc3f7e60d996a906f0efc02ffa811c`, teste em `79c816b78e4d9044aba9976f80e09aac8472a435`. A primeira execução falhou por escape incorreto de `\\d` introduzido nessa edição, detectado pelo teste existente de paginação. Corrigido em `79c816b78e4d9044aba9976f80e09aac8472a435`. A primeira tentativa anterior terminou em HTTP 504 ao baixar a release PocketBase. Reexecução de validação focada: [run 50124272519](https://github.com/renan-barbosa-porto/crm-editora-oeste/actions/runs/50124272519), resultado pendente. Sem alteração na política em Go ou no comportamento atual pretendido.

## Riscos e limites que permanecem

| Item | Estado | Consequência |
|---|---|---|
| Revisão por responsável distinto | Pendente | Sem parecer independente, não aprovar a próxima etapa de homologação |
| Auth, RPC, RLS e isolamento por organização em autoridade segregada | Não comprovados pelo ensaio C.2.17 | Executar somente em projeto de teste separado antes de homologação funcional |
| TLS de ingresso, EasyPanel/Traefik, DNS e ausência de bypass de rede | Não testados no ambiente real | Não expor o runner |
| CPU e memória adicionais do guard | Não medidos separadamente | Não tratar os limites como capacidade operacional demonstrada |
| Fluxos funcionais de todas as rotas atrás do guard | Nesta rodada, a integração exercitou categorias; as demais rotas estão no contrato e em testes anteriores | Revisor deve comparar as rotas autorizadas com os hooks e recomendar apenas testes focados necessários |
| Rate limit por IP ou identidade | Não implementado no runner; requisito permanece no ingresso | Revisor deve confirmar controles compensatórios antes de qualquer acesso externo |
| Suíte histórica 47/47 | Preservada, não repetida | Reutilizar resultados anteriores, sem atribuí-los à correção C.2.18 |

Não foi identificado, nesta inspeção, um bypass reproduzível do guard ou uma regressão comercial. Essa conclusão é preliminar e limitada aos arquivos e ensaios listados.

## Roteiro para o revisor independente

1. Registrar nome/identificador do revisor, data, SHA analisado e parecer na PR.
2. Conferir o ciclo `OnServe` contra PocketBase 0.36.0 e verificar que o mux final está envolvido antes de aceitar tráfego.
3. Revisar normalização de caminho, query, host, origem, métodos, CORS e rotas administrativas, incluindo requests sem Origin e acesso interno.
4. Conferir os fluxos de autorização por organização, revogação, papéis e vínculo com conversa/contato, identificando o que depende de RPC/RLS.
5. Inspecionar o teste C.2.17 e os resultados anteriores, separando cobertura real, sintética e não coberta.
6. Classificar cada achado como vulnerabilidade demonstrada, incompatibilidade, risco residual ou melhoria opcional.

Arquivos centrais: `commercial-core/pocketbase-runner/ingress_install.go`, `ingress_policy.go`, `ingress_contract.json`, `ingress_cases.json`, `commercial-core/goja/gateway-policy.mjs`, `commercial-core/goja/commercial-lib.js`, `commercial-core/test/c217-guarded-runner.test.mjs` e `commercial-core/test/c217-ingress-contract.test.mjs`.

## Validação focada

A correção adicionou um teste Node que prova que a resposta CORS segue o contrato. O CI C.2.18 executa também o teste Go do contrato, builds protegido e histórico de teste, e a integração com PocketBase 0.36.0. CI [run 50124272519](https://github.com/renan-barbosa-porto/crm-editora-oeste/actions/runs/50124272519) concluiu com sucesso. Go tests, ambos os builds e a preparação/verificação de PocketBase 0.36.0 passaram. A suíte Node focada concluiu 6/6, incluindo integração real descartável C.2.17 e o novo teste C.2.18. Os 47 testes históricos não foram repetidos. Nenhum ambiente operacional, projeto Supabase, migration, serviço ou infraestrutura foi alterado.

## Decisão

**GO para encaminhar este pacote a um revisor técnico independente. NO-GO para iniciar a homologação segregada, merge, deploy ou operação até que a revisão seja registrada e os requisitos de gateway, rede, autoridade segregada e capacidade estejam comprovados.** A implantação continua dependente de autorização posterior do gestor. BFF e política C.2.11 permanecem preservados.
