# COMERCIAL C.2.17 — Integração offline da política ao runner

PR #2 existente, branch `feature/comercial-c2-core-20261216`. Código em `00687c8543d74ec82db677e09f41d8363ddac75f`. CI [50118866410](https://github.com/renan-barbosa-porto/crm-editora-oeste/actions/runs/50118866410) **PASS**.

## Entrega

A matriz canônica agora é `commercial-core/pocketbase-runner/ingress_contract.json`. Go a incorpora com `go:embed`; a política Node de referência e os testes leem o mesmo arquivo. Métodos, padrões de rotas, paginação e cabeçalhos deixam de estar repetidos como listas independentes. Casos compartilhados em `ingress_cases.json` são exercitados em Go e Node.

O runner registra política no `OnServe` do PocketBase 0.36.0. Depois de `e.Next()`, envolve `e.Server.Handler`, que contém o mux final, para decidir sobre `RequestURI` antes da normalização de rotas. Remove o CORS curinga do PocketBase e aplica CORS exato. Exige hostname e origens HTTPS configurados. Sem configuração válida, o listener não inicia. Permite somente caminhos e métodos do contrato, preflight permitido sem encaminhamento, bloqueio de host/origem alheios, corpo de 64 KiB, concorrência de 32 pedidos e timeouts HTTP limitados. Nenhum listener ou processo separado é acrescentado.

A camada de proteção é somente uma parte da topologia. O processo PocketBase deve continuar sem porta pública e em rede Comercial isolada. A terminação TLS pertence ao ingresso. Configuração de TLS, DNS, regras Traefik e isolamento operacional não foram aplicados nem certificados nesta etapa.

## API consultada

A integração usa o ciclo `OnServe` descrito em [PocketBase v0.36.0 core/events.go](https://github.com/pocketbase/pocketbase/blob/v0.36.0/core/events.go), a atribuição do handler final e chamada de `Next()` em [apis/serve.go](https://github.com/pocketbase/pocketbase/blob/v0.36.0/apis/serve.go), e o roteador Go em [tools/router/router.go](https://github.com/pocketbase/pocketbase/blob/v0.36.0/tools/router/router.go). O wrapper é aplicado depois de `Next()` montar o mux e antes de o servidor aceitar tráfego.

## Validação

Execução GitHub Actions no HEAD `00687c8543d74ec82db677e09f41d8363ddac75f`

- `go test -mod=readonly ./...` passou.
- Binário protegido e binário marcado para testes históricos compilaram.
- Testes Node focados 5/5 passaram. Incluem os 3 contratos anteriores, equivalência Go/Node e teste do PocketBase real 0.36.0.
- Integração descartável usou SQLite e dados sintéticos, uma autoridade HTTPS local com certificado efêmero confiado somente pelo processo de teste. Cobriu rotas nativas/admin, caminhos codificados e traversal, host/origem, métodos, preflight, limite de corpo, autenticação, criação, idempotência, leitura e revogação.
- Autoridade mock não equivale ao ensaio Auth/RPC/RLS C.2.8 nem ao Supabase remoto. TLS de ingresso não foi testado. Sem carga na VPS.
- Os testes anteriores 47/47 e prova Traefik C.2.15 permanecem preservados. A suíte completa foi transferida para execução manual, evitando repetição automática. Nesta rodada ela não foi reexecutada.

## Configuração candidata para HML futura

Apenas após aprovação específica. Executar um PocketBase Comercial Goja na rede isolada e volume descartável novo. Expor somente o ingresso existente em TLS para o domínio HML aprovado. O ingress encaminha ao runner, preservando o Host, com regra ampla limitada ao host e ao prefixo Comercial. O runner avalia os caminhos brutos recebidos antes do mux. Configurar `COMMERCIAL_INGRESS_HOST` como hostname exato em minúsculas e `COMMERCIAL_INGRESS_ORIGINS` como lista de origens HTTPS exatas. Manter `--https` vazio no PocketBase e não publicar sua porta. Usar checagem de disponibilidade TCP interna, pois `/api/health` fica intencionalmente inacessível nessa política. Não confiar em headers `X-Forwarded-*` para autorização.

O guard limita concorrência no processo, mas não aplica rate limit por IP ou organização. WAF, taxa por identidade, firewall e ausência de acesso lateral/directo continuam requisitos do ingresso e da rede. O guard não dá garantia de TLS de ponta a ponta se tráfego interno atravessar rede não confiável. A interface de administração segue bloqueada no listener Comercial, incluindo requests originadas na rede interna.

## Recursos, custos e recuperação

Sem novo serviço ou processo residente. O acréscimo é um handler HTTP, uma tabela de rotas compilada e um semáforo pequeno dentro do runner existente. RAM e CPU desse código não foram medidos separadamente. Não autoriza ampliar limites atuais. Proposta anterior de 256 MiB, 0,20 vCPU e volume descartável 1 GiB permanece teto provisório, sujeita à capacidade documentada e sem teste de carga no host.

Para HML inteiramente sintética e descartável aplica-se C.2.11. Backup periódico fora da VPS dispensado enquanto código, migrations e fixtures recompuserem o ambiente e restauração local reproduzível for validada. Backup externo cifrado continua obrigatório para produção.

## Pendências e decisão

**GO para revisão técnica independente e próxima validação offline. NO-GO para merge, implantação HML e operação.** A compilação e testes provam o mecanismo local, não a configuração do ingresso real. Antes de implantação futura exigir revisão independente do SHA, configuração efetiva Traefik/DNS/TLS, isolamento de porta/rede, autoridade Auth/RPC/RLS segregada, capacidade na janela autorizada e autorização específica do gestor.

Não foi executado merge, deploy, migration operacional, teste de carga, alteração de serviço, Supabase operacional, WhatsApp, POD, Financeiro ou LEIA. BFF preservado.
