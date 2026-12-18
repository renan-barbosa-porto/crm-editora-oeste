# COMERCIAL C.2.4 — Infraestrutura segregada

Preparação em 16/12/2026. Base examinada `8dbd8f6c5280d94dadadfc7a47a0f6403ed10aa3`, [C.2.3](HOMOLOGACAO-C2.3.md). Nenhuma implantação, migration, credencial, consulta fiscal, mensagem ou OS executada. PR permanece em rascunho.

## Capacidade e escolha

Hostinger VPS KVM 1, ID 882039, 1 vCPU, 4096 MB RAM, 51200 MB disco conforme API. Resumo de 15–16/12, 49 amostras, última às 00:00 UTC de 16/12. CPU média 10,311%, máxima 26,79%, última 9,1%. RAM média 2.348.683.180 bytes, máxima 3.083.423.744, última 2.259.718.144. Disco mínimo 33.902.358.528 bytes, último/máximo 36.853.088.256, aumento de 2.950.729.728 bytes na janela. A causa e continuidade do crescimento precisam ser verificadas antes do piloto. Se 51200 MB corresponderem a 50 GiB, o uso é aproximadamente 34,3 GiB e a folga 15,7 GiB. Confirmar unidade e espaço efetivamente disponível no host.

A listagem Docker mostra Evolution API, PostgreSQL e Redis, PocketBase de homologação de impressão, Financeiro, n8n, MCP e EasyPanel ativos. LEIA coleta periodicamente conforme a Caixa. Os seis snapshots individuais solicitados falharam no diagnóstico Docker, portanto não há atribuição confiável de consumo por serviço. As métricas agregadas não representam reserva garantida nem picos simultâneos.

Opção proposta de menor custo incremental de infraestrutura é um novo serviço PocketBase Comercial na VPS existente, com volume exclusivo, e um serviço BFF Node separado. Sem contratação prevista. O piloto depende da folga confirmada e de destino de backup já disponível. Não usar banco, volume, credenciais, imagem de dados ou identidade do POD. Uma VPS adicional oferece maior isolamento de falha e custo adicional, fora da autorização atual. A instância compartilharia host e ponto único de falha.

Orçamento inicial estimado para baixa concorrência, sujeito a medição

| Componente | RAM estimada | Limite inicial | CPU máxima proposta |
| --- | --- | --- | --- |
| PocketBase Comercial | 128–256 MiB | 256 MiB | 0,15 vCPU |
| BFF Comercial Node 22+ | 64–128 MiB | 192 MiB | 0,15 vCPU |
| Total incremental | 192–384 MiB | 448 MiB | 0,30 vCPU |

A soma dos limites com a RAM máxima observada deixa cerca de 0,6 GiB de margem se a capacidade efetiva for 4 GiB. Não há garantia de disponibilidade sob carga. Reserva inicial de disco de 1 GiB para dados e temporários do Comercial é uma hipótese, a revisar pelo tamanho dos anexos e crescimento. Backups externos precisam de capacidade separada. No ensaio C.2.3 os 229 MiB de RSS e 44 MB temporários incluíram processos locais de teste e não medem o piloto. Não iniciar se a tendência projetar esgotamento em 30 dias ou se a reserva de RAM não estiver disponível durante os picos. Monitorar CPU, memória, disco, I/O e latência dos serviços existentes durante janela representativa.

## Desenho EasyPanel

- Projeto/serviços próprios `comercial-hml`, imagem versionada e digest fixado. PocketBase 0.36.0 com volume exclusivo montado em `/pb/pb_data`, uma réplica, sem escala horizontal sobre SQLite. BFF Node 22+ em contêiner separado, listener e adaptador HTTP ainda a preparar antes de deploy. O handler atual não abre porta.
- Traefik/EasyPanel termina HTTPS com certificado válido no domínio de homologação a aprovar. Expor apenas BFF e health mínimo. PocketBase sem porta publicada, rede privada exclusiva de comunicação com BFF, administração acessível somente por canal administrativo restrito. O cliente atual exige origem HTTPS para PocketBase. Prever TLS interno com CA confiável ou proxy HTTPS privado, sem desativar validação. Verificar viabilidade no EasyPanel antes de autorizar. Saída HTTPS do BFF para Supabase.
- CORS somente para origens aprovadas, nunca curinga. BFF valida JWT e RPC por requisição, limites de corpo 64 KiB e paginação até 50. Planejar rate limit por usuário e organização, timeout, limites de concorrência e logs sem tokens ou dados pessoais. Respostas no-store. Definir limites no gateway e no adaptador antes do piloto.
- Health de processo e prontidão de dependências separados, sem dados sensíveis. Alertar para OOM, disco e falhas sem modificar LEIA. Configurar reinício com atraso e política de atualização de uma réplica. Não alterar rotas ou serviços existentes.

## Supabase Auth — leitura real

Painel [Sessions](https://supabase.com/dashboard/project/bfxghpdwbpmctfbigpoz/auth/sessions), projeto Renan-ai, consultado em 16/12/2026. Expiração de access token 3600 s. Detecção e revogação de refresh potencialmente comprometido habilitada, intervalo de reutilização 10 s. Controles de sessão única desligado e campos time-box e inactivity em 0, exibidos como never e desabilitados. Painel informa disponibilidade da configuração de sessões no Pro ou superior. Nenhum ajuste efetuado. O valor exibido não comprova bloqueio imediato por inatividade.

Logout/revogação de refresh não invalida por si só todo JWT já emitido. O candidato C.2.3 consulta a existência da sessão e a concessão pela RPC em cada requisição e verifica exp estritamente. A RPC candidata ainda não está aplicada no projeto ativo. Validar revogação, desativação e tempo efetivo de sessão no destino autorizado. Política adicional de inatividade imediata exigiria decisão e implementação específica do Comercial. Não alterar Auth global.

## Identidades técnicas

Planejar uma conta `commercial_services` por organização, com organization_id imutável por API, conta verificada e regras de list/view/create restritas ao organization_id autenticado. Update/delete e administração bloqueados. Proibir superusuário no BFF e testar coleção de origem, expiração e assinatura validada pelo PocketBase. O token técnico nunca vai ao navegador. Os tokens atuais não existem nesta etapa.

O provedor `token(orgId)` ainda precisa de implementação operacional e testes. Provisionamento futuro por operador autorizado em canal administrativo restrito, com segredo aleatório por conta em cofre dedicado ao Comercial. Verificar organização da identidade antes de emitir token, renovar antecipadamente com bloqueio por organização e cache somente em memória. Aplicar rotação com nova identidade equivalente, teste de acesso e de negação cruzada, troca atômica e revogação da anterior. Registrar IDs e horários sem segredos. Em incidente, bloquear a conta e invalidar tokens conforme mecanismos comprovados no piloto. Nunca reutilizar credenciais POD.

## Backup e rollback

Usar backup nativo consistente do PocketBase ou cópia integral do volume com processo parado. Incluir banco, arquivos e configuração versionada sem segredos. Criptografar e transferir a destino externo autorizado com acesso restrito. Definir retenção inicial de 7 diários e 4 semanais conforme espaço disponível. Monitorar sucesso e idade do último backup. Meta proposta RPO 24 h e RTO 60 min, sujeitos a ensaio. Antes de migração, gerar cópia consistente e verificar checksum.

Restaurar em volume novo e instância descartável isolada com a mesma versão. Validar abertura do SQLite, integridade, contagem, arquivos, identidade e regras de isolamento. Registrar duração e evidências. Nunca restaurar sobre POD. Para rollback parar somente o Comercial, preservar volume e logs, retornar imagem e volume anteriores compatíveis, validar prontidão e manter entrada bloqueada até aprovação. Não depender de down migration destrutiva. Se houver dados novos, preservar cópia e reconciliar antes de reabrir.

## Sequência futura de homologação

1. Obter autorização específica para criar serviços, rede, TLS, volume e segredos no Comercial HML. Confirmar folga e backup externo.
2. Criar volume vazio exclusivo e imagem fixada. Inspecionar hashes. PocketBase executa migrações pendentes no serve, portanto montar somente `commercial-core/pocketbase/001_commercial_schema.js` com nome válido de migration na imagem Comercial após revisão. Nunca incluir `pocketbase/migrations` do POD ou apontar para banco ativo.
3. Fazer snapshot consistente do ambiente recém-criado antes de alterações subsequentes. Aplicar schema apenas na instância Comercial segregada autorizada. Conferir coleções, índices e regras.
4. Autorizar separadamente a aplicação da SQL candidata no Supabase compartilhado, pois cria objetos no projeto ativo. Nesta etapa não aplicar. Antes disso revisar dependências, proprietário SECURITY DEFINER, search_path, grants, RLS e rollback específico. Nenhuma alteração de perfis ou sessão sem autorização.
5. Provisionar identidades HML dedicadas para duas organizações sintéticas, configurar BFF e validar TLS, origem e limites. Manter flags e integração de chat inativas.
6. Testar e registrar resultados abaixo. Reverter se falhar. Não habilitar operação comercial antes de novo GO.

## Testes de aceitação propostos

| Área | Critério |
| --- | --- |
| Autenticação | Token inválido, expirado, sessão removida e usuário desativado negados. Renovação válida funciona. |
| Autorização | Sem concessão negado, revogação efetiva na próxima requisição, admin restrito à organização. RPC sem acesso anon e proprietário verificado. |
| Isolamento | Duas organizações, consultas e gravações cruzadas negadas no BFF e diretamente no PocketBase. Verificar RLS de profiles, conversations, whatsapp_contacts e user_instance_permissions com usuários sintéticos autorizados. |
| Concorrência | Duas requisições com mesma chave produzem uma oportunidade e proposta. Conteúdo divergente retorna 409. Repetição recupera falha parcial. |
| Desempenho | Em HML autorizado, medir p50/p95, erros, memória e CPU com 1, 5 e 10 clientes sintéticos. Meta inicial p95 menor que 1 s em leituras e zero erros inesperados, sem impacto observável nos serviços existentes. Ajustar com medição. |
| Recuperação | Restaurar em volume novo, verificar integridade e isolamento, medir RPO/RTO e ensaiar retorno à versão anterior. |
| Segurança | TLS válido, administração privada, CORS restrito, limites de corpo e frequência, ausência de segredos nos logs. |

## Decisão

GO para desenho e preparação documental. NO-GO para implantação ou operação até autorização específica, confirmação de recursos por serviço e tendência de disco, solução TLS privada, adaptador HTTP e provedor de tokens validados, backup externo recuperável e política de sessão aceita. A homologação real exige autorização explícita também para qualquer SQL no projeto Supabase ativo. Não foram repetidos os 17 testes offline nem o ensaio C.2.3, pois não houve alteração de código.

## Referências técnicas

- [PocketBase migrations](https://pocketbase.io/docs/js-migrations/)
- [PocketBase produção e backup](https://pocketbase.io/docs/going-to-production/)
- [PocketBase regras](https://pocketbase.io/docs/api-rules-and-filters/)
- [Supabase sessões](https://supabase.com/docs/guides/auth/sessions)
- [Supabase logout](https://supabase.com/docs/guides/auth/signout)
