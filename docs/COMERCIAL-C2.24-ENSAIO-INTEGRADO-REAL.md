# COMERCIAL C.2.24.1 — Ensaio integrado real concluído

Data: 17/12/2026  
PR #2: aberta em rascunho  
HEAD de partida: `6fffba0664536293d160ccd20f0c2c6253355335`  
Código do harness validado: `346735579750df551ca4b721aaf2667d5ec813e5`  
CI final: [50185247013 — PASS](https://github.com/renan-barbosa-porto/crm-editora-oeste/actions/runs/50185247013)

## Diagnóstico da falha inicial

No HEAD de partida, [CI 50152229528](https://github.com/renan-barbosa-porto/crm-editora-oeste/actions/runs/50152229528) passou pelo login e verificações Auth/RPC/RLS, migrations PocketBase e demais testes anteriores. O log terminou depois de `guarded PocketBase migration completed`, antes de registrar `guarded PocketBase listener ready`.

A falha estava no harness de readiness. Ele usava `fetch('http://127.0.0.1:<porta>/...')` e tentava sobrescrever o cabeçalho `Host` com `commercial.example.test`. Uma reprodução local com Node 22 confirmou que o `fetch` manteve o Host derivado da URL como `127.0.0.1:<porta>`. O guard compara o host recebido com o hostname comercial configurado e responde 404. O harness esperava 401 da rota comercial sem token, então nunca reconhecia o listener como pronto. O log original suprimia `error.message`, por isso mostrava apenas o nome da asserção e a lista de verificações concluídas.

## Correção mínima

A alteração ficou restrita a `commercial-core/integration/c223-guarded-real-auth.mjs`.

- As requisições ao PocketBase usam agora `node:http.request`, que envia explicitamente `Host: commercial.example.test`.
- Readiness, operações comerciais e verificações das rotas nativas e administrativas usam o mesmo helper HTTP.
- O log de erro passou a incluir a mensagem da falha.
- O harness agora executa login por senha após signup e confirma access token, refresh token e correspondência de identidade. A função de login já existia, mas não era chamada.

Nenhuma alteração foi feita no runner, guard, hooks de produção, regra de autorização ou migrations.

## Ensaio integrado aprovado

A [execução 50185247013](https://github.com/renan-barbosa-porto/crm-editora-oeste/actions/runs/50185247013) concluiu com sucesso no GitHub Actions descartável.

Componentes e versões usados:

- PocketBase 0.36.0 com runner protegido.
- GoTrue 2.199.0.
- PostgREST 14.18.
- PostgreSQL 17.6.
- SQLite e dados sintéticos temporários.
- Certificado TLS efêmero confiado somente pelo processo de ensaio.

Verificações concluídas:

- Login real por senha e emissão de access/refresh session.
- RPC com proprietário, `search_path` e privilégios conferidos.
- Usuário sem concessão negado.
- Concessão administrativa e papel Comercial validados.
- RLS e negação entre duas organizações.
- Concessão de acesso somente por administrador.
- Migrations PocketBase aplicadas no banco descartável.
- Listener protegido disponível. Rota sem token respondeu 401.
- Criação de categoria, itens, templates e oportunidades vinculadas à conversa e contato sintéticos.
- Criação de proposta, duas revisões imutáveis e totais conferidos em centavos, R$ 37,02 e R$ 49,36.
- PDF gerado pela rota protegida e confirmado com assinatura `%PDF`.
- Três pedidos simultâneos idempotentes para a rota de rascunho produziram um único conjunto de IDs.
- Revogação do acesso negou leituras subsequentes com 403.
- Coleções nativas e console administrativo responderam 404 pelo runner protegido.

Foram executados 20 fluxos por nível de concorrência, totalizando 60 fluxos. Cada fluxo criou oportunidade e proposta, duas revisões, gerou PDF e leu a proposta.

| Concorrência | Fluxos | Tempo total | p50 por fluxo | p95 por fluxo | CPU ticks amostrados |
|---:|---:|---:|---:|---:|---:|
| 1 | 20 | 832 ms | 39 ms | 52 ms | 52 |
| 5 | 20 | 433 ms | 104 ms | 112 ms | 57 |
| 10 | 20 | 403 ms | 191 ms | 206 ms | 60 |

RSS de pico amostrado: **404 MiB agregados** entre processos do ensaio no runner GitHub. Essas medições caracterizam somente este executor descartável. Não estimam nem aprovam capacidade da VPS.

Uma tentativa intermediária do job terminou antes do ensaio por HTTP 403 de rate limit na API pública do GitHub, consultada para localizar o digest do release PostgREST. O mesmo job foi repetido no mesmo código e concluiu PASS, sem mudança entre as tentativas.

O workflow também aprovou verificação de sintaxe, testes Go, build do runner protegido, build do binário para testes históricos e os seis testes Node focados anteriores. A suíte histórica de 47 testes não foi repetida. As migrations e dados foram usados somente no PostgreSQL e PocketBase descartáveis do workflow. Os diretórios temporários e processos foram encerrados pelo cleanup do harness.

## Limitações e decisão

O ensaio comprova o fluxo integrado com Auth, RPC e RLS em componentes locais descartáveis, não em um projeto Supabase remoto ou operacional. Não valida TLS/DNS/Traefik/EasyPanel reais, isolamento de rede da VPS, capacidade do host, recuperação operacional, nem a revisão independente obrigatória. Essa revisão permanece pendente, conforme C.2.19.

**GO para a próxima etapa offline de revisão e preparação técnica. NO-GO para homologação operacional, merge, deploy ou operação.** Qualquer implantação depende de autorização específica posterior do gestor. BFF Node e política C.2.11 preservados.

Sem acesso a dados reais, migrations operacionais, VPS, Supabase de produção, WhatsApp, POD, Financeiro ou LEIA. Nenhum serviço permanente ou custo incremental foi criado.
