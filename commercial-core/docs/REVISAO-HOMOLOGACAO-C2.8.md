# COMERCIAL C.2.8 — Revisão e preparação de homologação

Base revisada `0acd782cdd48398322a27bfb979e6b625197dbbe`. Candidata principal PocketBase Goja, BFF Node preservado como contingência. Nenhum merge, deploy, alteração de sistemas ativos ou credencial produtiva.

## Revisão técnica

| Área | Evidência e decisão |
|---|---|
| Autorização | RPC valida sessão, expiração estrita, perfil ativo e concessão. Goja consulta a cada requisição e nega em falha. A RPC usa SECURITY DEFINER, search_path vazio e execução restrita a authenticated. Ensaiados proprietário, ACL e RLS locais. |
| Isolamento | Busca por organização em todas as coleções. Vínculo de conversa, instância e contato canônico revalidado em propostas e revisões. RLS local com duas organizações. A compatibilidade das tabelas e políticas operacionais requer validação autorizada no destino. |
| Idempotência | Índices únicos por organização e chave, fingerprint inclui ator e corpo, conflito divergente 409. Chaves naturais protegem versões. Fluxo de chat recupera duas gravações por chaves estáveis. |
| Cálculo | Inteiros em centavos, limites de quantidade e total, preço manual restrito a admin. Revisões conservam valores. POD bloqueado até integração homologada. Propostas permanecem em rascunho, sem aprovação ou envio operacional. |
| Erros e concorrência | Falha da autoridade e armazenamento nega acesso. Repetição após timeout deve usar a mesma chave. Listagens com muitas conversas multiplicavam consultas externas. Corrigido com cache apenas por requisição e orçamento de 64 chamadas, prazo de 10 s para iniciar chamadas e timeout individual de 5 s. Ao exceder, retorna 503 sem resposta parcial. Uma chamada já iniciada pode prolongar o prazo. Paginar com limite menor quando necessário. |
| Limitações | A API não substitui controles de rede. A geração PDF usa fonte básica e transliteração ASCII, aguardando aprovação visual. A revisão foi estática e acompanhada de ensaios locais executados pelo mesmo implementador. Recomenda-se validação humana independente antes da autorização. |

## Migrações e exposição

001 cria as coleções e índices, inclusive regras de identidade técnica legadas. 002 bloqueia as APIs nativas e o login técnico legado para Goja. Montar ambas, nesta ordem, somente em volume novo e exclusivo, antes de abrir qualquer entrada. A 001 isolada não é a configuração Goja segura. Não reutilizar volume, banco ou identidade POD. Superusuários ignoram regras de coleção, portanto o console e a porta do processo devem permanecer privados.

A política em `goja/gateway-policy.mjs` permite somente métodos e caminhos comerciais conhecidos e paginação limitada. O proxy local de C.2.7 bloqueou console e APIs nativas. O teste C.2.8 confirmou bloqueio da coleção pela migração, enquanto o console continua existente internamente. O gateway real ainda não foi testado.

Configuração obrigatória no gateway existente, sujeita à confirmação do produto e das rotas disponíveis

- HTTPS com certificado válido e renovação monitorada. Origem PocketBase em rede privada exclusiva, sem porta publicada, rota alternativa, domínio automático ou acesso direto externo. Restringir também acesso lateral entre serviços.
- Encaminhar apenas GET de listas, registros e PDF e POST de criação e rascunho de conversa conforme a política. Negar por padrão, inclusive /_/, /api/collections, /api/backups, /api/batch e variantes codificadas, barras duplicadas, traversal e métodos alternativos. Verificar o caminho bruto antes de normalização e testar bypass na borda e na origem.
- CORS por origem HTTPS exata, preflight somente GET/POST e Authorization, Content-Type, Idempotency-Key. Negar origem desconhecida. CORS não substitui autenticação.
- Corpo até 64 KiB, cabeçalhos limitados, timeout e concorrência limitados. Limites por IP na borda e por identidade validada e organização após autenticação. Não confiar em cabeçalhos de IP fornecidos pelo cliente. Proibir cache de respostas privadas e registrar apenas metadados sem tokens.
- Provar TLS, isolamento de rede, limites, preflight, acesso direto e ausência de bypass no destino. Configuração real do gateway/EasyPanel ainda pendente de inspeção autorizada. Não abrir o console para administração pública.

## Ensaio Auth e carga

`integration/c28-goja-real-auth.mjs` inicia PostgreSQL 17.6, GoTrue 2.199.0, PostgREST 14.18 e PocketBase 0.36.0 descartáveis em loopback. TLS com CA efêmera confiada apenas no teste. Cria usuários, perfis e RLS sintéticos, testa RPC real, concessão, isolamento, token inválido, revogação e acesso nativo bloqueado. A topologia e as políticas locais são sintéticas. Nenhum acesso ao Supabase operacional. O teste não configura o gateway externo.

Rodada local de 20 fluxos por nível, cada fluxo cria oportunidade e proposta, duas revisões, gera PDF e consulta proposta. Inclui validação de centavos e concorrência de idempotência no início.

| Concorrência | Tempo total ms | p50/p95 fluxo ms | CPU ticks agregados dos processos |
|---|---:|---:|---:|
| 1 | 720 | 33 / 44 | 41 |
| 5 | 263 | 58 / 77 | 50 |
| 10 | 261 | 126 / 130 | 52 |

Pico RSS agregado amostrado 397 MiB incluindo PostgreSQL, GoTrue, PostgREST e PocketBase de teste. CPU em ticks do host, não percentual da VPS. Uma rodada curta por nível, sem carga externa nem limites de contêiner. Valores variam por execução. Não representa garantia de produção.

Reproduzir em Linux com Node 22+, OpenSSL e Python 3. Preparar os binários verificados por hash com `python3 integration/prepare-local.py /tmp/commercial-tools` em diretório descartável. Executar com PG_BIN apontando para `node_modules/@embedded-postgres/linux-x64/native/bin` e PG_MODULE para `node_modules/pg/lib/index.js` desse diretório, AUTH_BINARY para `auth`, REST_BINARY para `postgrest` e PB_BINARY para `pocketbase`. Rodar `node integration/c28-goja-real-auth.mjs` em commercial-core. Downloads exigem acesso aos registries previstos no preparador. O ensaio usa credenciais efêmeras e remove somente seus diretórios temporários.

## Backup nativo

`test/c28-native-recovery.test.mjs` criou ZIP nativo via API administrativa privada de instância descartável, baixou com token de arquivo, cifrou AES-256-GCM com chave efêmera em memória, copiou para diretório separado, verificou hash e rejeitou adulteração. Enviou o ZIP recuperado a outra instância descartável e acionou restore nativo, conferindo o registro após reinício. Última rodada 228.780 B e 1.021 ms até restauração verificada. Diretório separado simula o destino, no mesmo host. A cópia fora da VPS e recuperação com chave custodiada permanecem pendentes.

Destino proposto é armazenamento já disponível fora da VPS sob controle do gestor, condicionado à confirmação de caminho, capacidade, acesso e chave em cofre separado. Não criar contratação. Procedimento de homologação

1. Gerar backup nativo por canal administrativo privado, obter arquivo sem expor token em logs. Incluir versão da imagem, hooks e migrações no inventário. Arquivos em S3, se usados, exigem backup separado.
2. Cifrar antes de transferir, verificar checksum após cópia, manter chave fora do arquivo e testar autenticação da cifra. Guardar manifesto com horário e hash. Propor RPO 24 h, RTO 60 min e retenção de 7 diários e 4 semanais sujeita a espaço e aprovação.
3. Em instância isolada e volume novo, importar e restaurar pelo canal administrativo privado, validar integridade SQLite, registros, arquivos, autorização e negação cruzada. Medir tempo e registrar evidências sem segredos. Não restaurar sobre POD ou volume ativo.
4. Em falha, fechar entrada Comercial, parar somente o Comercial, preservar volume e logs e voltar à imagem e ao volume compatíveis previamente verificados. Preservar e reconciliar gravações posteriores antes de reabrir. Não executar down destrutivo.

## Capacidade

Consulta Hostinger somente leitura em 17/12. KVM 1, 1 vCPU, 4096 MB e 51200 MB informados. Resumo 16–17/12, 49 amostras, último ponto 00:00 UTC. CPU média 10,591%, máxima 14,61%. RAM máxima 2.789.793.792 B (2661 MiB), última 2.429.997.056 B (2317 MiB). Disco último 34.683.183.104 B (32,30 GiB), máximo 36.853.088.256 B (34,32 GiB). Não há prova de espaço utilizável atual de df nem dos picos entre amostras. C.2.5 identificou camadas n8n/Financeiro como contribuição ao crescimento anterior. Atribuição total permanece incompleta.

Proposta inicial para HML, sujeita a medição no host

| Recurso | Proposta |
|---|---|
| PocketBase | Uma réplica, teto 256 MiB e 0,20 vCPU |
| Volume | Exclusivo, reserva inicial 1 GiB, sem compartilhar POD |
| Gateway | Reutilizar existente, sem novo processo dedicado se suportado |
| Backup | Espaço externo confirmado para retenção e restauração |

Com 4096 MiB nominais e o máximo da janela, margem aritmética após teto de 256 MiB é 1179 MiB. No pico histórico local de 3303 MiB de C.2.5 seriam 537 MiB. Capacidade efetiva observada anteriormente era 3915 MiB, reduzindo a margem histórica a 356 MiB. Não é reserva garantida. Confirmar memória disponível, CPU, I/O, df e picos simultâneos por serviço antes de autorizar. Se gateway exigir recurso adicional, recalcular. Não realizar carga na VPS nesta etapa.

## Checklist de autorização e aceite

1. Confirmar destino externo, chave custodiada, restauração, espaço livre e capacidade em janela representativa. Proposta de piso de 256 MiB disponíveis após limites, sem pressão de CPU/I/O ou degradação dos serviços. Aprovar formalmente limites e janela.
2. Aprovar domínio, rede, TLS e configuração do gateway. Identificar responsável e autorização específica para criar somente serviço e volume Comercial de HML. Nenhuma criação foi feita.
3. Disponibilizar autoridade Supabase de teste isolada e usuários sintéticos de duas organizações. Aplicar SQL somente nesse ambiente autorizado. Validar grants, RLS, sessão revogada, token expirado, contato mesclado e negação cruzada. Alteração do Supabase operacional fica fora do escopo.
4. Após autorização, fixar imagem e hashes, montar 001 e 002 no volume novo, conferir índices e regras. Manter entrada fechada até comprovar TLS e bloqueios. Injetar apenas configuração de teste por canal seguro.
5. Testar CORS, limites, bypass, autenticação e permissões, idempotência concorrente, falha parcial, cálculos e PDF. Medir p50/p95, erros, CPU, RSS e I/O com 1, 5 e 10 clientes sintéticos. Meta proposta p95 de leitura menor que 1 s, zero erros inesperados e ausência de impacto nos serviços existentes.
6. Restaurar backup no ambiente descartável e ensaiar rollback. Interromper se qualquer controle crítico falhar. Registrar evidências e solicitar novo GO antes de qualquer operação.

## Decisão

**GO para preparação e ensaio local. NO-GO para implantação e operação.** Autorização condicionada a gateway real, capacidade atual do host, destino externo e restauração comprovada, revisão humana independente e autoridade de teste isolada com permissões confirmadas. Preservar BFF até decisão posterior. Sem merge, deploy, migrations ativas, mensagens, OS ou mudanças nos serviços existentes.

Referências [backup nativo](https://pocketbase.io/docs/api-backups/), [produção e backup](https://pocketbase.io/docs/going-to-production/), [envio HTTP JSVM](https://pocketbase.io/docs/js-sending-http-requests/).
