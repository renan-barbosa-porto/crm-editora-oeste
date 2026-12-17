# COMERCIAL C.2.22 — Rascunho originado por conversa, offline

Data: 17/12/2026. Continuação exclusiva da PR #2 em rascunho.

## Objetivo e alteração

Foi ampliado somente o teste integrado `commercial-core/test/c217-guarded-runner.test.mjs`, aproveitando o PocketBase 0.36.0 descartável, o runner protegido e a autoridade HTTPS mock de C.2.21. Não houve modificação de hooks, runner, rotas, migrations nem infraestrutura.

Agora a rota `POST /api/commercial/v1/conversations/{conversationId}/quote-drafts` é exercitada atrás do guard para verificar:

- criação de oportunidade e proposta ligadas à conversa/contato sintéticos e leitura dos IDs retornados;
- idempotência ao repetir a requisição com a mesma chave, sem segundo rascunho;
- rejeição de conversa não autorizada;
- rejeição de chave de idempotência inválida;
- revogação imediata, proibindo nova gravação mesmo com chave anteriormente usada.

Não há envio de mensagem WhatsApp, ordem de serviço nem disparo operacional: o teste apenas cria registros no SQLite descartável. Qualquer resultado de execução deve ser verificado no CI antes de declarar aprovação.

## Limitações e gates

A autoridade de identidade segue sendo HTTPS **sintética**, não valida o conjunto real de políticas PostgreSQL Auth/RPC/RLS. TLS/DNS/Traefik do destino, isolamento de rede, recursos da VPS, recuperação C.2.11 e parecer de revisor independente distinto continuam pendentes. Os 47 testes históricos permanecem preservados sem reexecução desnecessária.

**GO para verificação offline; NO-GO para merge, deploy ou homologação operacional.** BFF mantido. Nenhuma credencial ou dado real utilizado.
