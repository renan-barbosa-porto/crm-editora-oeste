# COMERCIAL C.2.5 — Bloqueios de pré-implantação

16/12/2026. Base `3832c0d9e421b923b44d3fe2d7db52c13c7f2310`. Continuação da [C.2.4](INFRAESTRUTURA-C2.4.md). Sem implantação, publicação, merge, credenciais produtivas ou alterações em sistemas ativos.

## Evidências da VPS e limites

LEIA Monitor, fonte hostinger-local, janela 10–16/12, 1.466 pontos até 21:30:07 UTC. Total de disco observado 50.884.108.288 B (47,39 GiB). Máximo 36.853.334.016 B às 00:00:06 UTC de 16/12. A diferença aritmética de 14.030.774.272 B (13,07 GiB) representa margem no pior ponto observado, antes de reservas do sistema. A série resumida não fornece o último valor exato nem o espaço livre utilizável atual de df. A API Hostinger independente tem último ponto às 00:00 UTC, 36.853.088.256 B. O relatório diário registra 33.823.203.328 B às 10:55 UTC, diferença negativa frente ao pico, sem comprovar tendência de crescimento contínuo. Há oscilações e quedas próximas de 00–02 UTC. Exigir df atual com espaço disponível e série recente antes de autorizar.

A leitura administrativa de host registrada em [BACKLOG](https://github.com/renan-barbosa-porto/oeste-desenvolvimento/blob/main/BACKLOG.md) às 03:33 UTC de 16/12 encontrou overlay2 ~17 GiB, mídia Hostinger ~15 GiB, pgvector ~1,5 GiB. Camadas criadas entre 13 e 14 UTC de 15/12 somaram 1.955.319.808 B alocados, deduplicados por cache-id. n8n 1.795.047.424 B, Financeiro 160.256.000 B e LEIA 16.384 B. Principal camada n8n 1.396.502.528 B, nascimento 13:37:23. Materialização de imagens é a contribuição predominante identificada. Não há evento histórico que prove o comando iniciador ou explique integralmente os 2,95 GB. Arquivos de mídia com mtime na janela somavam ~6,3 MB. Não houve exclusão. Compartilhamento de camadas impede somar tamanhos de imagens como consumo exclusivo por serviço.

RAM total observada 4.105.412.608 B (3.915 MiB), pico 3.463.532.544 B (3.303 MiB) às 14:15 UTC de 15/12. Margem aritmética no pico ~612 MiB. CPU local média 25,09%, máximo 100% na janela. Relatório diário aponta saturação persistente, com cobertura parcial; API Hostinger apresenta média 10,311%, máximo 26,79% em amostras efetivas mais espaçadas. Não há prova de capacidade garantida de CPU. LEIA tem 51 pontos parciais Docker para Evolution, DB e Redis. Picos amostrados de RAM ~333, 232 e 24,5 MiB respectivamente, CPU máxima 14,74%, 38,06% e 0,76%. Picos não necessariamente simultâneos. Não há série comparável completa para POD, Financeiro e demais serviços. Leitura direta de stats havia falhado na C.2.4.

A proposta anterior de 448 MiB e 0,30 vCPU não inclui proxy TLS privado. Reservando até 64 MiB e 0,05 vCPU para proxy dedicado, o teto seria 512 MiB e 0,35 vCPU. No pico histórico restariam ~100 MiB, insuficientes para reserva prudente. Não autorizar carga sem medir memória disponível, CPU/I/O e serviços durante janela representativa. Proposta de piso de reserva após limites de 256 MiB, sujeito a aprovação. Sem contratação adicional.

## Implementação offline

- `src/http-adapter.mjs` cria servidor sem abrir listener ao importar. Health live/ready, CORS HTTPS por origem exata, preflight restrito, corpo até 64 KiB, timeout total, concorrência limitada, rate limit por IP do socket e erros sanitizados. Atrás de proxy o IP é o do proxy. Aplicar também limites por usuário e organização no gateway autenticado antes do piloto. Timeout pode ocorrer após gravação. Repetir com a mesma chave de idempotência.
- `src/pocket-token-provider.mjs` recebe credenciais por organização via função injetada em memória. Autenticação por senha no PocketBase via HTTPS, valida collectionId, recordId, organização e verified. Renovação antecipada por novo login, coalescência, limite de entradas, timeout de consulta e falha fechada. Invalidate impede cache de requisição antiga após rotação. Nenhuma credencial real criada.
- `src/runtime.mjs` compõe os componentes sem iniciar listener. A implantação futura deverá injetar cofre, origens e readiness, vincular porta privada e configurar encerramento. Readiness padrão é apenas stub e deve ser substituído por verificação de dependências com timeout antes de uso.
- 8 testes novos PASS locais. Incluem HTTP, CORS, limites, falhas, rotação concorrente, TLS CA/hostname e restauração sintética cifrada. Não foram repetidos os ensaios C.2.3. Os testes existentes permanecem sujeitos ao CI automático.

## TLS privado e EasyPanel

Ensaio offline usa CA efêmera, certificado com SAN e HTTPS real em loopback. Certificado confiável passou, CA desconhecida e hostname incorreto foram rejeitados. Não houve teste no EasyPanel. Proposta de rede exclusiva Comercial com BFF, proxy TLS interno e PocketBase sem porta publicada. Proxy encaminha somente para PocketBase privado. BFF confia na CA privada por NODE_EXTRA_CA_CERTS, com SAN igual ao nome DNS interno e validação TLS ativa. Rotacionar CA/certificados com janela de sobreposição. Expor somente BFF pelo HTTPS do Traefik. Verificar suporte às redes e DNS internos na configuração real do EasyPanel e isolamento entre projetos antes de criar serviços. Se o painel não suportar essa topologia, manter NO-GO e revisar o desenho. Não desabilitar verificação TLS.

## Backup e recuperação

Destino proposto é arquivo cifrado exportado para armazenamento local do gestor fora da VPS, em disco já disponível, com chave mantida separadamente em cofre aprovado. A escolha do diretório, acesso, espaço e rotina de cópia ainda exigem confirmação do gestor. Não há destino externo comprovado ou serviço contratado. Backups apenas no volume da VPS não satisfazem o requisito.

Teste descartável `test/restore-synthetic.test.mjs` criou SQLite sintético em WAL, usou a API backup do SQLite e empacotou banco e arquivo. Cifrou com AES-256-GCM e chave efêmera, restaurou em diretório novo, conferiu SHA-256, integrity_check, valor e arquivo, e rejeitou tag incorreta. PASS local. O arquivo cifrado foi simulado em diretório temporário, sem transferência externa. O formato nativo PocketBase e restauração de pb_data completos no destino permanecem pendentes de ensaio específico. Para cópia integral de pb_data, parar somente a instância Comercial e copiar todo o diretório consistente, ou usar backup nativo validado. Incluir arquivos e configuração versionada, manter segredo fora do backup. Verificar checksum, recuperar em volume novo isolado, conferir integridade, arquivos, regras e autenticação. Meta proposta RPO 24 h e RTO 60 min, medir no ensaio.

## Política de sessões

JWT observado na C.2.4 de 3600 s, refresh com detecção de reutilização ativa e janela de 10 s. Inatividade e time-box nativos indisponíveis no plano exibido. O Comercial exige exp estrito, sessão existente e concessão vigente na RPC em toda requisição. Revogação da concessão ou remoção da sessão deve negar a próxima requisição após a autoridade candidata ser autorizada e aplicada. JWT pode continuar válido em outras aplicações até expirar. A política proposta permite sessão ativa até expiração/renovação enquanto houver sessão e concessão, sem garantia de bloqueio por inatividade. Um bloqueio por inatividade exigiria política específica e validação adicional, com aprovação do gestor. Não alterar Auth global. A RPC ainda não está aplicada ao Supabase operacional.

## Checklist de autorização e implantação futura

1. Confirmar df e tendência, consumo por serviço e pico de CPU/RAM, reserva após limites e impacto esperado. Aprovar destino externo, chave e retenção.
2. Aprovar explicitamente serviços temporários ou permanentes de HML, rede privada, domínio TLS e identidades técnicas exclusivas. Nenhum recurso criado nesta etapa.
3. Validar suporte de rede/DNS e CA no EasyPanel. Criar volume vazio Comercial, imagens fixadas e proxy privado. Conferir que não há porta PB publicada ou conexão ao POD.
4. Aprovar separadamente qualquer aplicação da autoridade SQL no Supabase ativo. Revisar proprietário SECURITY DEFINER, grants, RLS e rollback. Se não houver autorização, usar autoridade isolada de homologação e identidades sintéticas, com suas limitações.
5. Aplicar somente a migration Comercial no volume novo após autorização. Provisionar contas HML por organização em cofre, verificar organização e rotação, configurar BFF e readiness. Nenhuma flag de chat ativa.
6. Aceitação com duas organizações sintéticas, JWT inválido/expirado, revogação e desativação, RLS e acesso direto PB cruzado negados, admin limitado à organização, concorrência e idempotência, TLS inválido negado, CORS e limites. Medir p50/p95, erros, memória, CPU e I/O com 1, 5 e 10 clientes apenas em HML autorizado.
7. Restaurar backup nativo em volume novo, validar checksum, integridade e isolamento, medir RPO/RTO. Em falha fechar entrada do Comercial, parar seus serviços, preservar volume e logs, retornar imagem e volume compatíveis. Reconciliar gravações posteriores antes de reabrir. Nenhuma limpeza de recursos compartilhados.

## Decisão

GO para revisão do código offline e planejamento. NO-GO para implantação e operação. Pendentes df atual e atribuição completa do consumo por serviço, reserva de capacidade, validação da topologia no EasyPanel, destino externo confirmado e restauração nativa PocketBase, autorização de acesso e política de sessão. O ensaio TLS e a recuperação sintética demonstram mecanismos locais, sem comprovar o destino. Acesso ao Supabase operacional permanece inalterado.
