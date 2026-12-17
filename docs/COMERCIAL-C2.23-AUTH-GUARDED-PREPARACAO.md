# COMERCIAL C.2.23 — Preparação de ensaio Auth/RPC/RLS real com runner protegido

Data: 17/12/2026. PR #2, continuação após C.2.22.

## Entrega técnica

Criado `commercial-core/integration/c223-guarded-real-auth.mjs` como **variante exclusivamente offline** do ensaio C.2.8, que já inicia GoTrue, PostgreSQL e PostgREST reais e descartáveis com identidades, sessões e dados sintéticos de duas organizações.

Adaptações pontuais:
- usar como `PB_BINARY` o runner PocketBase 0.36.0 **protegido** compilado da PR;
- configurar `COMMERCIAL_INGRESS_HOST=commercial.example.test` e `COMMERCIAL_INGRESS_ORIGINS=https://crm.example.test` somente no processo descartável;
- incluir cabeçalho Host exato nas requisições locais e validar readiness por `GET /api/commercial/v1/categories` sem token, que deve retornar 401;
- esperar 404 para console e API nativa, agora bloqueados no próprio runner;
- reaproveitar cenários reais de login, grant/revogação, isolamento organizacional, RLS, vínculo de conversa/contato e cadeia comercial com PDF;
- manter a autoridade HTTPS com certificado efêmero, diretórios temporários, cleanup e nenhuma credencial operacional.

O ensaio **não substitui nem altera** C.2.8 original. Não adiciona serviço persistente à VPS. Para rodar integralmente, dependem dos binários locais de teste PostgreSQL 17.6, GoTrue 2.199.0, PostgREST 14.18, módulo `pg` e runner protegido, preparados em ambiente descartável conforme o procedimento histórico. Nada disso é implantado pela presente etapa.

## Validação disponível nesta etapa

Incluída etapa `node --check integration/c223-guarded-real-auth.mjs` no workflow da PR. Essa verificação só demonstra sintaxe JavaScript. O fluxo completo real de GoTrue/PostgreSQL/PostgREST + **runner protegido** ainda **não foi executado** nesta etapa; portanto, não afirmar aprovação funcional nem homologação da autoridade segregada.

O ensaio C.2.8 anterior permanece como evidência independente **de fluxo histórico**, mas foi executado antes da integração final do guard; os testes C.2.22 continuam sendo mock HTTPS com runner protegido. A nova variante C.2.23 fecha **a preparação do ensaio combinado**, não sua execução.

## Próximo gate técnico

1. Revisão independente formal por pessoa distinta sobre HEAD de código (sem simular parecer).
2. Rodar a variante C.2.23 manualmente em runner descartável autorizado, com versões/digests fixos, recursos conhecidos e sem credenciais reais; registrar logs mínimos, resultado e cleanup.
3. Havendo divergência, corrigir apenas falhas comprovadas, executar testes focados e solicitar outra revisão se o código mudar.
4. Antes de futura HML: TLS/DNS/EasyPanel/Traefik reais, ausência de acesso direto/lateral ao PocketBase, capacidade, política de recuperação C.2.11 e autorização específica do gestor.

**GO para preparação offline e verificação de sintaxe; NO-GO para homologação segregada, merge, deploy ou produção.** Os 47 testes históricos não foram repetidos. BFF e sistemas paralelos preservados.

## CI confirmado

[Execução 50149666472](https://github.com/renan-barbosa-porto/crm-editora-oeste/actions/runs/50149666472): **PASS** no HEAD `4eb95fdad80242a17567ca3c43c46a56bf11a8bd`. Incluiu `node --check` para o novo harness C.2.23 e os testes Go, builds e testes Node focados anteriores. **Não incluiu a execução do harness C.2.23 com GoTrue/PostgreSQL/PostgREST reais**, que ainda precisa ocorrer de maneira isolada e autorizada. A aprovação do CI comprova sintaxe/ausência de regressão na suíte focada, não a homologação Auth/RPC/RLS.
