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


## Atualização C.2.25 — evidências consolidadas para revisão independente

Data: 17/12/2026. PR #2 permanece em rascunho. Código do ensaio integrado analisado: `346735579750df551ca4b721aaf2667d5ec813e5`; HEAD documental base: `4fd64f5e65178fb0c4a4944a38301a2edb648dd4`. O CI [50185247013 PASS](https://github.com/renan-barbosa-porto/crm-editora-oeste/actions/runs/50185247013) é reaproveitado sem repetição de testes.

### Material acrescentado ao pacote

- [C.2.24.1 — ensaio integrado Auth/RPC/RLS](COMERCIAL-C2.24-ENSAIO-INTEGRADO-REAL.md) e [C.2.25 — consolidação técnica e gates](COMERCIAL-C2.25-CONSOLIDACAO-TECNICA.md).
- C.2.20–C.2.22: cobertura progressiva do ingresso protegido para catálogo, conversas/contatos sintéticos, oportunidades, propostas, revisões/PDF, idempotência e revogação; conferir os testes existentes em `commercial-core/test/` nos commits da PR, sem repetir os 47 históricos.
- C.2.23–C.2.24: harness descartável GoTrue 2.199.0, PostgREST 14.18 e PostgreSQL 17.6, runner PocketBase 0.36.0 protegido, migrations apenas no Postgres descartável, duas organizações, grants/RLS/revogação, rotas nativas/admin bloqueadas, concorrência 1/5/10. A correção C.2.24 foi somente no cliente HTTP de teste/readiness. Relatório registra causa, CI, métricas e limites.
- VPS consultada somente por APIs autorizadas. Hostinger reporta 1 vCPU/4096 MiB/51200 MB; série mensal até 17/12 registra pico horário de RAM de 3.333.537.792 B e disco até 38.367.625.216 B; última leitura diária 36.581.390.336 B. Snapshots de containers são instantâneos. Isso não prova memória livre, espaço de filesystem, capacidade de pico ou causa do crescimento.
- EasyPanel/Traefik estão ativos, mas as ferramentas de leitura disponíveis não expõem routers, configuração efetiva, redes, portas/binds ou certificado/DNS do hostname Comercial. Não apresentar o teste isolado do Traefik como comprovação do gateway real.
- C.2.11 permanece inalterada: homologação inteiramente sintética e descartável dispensa backup externo periódico se a reconstrução e recuperação local forem reproduzíveis e ensaiadas; recuperação ainda pendente. Produção exige backup externo cifrado e restauração testada.

### Conclusão de independência e gates

A leitura atual da PR encontrou **zero reviews formais**. Nenhum revisor ou aprovação foi inventado. O responsável distinto deve analisar o SHA de código acima e registrar identidade, data, escopo/método, achados reproduzíveis/severidade e veredito explícito.

A série agregada da VPS mostra crescimento de disco sem atribuição por serviço; executar, por canal administrativo autorizado e sem mudanças, `df/free/vmstat`, leitura de I/O e uso por diretório/volume, além de inspeção read-only de configurações Traefik/EasyPanel, redes/ports/binds. Depois, comprovar DNS/TLS/origem, ausência de bypass, capacidade em janela representativa e isolamento do POD. Ensaio local de recuperação e autorização específica do gestor também são obrigatórios.

**Decisão C.2.25: GO para revisão independente e coleta read-only que falta. NO-GO para homologação, deploy, merge ou operação.** O relatório C.2.25 distingue resultados CI de condições ainda não comprovadas no destino. BFF de contingência e demais serviços permanecem inalterados.


## Atualização C.2.27 — diagnóstico administrativo e estado do encaminhamento

Data: 17/12/2026. HEAD documental de partida `bb23ac706cdcf5b1297825cfdc5993106295960f`; [relatório C.2.27](COMERCIAL-C2.27-DIAGNOSTICO-INFRAESTRUTURA.md). Reaproveitados C.2.25 e C.2.26, sem alterar código nem repetir testes.

- CI de recuperação [50191272650 PASS](https://github.com/renan-barbosa-porto/crm-editora-oeste/actions/runs/50191272650): backup/restore sintético SQLite, SHA-256, integridade e reconstrução limpa. O alcance limitado documentado em C.2.26 permanece.
- A VPS Hostinger 882039 tem métricas agregadas atuais; memória mensal atingiu ~3,10 GiB de 4 GiB. Disco aumentou ~13,02 GB no mês, porém causa, espaço real livre, swap, I/O e ocupação por serviço não foram retornados pelas APIs.
- O endpoint de leitura `vps_firewall_get` informa grupo `Editora-Oeste-Producao` ID 387977, `is_synced=false`, com regras declaradas TCP/22, 80 e 443 de qualquer origem. Isso não comprova regras efetivas; se SSH amplo estiver ativo, é risco elevado. Não foi alterado.
- EasyPanel/Traefik ativos. Endpoints restritos não revelaram config, routers, rede, portas/binds ou TLS. A tentativa read-only `vps_docker_list` retornou `INVALID_ARGUMENT`.
- PR segue sem reviews nem reviewers solicitados; as 18 mensagens da conversa foram todas do autor `renan-barbosa-porto`. Nenhum revisor distinto elegível foi identificado; não foi enviado pedido a pessoa desconhecida.

**Gates:** receber saída redigida e read-only de `df/free/swapon/vmstat/iostat`, `docker system df`, uso de diretórios/volumes/logs, portas/binds/redes, routers/TLS do Traefik e estado efetivo do firewall; identificar revisor autorizado distinto; avaliar picos/margem. A arquitetura de runner único segue candidata econômica, sem prova de capacidade/isolamento efetivo.

**Decisão:** GO somente para solicitar essas leituras e buscar revisor autorizado; NO-GO para pedir autorização de implantação/homologação. Não publicar serviços nem alterar VPS. C.2.11, BFF e serviços existentes preservados.


## Atualização C.2.28 — gestor único e revisão adversarial por IA

O gestor declarou ser o único responsável e não possuir revisor humano distinto. **Nenhuma revisão independente foi feita**; a PR continua sem reviews formais. O novo [registro C.2.28](COMERCIAL-C2.28-REVISAO-ADVERSARIAL-GOVERNANCA.md) documenta uma avaliação estática adversarial assistida por IA, com limites claros e achados específicos. Essa avaliação **não** deve ser considerada um `APPROVE` independente nem altera retroativamente os registros C.2.19–C.2.27.

Para evitar bloqueio indefinido de trabalho offline, propõe-se que o gestor possa futuramente aceitar explicitamente a falta de revisor **apenas para a homologação inteiramente sintética e segregada**, depois dos gates concretos de infraestrutura e recuperação, em uma autorização específica. Esta etapa C.2.28 não concede essa autorização. Para dados reais ou produção, será necessária decisão separada sobre auditoria externa, backup e aceitação de risco.

**Estado:** GO para continuidade documental/offline; NO-GO para HML, merge, deploy, migration operacional e produção.
