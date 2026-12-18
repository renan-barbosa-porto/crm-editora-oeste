# COMERCIAL C.2.7 — Candidata PocketBase Goja

Base `cef529de9b7f04ea9109b253b1ad410bc2364e1d`. C.2.6 permanece como referência. Candidata principal para validação offline em `goja/`. BFF Node em `src/` preservado como contingência.

## Arquitetura

Uma instância PocketBase 0.36.0 e seu SQLite exclusivos para Comercial. Copiar os dois arquivos de hook de `goja/` para o diretório de hooks da instância descartável. Aplicar a migração candidata `pocketbase/001_commercial_schema.js` seguida de `goja/002_lock_native_api.js` em volume novo. A segunda migração bloqueia as APIs nativas de coleções e a autenticação técnica anterior. A variante Goja usa o contexto autorizado da RPC e acesso interno do aplicativo. O BFF permanece com seu esquema anterior em ambiente separado. Não misturar os dois esquemas.

O gateway deve expor somente os caminhos e métodos descritos em `goja/gateway-policy.mjs`, com HTTPS, CORS por origem exata, limites de corpo, taxa por usuário e organização e timeout. O arquivo é uma política de referência testada em proxy local. PocketBase, console, arquivos e APIs nativas devem ficar sem rota pública direta. Confirmar regras e ausência de bypass no gateway real antes de autorização. O middleware de corpo dos hooks limita a 64 KiB.

A cada requisição o hook consulta a RPC `commercial_access_context` no HTTPS Supabase fixado por configuração. O JWT do usuário é encaminhado à autoridade para validação. Falha ou ausência da autoridade nega acesso. O hook usa somente organização e papéis retornados. A RPC candidata C.2.3 verifica sessão, expiração, perfil e concessão. A aplicação dela no Supabase operacional continua pendente de autorização específica.

## Contratos e proteção

Listagem paginada, consulta e criação de categorias, itens, modelos, oportunidades, propostas em rascunho e revisões. Valores inteiros em centavos, limites de quantidade e total, preço manual restrito a admin, modo POD bloqueado até contrato aprovado. Revisões e versões de modelos são novas gravações com chave natural única. Repetição por chave e fingerprint retorna o registro existente. Conflito divergente retorna 409. A oportunidade exige conversa, instância autorizada e contato canônico resolvido com o token do usuário. A consulta de proposta e revisão revalida o vínculo. O fluxo de chat recupera falha parcial por chaves derivadas estáveis.

PDF é gerado sob demanda em memória, com paginação e fonte PDF básica. O modelo visual final com logotipo, cabeçalho e rodapé oficiais exige aprovação. Não há envio, criação de OS, alteração de status operacional ou motor POD integrado.

## Evidência integrada

[CI 49964849121](https://github.com/renan-barbosa-porto/crm-editora-oeste/actions/runs/49964849121), código `21932ccd937e619ed3b0765a4a6326c47c77ef45`. 38/38 testes PASS, zero ignorados. O ensaio usa PocketBase real descartável, SQLite temporário e autoridade HTTPS sintética com validação HMAC e expiração. Testa acesso positivo, token expirado e adulterado, revogação na requisição seguinte, duas organizações, permissões de instância e contato mesclado, criação concorrente, replay divergente, chave natural duplicada, preço manual e POD negados, recuperação parcial e PDF. O proxy HTTP de teste bloqueou console e APIs nativas. Após restauração e migração de bloqueio, a API nativa de coleção e o login técnico foram negados. O gateway de produção e o Supabase operacional não foram acessados.

Foi parado somente o PocketBase descartável e copiado seu diretório para um novo diretório. SQLite integrity_check retornou ok. A instância restaurada respondeu à consulta da revisão com os mesmos dados. Tempo observado de restauração, migração de bloqueio e inicialização 342 ms no runner. Este ensaio não valida destino externo ou recuperação em desastre na VPS.

## Comparação A/B

Mesmo runner, PocketBase 0.36, dados sintéticos e autoridade HTTPS local para ambos. A usa BFF Node separado com PocketBase; B encerra o BFF e usa Goja. 30 consultas de categorias após aquecimento por carga, concorrência 1, 3 e 5. DTO da categoria comparado. A ordem é fixa A antes de B. Uma execução por carga. Pico RSS amostrado, CPU acumulada por processo em ticks de 100 Hz. Soma de picos RSS pode contar páginas compartilhadas e não representa cgroup.

| Concorrência | A PB + Node RSS MiB | B PB RSS MiB | A p50/p95 ms | B p50/p95 ms | CPU A ticks PB+Node | CPU B ticks |
|---|---:|---:|---:|---:|---:|---:|
| 1 | 42,21 + 81,93 | 43,52 | 7,62 / 25,92 | 2,25 / 3,73 | 5 + 20 | 2 |
| 3 | 43,24 + 78,17 | 43,67 | 9,02 / 14,42 | 7,33 / 15,77 | 4 + 7 | 4 |
| 5 | 43,44 + 81,06 | 44,94 | 15,72 / 29,64 | 12,05 / 30,88 | 3 + 8 | 5 |

Resultados de leitura apenas. A diferença de RAM favorece B no ensaio. Latência p95 de B foi maior em 3 e 5 concorrentes nesta rodada. CPU é quantizada e o tempo curto limita a interpretação. Não foram medidos gateway real, custo TLS externo, carga prolongada, cgroup ou desempenho de todas as escritas. Os testes funcionais de escrita são separados da comparação de desempenho.

Reproduzir em Linux com Node 22+, Python 3, OpenSSL e PocketBase 0.36.0 verificado pelo hash do workflow. Em `commercial-core`, executar `PB_BINARY=/caminho/absoluto/pocketbase node --test test/goja-commercial-integration.test.mjs`. A saída contém `COMMERCIAL_C27_GOJA`. O teste usa somente loopback, credenciais sintéticas e diretórios temporários.

## Decisão e pendências

**GO para Goja como candidata principal de validação offline. NO-GO para substituição definitiva do BFF ou operação.** A arquitetura reduz processos no teste. A segurança da autoridade foi simulada e o gateway testado é local.

Antes de autorizar homologação, exigir revisão independente dos hooks e política do gateway, autorização específica para ambiente segregado e autoridade Supabase de teste com RPC/RLS reais, comprovação de TLS e bloqueio de bypass no gateway existente, backup externo recuperável e capacidade na VPS. Medir carga com propostas e revisões, PDF, consultas de chat, indisponibilidade da autoridade e múltiplas rodadas, incluindo CPU, memória total e p95. Definir limites de taxa e tempo para consultas de vínculo em listas. Validar identidade e permissões reais com usuários sintéticos autorizados. Preservar o BFF até decisão explícita.

Sem merge, deploy, migrations em bancos ativos, credenciais produtivas, mensagens, OS ou alterações nos serviços existentes.
