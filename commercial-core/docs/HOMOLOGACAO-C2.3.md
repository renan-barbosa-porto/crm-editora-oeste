# COMERCIAL C.2.3 — Homologação local descartável

## Resultado

**GO condicionado para implantação segregada controlada.** O fluxo local passou com sessões emitidas e verificadas por Supabase Auth e PostgREST reais. A instalação em qualquer ambiente permanente exige autorização própria. **NO-GO para uso operacional** até confirmar configuração de sessão, TLS, proprietário e privilégios no ambiente de destino.

## Ambiente e reprodução

Linux x86_64, usuário sem privilégios de root, Node 22+, Python 3, npm e curl. O preparador obtém ferramentas públicas com versões fixadas e verifica os hashes dos executáveis. Use um diretório temporário novo, fora do repositório.

```bash
TOOLS="$(mktemp -d)"
python3 integration/prepare-local.py "$TOOLS"
PG_BIN="$TOOLS/node_modules/@embedded-postgres/linux-x64/native/bin" \
PG_MODULE="$TOOLS/node_modules/pg/lib/index.js" \
AUTH_BINARY="$TOOLS/auth" \
REST_BINARY="$TOOLS/postgrest" \
PB_BINARY="$TOOLS/pocketbase" \
node integration/isolated.mjs
```

O teste cria PostgreSQL 17.6, Supabase Auth 2.199.0, PostgREST 14.18 e PocketBase 0.36.0 como processos locais, com portas de loopback, banco temporário e segredos aleatórios de execução. O teste aplica a candidata somente nessa base. Usuários e dados são sintéticos. O transporte de teste traduz HTTPS para HTTP de loopback, portanto TLS e gateway de produção permanecem fora da comprovação. O esquema de contatos e suas políticas são uma representação mínima para testar a integração. O teste encerra os processos e remove o banco temporário ao terminar normalmente. O diretório de ferramentas pode ser descartado após a execução.

## Evidências da execução

- Login e emissão de sessões reais pelo Auth, com validação JWT pelo PostgREST.
- Usuário sem concessão negado. Administrador concede e revoga acesso Comercial. Tentativas de administração por usuário Comercial e de concessão entre organizações foram negadas.
- Desativação de perfil e revogação de concessão bloqueadas na requisição seguinte.
- Logout local remove a sessão. O token ainda não expirado foi recusado pela autoridade Comercial.
- Com inatividade de 5 segundos, o Auth recusou o refresh com `session_expired`. Antes do refresh o access token ainda válido foi aceito pela autoridade. A política observada é condicionada ao refresh. Uma garantia de bloqueio imediato por inatividade exigiria política adicional aprovada e validação específica.
- O BFF recusou o token expirado. O PostgREST local ainda aceitou a requisição no intervalo de tolerância de relógio, com HTTP 200. A RPC retornou contexto nulo e recusou a operação administrativa por conferir `exp` diretamente. Essa verificação foi adicionada após o primeiro ensaio.
- Duas criações simultâneas pelo contrato do chat resultaram em uma oportunidade e uma proposta. Identidades técnicas PocketBase por organização foram provisionadas somente na instância descartável. A leitura cruzada foi negada.
- Proprietário local da RPC foi `postgres`, com `SECURITY DEFINER`, `search_path` restrito e execução negada a `anon`. A tabela de concessões não permite leitura direta por `authenticated`. Confirmar proprietário e privilégios no destino antes de qualquer aplicação.

## Recursos observados

Execução final de 40 segundos, pico amostrado de RSS agregado de 229 MiB e diretório temporário de 44.080.728 bytes antes da remoção. A soma de RSS pode contar páginas compartilhadas mais de uma vez. Os binários e downloads das ferramentas ficam fora dessa medição de disco. O ensaio não estima capacidade sob carga.

## Infraestrutura futura

A opção local usa processos descartáveis sem contratação. Para um piloto permanente, definir hospedagem segregada, TLS, backup/restauração, rotação de identidades técnicas por organização e limites de requisições. Confirmar a política desejada de inatividade e as configurações reais do Auth. Não foi autorizado ou realizado deploy operacional, alteração de permissões reais, envio de mensagens ou criação de OS.
