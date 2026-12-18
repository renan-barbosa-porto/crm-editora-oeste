# COMERCIAL C.2.20 — Ampliação focada do teste funcional atrás do guard

Data: 17/12/2026. PR #2, sequência da C.2.19. O pacote de revisão independente permanece pendente de revisor distinto; esta alteração **não constitui revisão independente**.

## Alteração limitada

Ampliado exclusivamente `commercial-core/test/c217-guarded-runner.test.mjs`, sem alterar código de produção, regras Goja, configuração de ingress ou infraestrutura. O teste existente já inicializa PocketBase 0.36.0 em SQLite descartável e autoridade HTTPS local sintética.

A ampliação verifica, **atrás do guard HTTP integrado**:
- leitura individual da categoria criada anteriormente;
- criação, leitura individual e listagem de **item** com preço fixo determinado no servidor;
- criação, leitura, listagem e repetição idempotente de **template**;
- rejeição da criação de proposta sem oportunidade válida;
- revogação de autorização bloqueando leituras subsequentes em categorias, itens e templates.

Todos os IDs e registros são sintéticos e apagados ao encerrar o ensaio. A alteração aproveita o fluxo existente e não cria outra instância permanente.

## Cobertura e limites

Continuam **sem cobertura funcional completa na presente rodada atrás do guard**: oportunidades com vínculo real de conversa/contato, propostas válidas, revisões, renderização PDF e rotas de conversas; essas dependem de fixtures de autoridade e vínculos sintéticos mais completos. Os testes anteriores de domínio e integração permanecem como evidência histórica, sem repetição neste trabalho.

A revisão independente (responsável distinto) continua obrigatória; idem Auth/RPC/RLS HTTPS segregados, TLS/DNS/Traefik no destino, isolamento de rede, capacidade operacional e aprovação específica do gestor. A política C.2.11 vale apenas para HML integralmente sintética e recuperável.

## Resultado

A execução de CI acionada pela mudança deve ser consultada e não presumida. **GO apenas para desenvolvimento/testes offline; NO-GO para merge, deploy, homologação ou operação.** Sem alteração da VPS, Supabase operacional, WhatsApp, POD, Financeiro, LEIA ou BFF.
