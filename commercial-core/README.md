# COMERCIAL C.2

Fundação offline do domínio comercial. Node 22+, sem dependências de runtime. Nenhum servidor inicia por importação. O módulo não modifica WhatsApp, POD ou permissões Supabase.

## Testes

Execute `npm test`. Para incluir a integração real com PocketBase 0.36.0 em diretório temporário, execute `PB_BINARY=/caminho/absoluto/pocketbase npm test`. Sem a variável, o teste de integração é ignorado. O teste cria dados sintéticos locais e remove o diretório temporário ao terminar.

## Componentes

- `src/domain.mjs` valida catálogo, modelos declarativos, oportunidades, propostas e revisões imutáveis. Valores são inteiros em centavos. Preços fixos vêm do catálogo, revisão manual exige administrador. POD retorna erro explícito até existir adaptador aprovado.
- `src/identity.mjs` valida sessão no Supabase Auth e consulta perfil e vínculo de instância com o token do usuário. A autorização consulta a RPC candidata em cada requisição. Sem a RPC o acesso é negado. A SQL em supabase-candidate permanece offline. Nenhuma alteração de perfil ou RLS é executada.
- `src/pocketbase.mjs` usa identidade técnica dedicada por organização. `serviceToken(orgId)` deve fornecer token não superusuário e tratar expiração e renovação no servidor. A configuração exige `serviceCollectionId`.
- `src/handler.mjs` oferece um handler Web Request/Response sem listener. `src/index.mjs` compõe as dependências mediante configuração explícita.
- `pocketbase/001_commercial_schema.js` é uma migração candidata para instância comercial nova e isolada. PocketBase aplica migrações automaticamente ao iniciar. O arquivo permanece fora de qualquer diretório operacional de migrações.

## Limites

O serviço técnico do PocketBase é limitado à organização vinculada à identidade pelas regras das coleções. O BFF verifica a organização e a conversa e não disponibiliza o token ao navegador. Atualização e exclusão de registros ficam bloqueadas pela API da coleção. Superusuários PocketBase ignoram regras e são proibidos na aplicação. O provisionamento da identidade técnica e a hospedagem exigem autorização posterior.

O perfil Supabase observado possui apenas admin, supervisor e atendente. A autoridade candidata usa a sessão Supabase e concessões por organização. A aplicação e validação real permanecem pendentes. A evolução recomendada é uma tabela de vínculos usuário/organização/papel com unicidade e revogação, protegida por RLS e administração autorizada. A migração de permissões permanece pendente.

Consulte [contratos](docs/CONTRATOS.md) para limites e homologação.

Consulte [revisão C.2.2](docs/REVISAO-C2.2.md).

Para ensaio com sessões reais locais e processos descartáveis, consulte [homologação C.2.3](docs/HOMOLOGACAO-C2.3.md).
