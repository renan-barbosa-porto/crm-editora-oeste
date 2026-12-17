# COMERCIAL C.2.6 — Benchmarking de arquitetura leve e roteiro de validação

Data: 16/12/2026. **Estudo documental e pesquisa pública, sem implementação, merge, deploy, migrations, alteração de privilégios ou infraestrutura.** Base: C.2.5 HEAD 2b7f7afb3b19ba1536627b70c817c2e09f2b0c16.

## Questão de negócio

O Comercial é utilizado esporadicamente, com referência informada pelo gestor de mais de 250 propostas/ano. A proposta C.2.5 de até 512 MiB corresponde à **soma de limites de três processos** (PocketBase 256 MiB, BFF Node 192 MiB, proxy TLS privado 64 MiB), **não a consumo real medido do Comercial**. O teste local anterior de 229 MiB RSS agregado englobou componentes de homologação, incluindo Auth e PostgreSQL, e não prova a RAM exigida em operação normal.

Há apenas ~612 MiB de folga aritmética no pico histórico amostrado, antes de reservar 512 MiB; portanto a topologia não deve ser implantada sem medições reais. CPU e disco permanecem riscos compartilhados. Não excluir imagens n8n para ganhar espaço sem autorização e prova de segurança.

## Benchmark público — evidência e aprendizado

| Referência | Padrão encontrado | Aplicação ao nosso caso |
| --- | --- | --- |
| PocketBase oficial | SQLite integrado, API, JS hooks/rotas personalizadas, templates HTML; benchmark mostra desempenho semelhante de rotas JS e Go em concorrência baixa/média e sugere ajustes de conexões e `skipTotal` | Candidato a unificar banco+API em **um processo** e reduzir COUNTs; validar versão 0.36.0 e autenticação Supabase |
| EspoCRM | Aplicação PHP + MySQL/MariaDB/Postgres; tarefas recorrentes via cron | Funil e acompanhamento não exigem worker de IA permanente; cron periódico ou solicitação manual é suficiente |
| Twenty CRM | Stack oficial com servidor, worker, Postgres e Redis | Arquitetura desenhada para produto generalista; não replicar componentes sem necessidade de escala |
| Invoice Ninja | Aplicação PHP + banco; fila/cron configuráveis; workers de processamento opcionais em modelos de hospedagem | PDF e tarefas devem ser gerados sob demanda ou em fila persistente econômica, sem obrigar processo dedicado contínuo |

Fontes oficiais consultadas:
- https://pocketbase.io/docs/ (arquitetura, ressalva sobre aplicações críticas)
- https://pocketbase.io/docs/js-routing/
- https://pocketbase.io/docs/js-rendering-templates/
- https://github.com/pocketbase/benchmarks/blob/master/README.md
- https://docs.espocrm.com/administration/server-configuration/
- https://docs.espocrm.com/administration/jobs/
- https://github.com/twentyhq/twenty/blob/main/packages/twenty-docker/docker-compose.yml
- https://invoiceninja.github.io/docs/self-host/self-host-installation

Os exemplos públicos não fornecem **medidas diretamente comparáveis de RAM do nosso CRM**. Não extrapolar benchmarks de concorrência, hardware ou versões. A ressalva oficial PocketBase sobre uso em aplicações críticas requer política de atualização e backup.

## Alternativas de arquitetura (ainda não aprovadas)

**A. Atual C.2.5:** PocketBase isolado + BFF Node + proxy privado, soma de limites 512 MiB, três processos. Já possui contratos e testes. Vantagem: separação de segurança. Desvantagem: RAM operacional e gestão de processos.

**B. PocketBase Comercial integrado (primeiro candidato para medição):** PocketBase comercial isolado, com endpoints nativos Goja (ou extensão Go mínima se imprescindível) que validam token do Supabase via RPC `commercial_access_context` confiável, perfil, organização e escopo por requisição, sem duplicar autenticação. Expor **somente** rotas comerciais pelo gateway já existente e manter administração/coleções privadas inacessíveis a clientes. Não assumir que isso é seguro sem teste; validar indisponibilidade da RPC, revogação, autorização entre organizações, CORS, identidade técnica, logs e replay. O proxy TLS privado pode ser evitado **somente se** a topologia com gateway atual comprovar conexão segura/verificação TLS e ausência de bypass. Eliminar BFF remove uma barreira de segurança, portanto exige revisão independente e evidência equivalente. O JSVM do PocketBase não executa código Node diretamente: contratos e lógica precisarão de adaptação, não mera cópia.

**C. PocketBase + BFF mínimo em infraestrutura/gateway já existente:** manter a barreira BFF sob demanda onde tecnicamente possível, reaproveitando infraestrutura segura atual sem somar proxy exclusivo. Avaliar fria/inatividade, custo por requisição e latência. Se não houver execução já autorizada, não iniciar serviço externo ou criar novas dependências.

**D. Apenas Supabase:** alternativa estrutural que dispensaria PocketBase Comercial, mas contraria a arquitetura híbrida aprovada e exigiria mover catálogo/propostas/versões para Supabase operacional; não executar sem revisão explícita de escopo, custo, RLS e armazenamento. Manter como referência comparativa, não candidata imediata.

## Metas propostas para ensaio, NÃO medições

- Ocioso: investigar faixa 40–80 MiB RSS total do Comercial.
- Uso leve: investigar 60–120 MiB RSS total.
- Pico breve: meta inicial <=192 MiB RSS total sob geração simultânea de proposta simples.
- Verificar cgroup `memory.current`, RSS/PSS por processo, pico, CPU, I/O, p50/p95, inicialização e OOM; usar mesma máquina e mesmo conjunto de dados/fluxos para A/B/C. `RSS` somado pode contar memória compartilhada em duplicidade.
- Essas faixas são **metas aspiracionais** para permitir comparação, não garantia. Não forçar `memory.max` abaixo do pico real para cumprir a meta artificialmente.

## Plano de benchmark OFFLINE (próximo gate)

1. Criar scripts reproduzíveis em `commercial-core/bench/` na mesma PR #2, sem dependências permanentes, com dados sintéticos e contêiner/processo descartável. Não alterar SQL operacional.
2. Medir cenário A existente e cenário B candidato com payload, credenciais sintéticas, número de itens, volume e concorrência idênticos: ocioso após aquecimento; 1 usuário, 3 usuários e 5 usuários; criação catálogo; consulta paginada; proposta com 3/20 linhas; retomada idempotente; falha/timeout; autenticação e revogação.
3. Não incluir PDF em backend se o gerador não existir; medir separadamente renderização HTML e, futuramente, a ferramenta real que for homologada. Não assumir Chrome/Puppeteer sempre residente.
4. Validar regressões de segurança em B contra as 17+8 proteções da C.2.3/C.2.5, sobretudo isolamento na origem dos dados, JWT do Supabase, revogação por RPC, privilégios mínimos, acesso direto às coleções e administração PocketBase.
5. Comparar custos operacionais e caminhos de TLS (gateway existente vs proxy dedicado) sem criar rota ou alterar EasyPanel ativo.
6. Medir backup nativo PocketBase completo em volume descartável; manter backup externo operacional como gate separado.
7. Propor limites finais a partir de picos observados + margem, e não de estimativas arbitrárias. Se B perder isolamento ou exigir superfície pública indevida, preservar A ou investigar C.

## Decisão C.2.6

**GO apenas para prototipação e benchmarking offline comparativo. NO-GO para alteração de arquitetura aprovada, provisionamento, implantações, merges, acesso a dados reais ou publicação.** Uma eventual mudança de A para B/C requer aprovação explícita após revisão independente, resultados A/B e critérios de segurança cumpridos.

Prioridade de negócio preservada: orçamento no chat, catálogo flexível, PDF com cabeçalho/rodapé comum e acompanhamento de propostas enviadas, sem espera pelo POD.


## C.2.6.1 — Instrumentação iniciada (sem comparação conclusiva)

Adicionados `bench/measure.mjs` e `test/benchmark.test.mjs` à PR #2, com teste de segurança para **somente URL HTTP loopback**, requisições de leitura e relatório JSON de latência p50/p95 e RSS amostrado de **um PID**. O runner recusa respostas não-200 como evidência válida de performance do fluxo comercial. O CI existente inclui o teste por `commercial-core/test/*.test.mjs`.

Exemplo, **somente com ambiente sintético descartável já iniciado e JWT de teste**:

```bash
cd commercial-core
node bench/measure.mjs --url http://127.0.0.1:3999 --label baseline --pid 12345 --token JWT_SINTETICO --iterations 30 --parallel 1
```

O runner **não implanta nem inicia o servidor**, não executa escritas, não mede PDF e não cria identidades. `--pid` deve referenciar um processo local do cenário de teste; um único PID **não mede a RAM total** de PocketBase+BFF+proxy. Não inserir token real em linha de comando (argumentos podem ser observáveis em listagens de processos). O cenário final deverá usar identidades sintéticas e coletor apropriado de cgroup/process tree antes de alegar RAM total. As cifras deste arquivo são hipóteses de consumo e não resultados medidos.

**Estado de evidência:** há instrumento de medição e testes próprios, mas **NÃO existe nesta etapa** implementação validada da alternativa PocketBase integrada (B) nem medições A/B completas. Nenhum GO para mudança de arquitetura. Próximo passo: protótipo B apenas offline, revisão independente de autenticação e autorização, ensaios A/B com o mesmo workload e medição completa da árvore de processos.


## C.2.6.2 — Protótipo nativo read-only (revisão técnica, não homologação)

Criado `bench/pocketbase-candidate.pb.js`: rota Goja **experimental e somente GET** `/api/commercial-prototype/v1/categories`. A cada requisição exige JWT enviado no cabeçalho e consulta `commercial_access_context` pelo gateway Supabase autorizado; verifica papel `admin`/`comercial`, organização e paginação e consulta o PocketBase filtrando por `organization_id` (binding de filtro). Responde apenas com IDs e sem cache. Na falha de autoridade não acessa o banco. Não usa credenciais PocketBase na interface.

Adicionado `test/pocketbase-candidate.test.mjs`: teste em **mock do ambiente Goja** para bloqueio de token inválido, falha de autoridade, RLS conceitual do filtro por organização e limites de página; **não** comprova execução do hook no PocketBase 0.36.0 nem compatibilidade do JSVM. Não demonstra assinatura JWT, revogação em gateway real ou bloqueio de acesso direto à API nativa.

**Riscos e pontos de revisão obrigatória:**
1. A versão do PocketBase e o runtime Goja devem ser validados com instância descartável; a documentação pública consultada pode refletir uma versão posterior.
2. A resposta da RPC deve permanecer vinculada ao JWT real e ser verificada pelo gateway Supabase; testes adversariais de sessão e revogação continuam mandatórios.
3. Sem BFF a rota de domínio estaria no mesmo processo e origem das APIs nativas PocketBase. **Não publicar PocketBase diretamente**; provar proxy/gateway com rotas permitidas restritas, bloqueio de /api/collections, console e endpoints administrativos, sem bypass.
4. O modelo atual usa contas técnicas por organização. A variante B elimina essa camada interna e depende diretamente do filtro por organização no hook; antes de permitir gravação, exigir preservação equivalente dos controles de integridade e acesso sob concorrência.
5. Ainda faltam operações de criação/revisão, idempotência, PDF, itens e vínculo de conversa, testes integrais e **medidas comparativas de RSS total/cgroup**, latência com negócio válido e recuperação nativa.
6. A rota candidata **não está em pb_hooks** e não será carregada em instância ativa sem ação explícita.

**Decisão:** a alternativa B permanece **candidata incompleta**. O HEAD não recebe GO arquitetural ou operacional. A instrumentação de comparação existe, mas **não há benchmark A/B válido** nesta etapa. Continuar prototipação e integração isolada antes de decidir.


### Verificação adicional do runtime nativo

Adicionado `test/pocketbase-candidate-integration.test.mjs`, acionado no CI existente quando `PB_BINARY` está definido, para iniciar PocketBase 0.36.0 em diretório descartável e carregar o hook Goja candidato. Ele valida rota real e comportamento fail-closed: requisição anônima → 401; JWT sintético sem configuração de Supabase confiável → 503; POST na rota somente leitura → 404. Não usa dados/credenciais reais nem contata Supabase.

**Essa verificação não valida um fluxo de autorização bem-sucedido com RPC real** e não é benchmark de consumo. Até resultado de CI no HEAD, o novo teste está registrado como **pendente**.


### Correção de compatibilidade JSVM

O primeiro smoke test no PocketBase 0.36.0 falhou com HTTP 400 (33 testes: 32 PASS, 1 FAIL). Investigação identificou um problema de compatibilidade do hook: o PocketBase serializa **cada handler em seu próprio contexto Goja**, sem acesso a funções auxiliares declaradas no escopo externo. Helpers de autenticação foram movidos **para dentro** do callback da rota em `bench/pocketbase-candidate.pb.js` (commit `52b74781`). Fonte: https://pocketbase.io/docs/js-overview/#handlers-scope. A correção não altera permissões nem requisitos. **Exigir novo CI verde** antes de considerar o smoke test validado.


### Resultado efetivo da validação em CI

Após mover os helpers para o contexto correto do handler, a execução [49955939598](https://github.com/renan-barbosa-porto/crm-editora-oeste/actions/runs/49955939598) concluiu com **33/33 testes aprovados**, incluindo a carga da rota Goja em PocketBase 0.36.0, rejeição de acesso anônimo, falha fechada por ausência da autoridade Supabase e ausência de rota POST. A execução posterior [49955960926](https://github.com/renan-barbosa-porto/crm-editora-oeste/actions/runs/49955960926) também concluiu **PASS**, após a atualização documental.

Essa evidência **não equivale** a testes de autorização positiva contra Supabase real ou medição comparativa de memória A/B. Permanecem NO-GO a troca do BFF, qualquer exposição de endpoints nativos, deploy e merge.


## C.2.6.3 — Primeira comparação A/B funcional em CI, somente leitura

[Execução 49956747171](https://github.com/renan-barbosa-porto/crm-editora-oeste/actions/runs/49956747171) — **36/36 testes PASS**. Ensaio em runner Ubuntu com PocketBase 0.36.0 real, SQLite temporário, catálogo sintético e autoridade HTTPS sintética; ver `test/pocketbase-candidate-authority.test.mjs`. As duas alternativas consultaram a mesma categoria, com autorização sintética positiva e revogação verificada na consulta posterior.

**Resultado bruto, 30 GETs por cenário, após uma chamada de aquecimento, p95 em ms e vazão observada em req/s:**

| Requisições concorrentes | A: BFF p50/p95 | B: Goja p50/p95 | A req/s | B req/s | PocketBase RSS A/B (MiB) |
| --- | --- | --- | --- | --- | --- |
| 1 | 2,32 / 5,31 | 1,29 / 3,12 | 362,73 | 682,29 | 41,14 / 40,90 |
| 3 | 4,90 / 13,22 | 2,45 / 7,20 | 420,15 | 790,54 | 42,06 / 42,37 |
| 5 | 6,93 / 9,93 | 6,06 / 11,80 | 611,56 | 532,01 | 42,43 / 42,94 |

RSS do processo Node **que também executava o harness**: ~80,59 a 94,46 MiB nas amostras; não medir como BFF isolado. O coletor de árvore de processos `bench/process-metrics.mjs`, com testes, foi implementado para futura medição justa de A versus B, mas não foi usado para produzir um consumo total equivalente neste ensaio.

### Limites de interpretação / critérios de decisão

- Teste microfuncional **somente de lista de categorias**; não compara gravações, orçamentos, revisões, valores, PDF, anexos ou fluxo do WhatsApp.
- A percorre domínio/HTTP/BFF Node e PocketBase autenticado; B executa hook no PocketBase. Resultados diferem em campos de resposta (A metadados, B somente IDs); **paridade do payload não comprovada**.
- RPC HTTPS **sintética**, não Auth/RLS Supabase operacional; transporte e topologia EasyPanel/TLS externo não medidos. A autenticação do testador não deve ser extrapolada para segurança real.
- Runner compartilhado, uma rodada de 30 operações por carga, sem estabilização estatística; variação e ruído podem inverter p95, como no cenário de 5 requisições. Não usar esses valores para SLA, capacidade ou sizing.
- Leitura de RSS PocketBase ~41–43 MiB em ambos os cenários **não comprova** a RAM total de nenhuma arquitetura. O Node não foi medido como serviço independente e o proxy não estava incluído.
- A e B não são arquiteturas funcionalmente equivalentes. **Não há evidência suficiente para remover o BFF**, alterar limites de memória ou aprovar implantação. O resultado apenas justifica continuar o protótipo e o experimento.

**Próximo gate:** prototipar escrita/revisão/idempotência com contratos equivalentes; verificar autenticação Supabase por JWT real e políticas RLS; proteger rota administrativa/coleções nativas no gateway; executar comparação isolando processos A e B com mesmo payload e árvore de memória/cgroup incluindo TLS, PDF e recursos sob carga; repetir mais de uma execução e coletar dispersão.

**Decisão C.2.6.3:** GO para continuação offline e revisão técnica; **NO-GO para alteração arquitetural, integração operacional, merge, deploy ou migrations ativas**. Nenhuma capacidade pode ser atribuída à VPS a partir deste runner.


## C.2.6.4 — Medição com BFF em processo independente

[CI 49957915291](https://github.com/renan-barbosa-porto/crm-editora-oeste/actions/runs/49957915291) — **36/36 PASS**. Foi criado `bench/bff-child.mjs` com BFF Node em processo filho separado, na mesma instância descartável PocketBase 0.36.0; o processo BFF é **encerrado antes de executar o cenário B-Goja**. Isso elimina o principal viés de RAM da primeira comparação, mas não transforma RSS amostrado em sizing operacional.

30 consultas GET/cenário, autoridade HTTPS sintética, sem PDF, TLS externo, criação de orçamentos ou interfaces:

| Concorrência | A PocketBase RSS | A BFF Node RSS | A soma RSS* | B PocketBase RSS (BFF desligado) | A p95 | B p95 |
|---|---:|---:|---:|---:|---:|---:|
| 1 | 38,30 MiB | 70,84 MiB | 109,14 MiB | 41,50 MiB | 10,89 ms | 2,92 ms |
| 3 | 40,55 MiB | 73,50 MiB | 114,05 MiB | 41,70 MiB | 8,80 ms | 5,34 ms |
| 5 | 41,19 MiB | 75,69 MiB | 116,88 MiB | 42,64 MiB | 10,77 ms | 20,58 ms |

*Soma de RSS de processos isolados; páginas compartilhadas podem ser contadas duas vezes. As amostras foram coletadas ao término de cada carga, não representam pico sustentado nem contabilizam memória do gateway, autoridade sintética, harness ou outros componentes.*

**Leitura:** no recorte somente leitura, manter Node BFF envolve ~71–76 MiB de RSS adicional no runner; o protótipo Goja permaneceu ~42 MiB PB sozinho. Isso **não comprova economia equivalente na solução comercial completa**. B ainda não possui contratos de criação, preços/revisões, idempotência, vínculo de conversa, paridade de payload, PDF, política de gateway nem autorização positiva em Supabase real. Com 5 concorrentes, p95 do Goja ficou maior que no BFF; variabilidade e tamanho do ensaio exigem repetição.

O script `bench/process-metrics.mjs` e seu teste já permitem somar a árvore de processos, mas os números acima são RSS de cada PID. O próximo comparativo completo deve medir cgroup/PSS, múltiplas execuções e todas as operações autorizadas.

**Decisão:** **GO para continuação offline e revisão independente do protótipo; NO-GO para remover o BFF, reduzir limites oficiais, merge, deploy, migration ativa ou operação.** Não usar essas medidas para reservar recursos na VPS sem ensaio com topologia real.


## C.2.6.5 — Primeira escrita experimental com permissões e idempotência

Implementada **somente no protótipo offline** `bench/pocketbase-candidate.pb.js` a rota `POST /api/commercial-prototype/v1/categories`, restrita a perfis **admin** confirmados pela autoridade HTTPS sintética por requisição. Aceita apenas `{name}` e `Idempotency-Key` de teste. Cria categoria comercial no PocketBase 0.36.0 com `organization_id` derivado da autoridade, não do corpo. Usa índice único de `(organization_id,request_key)`, fingerprint SHA-256 de ator e entrada, leitura da chave após conflito concorrente e 409 para reuso divergente. Sem superusuário fornecido por cliente. Não há rota POST para quotes, revisions ou chat.

**Provas de integração descartável:** administrador cria categoria; vendedor sem papel admin recebe 403; repetição com mesma chave retorna o mesmo ID; conteúdo alterado sob a mesma chave resulta em 409; cinco escritas concorrentes com mesma chave produzem um único ID; entrada vazia é rejeitada; revogação impede nova leitura e escrita. [CI 49960611810](https://github.com/renan-barbosa-porto/crm-editora-oeste/actions/runs/49960611810), **36/36 PASS**. Os testes antigos que supunham ausência de qualquer POST foram ajustados para exigir negação de POST anônimo, preservando a proteção.

**Limitações cruciais:** este primeiro POST atende somente o subconjunto `categories.name`, não `parentId`, não cobre o catálogo integral, nem propostas, revisões, cálculo de preços, PDF, isolamento por instância WhatsApp, vínculo de conversa ou idempotência entre oportunidade e orçamento. A API nativa PocketBase continua potencialmente exposta caso o gateway não filtre rotas: **não publicar essa variante nem conectá-la ao Supabase ativo**. A autoridade HTTPS utilizada em integração é sintética; ainda falta teste com Auth e RPC reais e revisão independente de segurança. A ordenação de campos, semântica de erros e representação de payload entre A e B exigem testes de equivalência antes de substituição.

**Decisão:** GO para desenvolvimento e revisão offline do protótipo. **NO-GO para remover BFF, alterar limites operacionais, merge, deploy, migration ou ativação comercial.** Nenhum sistema ativo foi alterado.
