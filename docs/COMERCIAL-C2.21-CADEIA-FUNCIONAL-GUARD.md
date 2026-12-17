# COMERCIAL C.2.21 — Cadeia comercial sintética atrás do guard

Data: 17/12/2026. PR #2 em rascunho; sequência da C.2.20. Sem implantação, merge, migration em ambiente operacional ou alteração de serviço.

## Implementação de testes

Alterado **somente** `commercial-core/test/c217-guarded-runner.test.mjs`: a autoridade HTTPS local e descartável agora responde, com IDs e dados inteiramente sintéticos, às consultas de `conversations`, `user_instance_permissions` e `whatsapp_contacts` requeridas pelo fluxo de vínculo de conversa e contato. Não utiliza o Supabase real.

O teste da integração PocketBase Goja 0.36, no mesmo runner protegido, passa a cobrir:
1. criação de oportunidade vinculada à conversa e contato sintéticos e sua leitura/listagem;
2. criação de proposta vinculada à oportunidade autorizada e leitura;
3. criação de revisão com template e item de preço fixo, confirmando total de **R$ 24,68** para dois itens a R$ 12,34;
4. leitura e repetição idempotente da revisão;
5. geração de PDF pela rota protegida, verificando conteúdo e cabeçalho;
6. revogação da autoridade e negação das leituras das coleções e do PDF.

A C.2.20 já cobria categorias, itens e templates no mesmo teste; o teste de proposta inválida permanece.

## Limites explícitos

A autoridade utilizada é mock HTTPS sintética; **não comprova** as políticas PostgreSQL RLS, RPC nem Auth real num serviço de teste segregado. Também não comprova TLS/DNS/Traefik da VPS, isolamento lateral, capacidade ou revisão independente. A rota `conversations/.../quote-drafts` não foi incluída no novo fluxo; permanece para ensaio focado posterior se necessário. O PDF é validado em nível básico, não é aprovação visual/editorial.

CI focado da PR deve ser confirmado na revisão final do registro. Os 47 testes históricos não precisam ser repetidos por esta ampliação exclusiva de teste.

## Decisão

**GO somente para ensaios offline; NO-GO para merge, homologação e produção.** Revisor independente distinto permanece obrigatório, assim como os gates da C.2.19 e a política C.2.11. BFF e trabalhos paralelos preservados.
