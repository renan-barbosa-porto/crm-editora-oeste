# COMERCIAL C.2.2 — Autoridade de acesso

## Implementação candidata

O BFF consulta uma RPC com o JWT do usuário em cada requisição. O gateway valida a assinatura e a expiração. O BFF também confere emissor, audiência, sujeito, sessão e expiração. A RPC resolve a sessão atual, o estado do usuário e o vínculo organizacional. A resposta é vinculada ao sujeito e à sessão do token. Falhas negam acesso. Não há cache de autorização.

`supabase-candidate/authority.sql` é uma proposta para revisão em ambiente descartável. Não está em diretório de migrations ativo. Cria uma tabela privada de concessões por organização, usuário e papel, com revogação e expiração. A administração candidata usa a autorização de administrador existente e limita o alvo à organização. Não há concessões iniciais nem alterações em perfis existentes. A chave composta permite novos papéis mediante alteração explícita da restrição.

A consulta confere a existência da sessão, seu usuário e `not_after`, além de usuário excluído ou banido e perfil ativo. O Supabase remove as sessões afetadas pelo logout. Políticas de inatividade e sessão única podem depender do refresh do Auth e não são integralmente comprovadas pela presença de uma linha. Confirmar a configuração efetiva e os casos de refresh/logout na homologação. Referência oficial https://supabase.com/docs/guides/auth/sessions

## Compatibilidade

Os campos e funções necessários foram conferidos por leitura de metadados. A consulta da conversa continua usando o JWT do usuário e as políticas existentes. O contrato do botão permanece `POST /api/commercial/v1/conversations/{conversationId}/quote-drafts`, com título e chave de idempotência. A interface e o WhatsApp permanecem intactos.

## Testes

Execute `npm test`. Para incluir PostgreSQL local em WebAssembly, configure `PGLITE_MODULE` com o caminho absoluto do módulo @electric-sql/pglite. Para incluir PocketBase 0.36.0 local, configure `PB_BINARY`. São ferramentas opcionais de teste, sem dependências de runtime.

O teste SQL usa schemas Auth sintéticos e simula as claims já validadas pelo gateway. Verifica concessão, revogação, isolamento, perfil desativado, sessão expirada/removida e bloqueio de acesso direto à tabela. O teste de identidade simula respostas do gateway. O teste PocketBase usa processo local descartável.

## Decisão

GO para continuar a preparação em ambiente descartável autorizado. NO-GO para integração operacional. A aplicação da SQL, as sessões reais, a validação de assinatura pelo gateway, os privilégios do proprietário da função e as políticas de timeout do projeto exigem homologação específica. Nenhuma alteração foi aplicada ao Supabase ativo. O provisionamento da identidade técnica PocketBase continua sujeito a autorização.

## Próxima homologação

1. Autorizar uma base descartável compatível com o esquema Supabase e revisar a SQL e o proprietário das funções.
2. Aplicar a candidata somente nessa base autorizada. Confirmar que anon não executa a RPC e authenticated não lê as tabelas privadas.
3. Usar sessões de teste de duas organizações. Validar logout, expiração, desativação, concessão e revogação, inclusive token ainda não expirado.
4. Testar a integração com a identidade técnica PocketBase e o contrato do chat sem enviar mensagens.
