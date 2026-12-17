# COMERCIAL C.2.10 — Desbloqueio da homologação segregada

Base revisada `381ae37ab711e7a6d1e35575defed3847d26b29b`, PR #2 em rascunho. Candidata PocketBase Goja, BFF Node preservado como contingência. Leituras em 17/12/2026, horário local UTC−4 quando indicado. Nenhum deploy, merge, migration, serviço, rota ou credencial criado. Sem carga na VPS.

## Decisão e bloqueios

| Requisito | Estado | Evidência e ação mínima |
|---|---|---|
| Capacidade instantânea | Parcialmente resolvido | `df`, `free`, `vmstat`, `iostat` e Docker em leitura. Há margem na amostra, mas não garantia nos picos. Monitorar janela representativa antes da autorização. |
| Gateway e rede | Parcialmente resolvido | Traefik e redes identificados. Falta comprovar política comercial efetiva, ausência de bypass e TLS no destino. |
| Backup externo | Bloqueado | Hostinger oferece backups semanais gerenciados. Falta destino de arquivo cifrado com acesso e custódia comprovados. |
| Autoridade de teste | Bloqueado | Dois projetos Supabase existentes são operacionais. Falta endpoint HTTPS isolado e autorizado com Auth/RPC/RLS reais. |
| Revisão independente | Pendente | Roteiro abaixo preparado. Nenhuma aprovação independente obtida. |
| Código offline | Evidência preservada | [CI C.2.9, 44/44 PASS](https://github.com/renan-barbosa-porto/crm-editora-oeste/actions/runs/50048135384). Sem alteração de código ou repetição da suíte nesta etapa. |

**NO-GO para solicitar implantação como pronta e NO-GO operacional.** GO apenas para preparação documental e coleta de evidências. A autorização específica do gestor continua necessária mesmo após fechar os bloqueios.

## Capacidade observada

VPS KVM 1, 1 vCPU e 4 GB nominais. `df -B1 -P /` mostrou 50.884.108.288 B totais, 35.965.251.584 B usados e 14.902.079.488 B disponíveis (13,88 GiB), 71% de ocupação. `free -b` mostrou 4.105.412.608 B totais e 1.491.828.736 B disponíveis (1.423 MiB). Swap inexistente. A amostra de `vmstat 1 5` teve baixa espera de I/O e CPU ociosa predominante; a primeira linha é média desde o boot. `iostat -dx -y 1 2` mostrou baixa atividade na janela curta, incluindo uma amostra de 7 escritas/s e 20 KiB/s no disco. Não representa pico nem teste de carga.

LEIA local em 24 h, janela 16/12 08:25 a 17/12 08:05 aproximadamente, 285 pontos parciais. Uso de disco de 34.273.996.800 a 35.961.057.280 B, aumento de 1.687.060.480 B; máximo 35.963.248.640 B às 06:05 locais. Atribuição integral do crescimento por serviço não comprovada. CPU média 27,32%, máxima 100%; RAM usada máxima 2.912.337.920 B (2.777 MiB). A cobertura parcial não permite garantir picos simultâneos. O provedor informa média diária 10,59% e máximo 14,61% até 00:00 UTC, com janela e amostragem diferentes.

Amostra Docker de uso de memória em MiB, sem carga induzida

| Serviço | MiB |
|---|---:|
| Evolution API | 289,1 |
| Banco Evolution | 165 |
| POD HML | 32,91 |
| Financeiro | 71,23 |
| n8n | 442,2 |
| Gateway MCP HML | 94,29 |
| Gateway MCP | 81,31 |
| Traefik | 35,55 |

LEIA local não apareceu como contêiner nessa amostra. Docker BlockIO é acumulado, não taxa. Os valores não são limites nem picos. Proposta condicional de uma réplica, 256 MiB, 0,20 vCPU e volume exclusivo inicialmente de 1 GiB. Margem aritmética usando o pico de RAM observada e o teto proposto de cerca de 882 MiB, sem garantia de disponibilidade. CPU compartilhada de um núcleo exige janela de baixo uso, monitoramento e parada se houver interferência. Reservar espaço adicional para imagem, WAL, temporários e backup; 1 GiB é estimativa de uso, não quota de volume comprovada. Não executar carga na VPS.

## Rede e gateway

Leitura de `docker service inspect`, `docker network ls`, `docker ps` e `ss -lnt` mostrou Traefik na overlay `easypanel`, com 80/443 publicados em modo host. Gateway MCP HML participa também de `easypanel-mcp-central`, sem porta publicada. A overlay `easypanel` não é interna e é compartilhada. O painel escuta 3000 no host; alcance externo depende do firewall e não foi testado. A escuta local não comprova exposição pública.

O gateway MCP é específico de OAuth e não foi comprovado como proxy comercial. A ausência de etiquetas Traefik nas duas posições inspecionadas do serviço MCP não revela toda a configuração dinâmica do EasyPanel. Nenhuma rota foi criada. Não presumir que a seleção de domínio no painel implemente a política de caminhos.

Desenho condicionado à verificação do suporte real do EasyPanel/Traefik. Criar futuramente somente o serviço Comercial, com volume e identidade próprios, sem publicação de porta, em rede dedicada. Uma ligação ao ingresso existente exige controle comprovado de acesso lateral e ausência de rota direta à origem. O ingresso deve terminar TLS válido para hostname HML aprovado e aplicar allowlist de método e caminho bruto de `goja/gateway-policy.mjs`, negar o restante e bloquear console e APIs nativas. Desabilitar domínio automático e rotas alternativas. Guard de referência não configura Traefik. Traefik sozinho não executa o módulo JavaScript. Se o ingresso existente não aplicar a política equivalente sem serviço novo, manter NO-GO e revisar a topologia.

CORS por origem HTTPS exata, preflight local restrito a métodos e cabeçalhos permitidos, corpo máximo 64 KiB, timeout, limites de concorrência e taxa, logs sem tokens. Bloquear acesso direto inclusive por rede lateral; validar DNS, cadeia TLS, caminhos brutos e normalizados, métodos alternativos e preflight antes de liberar usuários. Regras de coleção da migration 002 não protegem o console de superusuário.

## Backup e recuperação

Hostinger listou dois backups gerenciados, de 12/12 e 05/12, em nó PBS do provedor. São recuperação de VPS, sem prova de acesso a arquivos individuais ou restauração nativa isolada. Cloudflare R2 retornou anteriormente 403/10042, sem habilitação. Nenhum destino de arquivo externo já contratado foi confirmado. Não habilitar R2 nem contratar armazenamento.

Ação mínima do gestor é indicar destino externo existente e responsável pela chave, com acesso e capacidade confirmados. Procedimento preparado para futura homologação autorizada

1. Gerar ZIP pelo backup nativo PocketBase em acesso administrativo privado, aguardar conclusão e verificar integridade.
2. Cifrar com AES-256-GCM e chave exclusiva custodiada fora da VPS. Copiar para destino externo autenticado, conferir hash e registrar data, versão e retenção. Manter chave separada, com responsável e recuperação documentados.
3. Restaurar o arquivo cifrado em instância descartável isolada com versão compatível, validar autenticação da cifra, checksum, restore nativo, contagens e leitura de registros sintéticos. Registrar duração e resultado. O ensaio C.2.8 comprovou restauração local, sem comprovar destino externo.
4. Em falha, interromper ingresso Comercial, preservar volume e evidências, restaurar em volume novo e validar antes de trocar a origem. Não restaurar a VPS inteira sobre serviços compartilhados. BFF permanece contingência, com troca somente autorizada.

## Autoridade Supabase segregada

A listagem atual mostrou apenas Renan-ai e Whatsapp, ambos operacionais. A alternativa sem contratação proposta é reutilizar o ensaio C.2.8 em máquina de teste já disponível, com GoTrue, PostgreSQL e PostgREST descartáveis, dados sintéticos, RPC e RLS equivalentes e HTTPS confiável. A máquina e a conectividade da VPS até ela ainda não foram confirmadas. Não usar nenhum dos projetos operacionais para criar usuários, aplicar SQL ou alterar sessões. Sem máquina e endpoint autorizados, manter bloqueio. Provisão futura de qualquer ambiente depende de autorização específica.

## Revisão independente preparada

Solicitar a um responsável diferente do autor análise vinculada ao SHA do código, registrando responsável, data, achados, evidências e decisão. Ainda não executada.

- `pocketbase-runner/main.go` e hook Goja — conferir versão fixada, marcador obrigatório, falha fechada sem runner, bloqueio de 301/302/303/307/308 entre hosts, portas e esquemas e ausência de encaminhamento de Authorization e apikey. Verificar impacto em chamadas HTTP legítimas.
- `goja/gateway-policy.mjs` — conferir métodos, IDs, paginação, origens, preflight, query, percent-encoding, barras e traversal. Validar no proxy efetivo a ordem de normalização e a negação por padrão.
- Conferir migrations 001/002 em volume novo, ausência de console/portas diretas e redes laterais. Exercitar token inválido, revogação RPC, RLS e duas organizações somente em ambiente isolado. Registrar falhas e repetir apenas testes afetados por correção.

## Custos e sequência futura

Custo incremental estimado R$ 0 apenas se a VPS, destino externo e máquina de teste existentes comportarem a solução sem cobrança adicional. Custos de egress, retenção e capacidade do destino ainda não confirmados. Nenhuma contratação efetuada.

Antes de qualquer implantação, confirmar revisão independente, destino e chave, autoridade HTTPS segregada, capacidade e suporte efetivo da política de ingresso. Obter aprovação específica do gestor. Após aprovação, criar apenas recursos Comercial HML em volume novo, aplicar 001 e 002 somente nesse volume e validar bloqueios antes de abrir ingresso. Confirmar certificado, DNS aprovado, limites, autorização, revogação e isolamento. Validar backup externo e restauração em ambiente isolado. Em falha, fechar ingresso Comercial, parar apenas a candidata e preservar os dados para recuperação. Manter BFF intacto.

Nenhum dos requisitos pendentes autoriza alteração de WhatsApp, POD, Financeiro, LEIA ou Supabase operacional.
