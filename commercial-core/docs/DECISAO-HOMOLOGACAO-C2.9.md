# COMERCIAL C.2.9 — Decisão de homologação

Base `e7be4c058e77f7a726e9fd2aa46714869f0f9b26`. Revisão estática e ensaios adversariais locais, infraestrutura e metadados somente em leitura em 17/12/2026. O mesmo assistente revisou a implementação anterior. Recomenda-se revisão por outro responsável para liberação formal.

## Achados e correções

| Achado | Evidência e tratamento |
|---|---|
| Redirecionamento HTTP | Em ensaio descartável, PocketBase 0.36.0 original seguiu um 307 de HTTPS para HTTP em outra porta do mesmo host e entregou Authorization e apikey ao receptor. Risco alto se a origem de identidade redirecionar. |
| Correção | `pocketbase-runner/` compila um único binário com PocketBase 0.36.0, desabilitando redirecionamentos do cliente HTTP padrão usado por JSVM. O hook exige marcador do runner e falha fechado com binário original. A resposta 3xx resulta em 503. Sem novo processo permanente. A política afeta outras chamadas HTTP padrão desse binário. Avaliar integrações dependentes de redirects antes de uso. |
| Rotas | A expressão antiga aceitava caixa alterada na rota de conversa. Corrigida a expressão. Adicionado guard de referência para origens HTTPS exatas e preflight limitado à rota, sem encaminhar OPTIONS. Testes locais com alvos HTTP brutos, caminhos codificados, traversal e rotas nativas negaram encaminhamento. O guard ainda precisa ser integrado a um gateway real. |
| Migrações | 001 cria coleções e índices, 002 bloqueia regras nativas e login técnico legado. Aplicar em sequência somente em volume novo. Superusuário ignora regras, portanto console e porta direta exigem isolamento de rede. |
| Autorização | RPC confere sessão e concessão, RLS e vínculo por instância são necessários em cada consulta. Falha fechada e chaves únicas preservadas. BFF permanece contingência. |

O ensaio de redirecionamento usou credenciais exclusivamente sintéticas. `test/c29-redirect.test.mjs` comprova negação no runner e falha fechada no binário original. `test/c29-gateway-guard.test.mjs` exercita política e HTTP local. O teste integrado Goja foi executado novamente pela alteração do runtime e passou. O ensaio real local C.2.8 também passou com o novo binário, incluindo Auth, RPC e RLS. Nesta rodada curta, 20 fluxos por nível, p95 de 49/109/171 ms com 1/5/10 concorrentes, RSS agregado 418 MiB incluindo banco e Auth locais. Esses valores não representam capacidade da VPS.

## Infraestrutura observada

Hostinger KVM 1, 1 vCPU, 4096 MiB nominais. Resumo do provedor até 00:00 UTC registrou CPU média 10,591% e máxima 14,61%. LEIA local tem cobertura parcial de 284 pontos entre 16/12 11:55 e 17/12 11:30 UTC, CPU média 26,92%, máximo 100%, último 23,08%. RAM total local 3915 MiB, último uso 2523 MiB, pico 2777 MiB. Disco total local 50.884.108.288 B, uso último 35.960.434.688 B, diferença aritmética 13,90 GiB. Uso cresceu 1.687.924.736 B na janela e recuou ligeiramente do pico de 10:05 UTC. Espaço efetivamente disponível, reservas e I/O instantâneo seguem sem comprovação por df e métricas do host.

Amostras pontuais Docker indicaram Evolution 272,5 MiB, POD HML 27,59 MiB, Financeiro 71,23 MiB, n8n 440,8 MiB e gateway MCP 92,07 MiB. DB Evolution não respondeu à consulta. BlockIO retornado é acumulado, sem taxa instantânea ou latência. Os picos não são simultâneos. Não houve teste de carga na VPS.

Proposta para eventual HML de baixa carga, uma réplica, teto 256 MiB e 0,20 vCPU, volume exclusivo inicial de 1 GiB. Margem aritmética no pico local 3915 - 2777 - 256 = 882 MiB. No pico histórico de 3303 MiB a margem seria 356 MiB. Isso não garante disponibilidade futura. Reservar espaço para imagem, temporários e backup, confirmar I/O e memória disponível em janela representativa.

EasyPanel e Traefik estão em execução, assim como os serviços MCP gateway e gateway HML. O código do gateway MCP é FastMCP OAuth, limitado a usuário e cliente próprios. Não há evidência de que aceite proxy comercial genérico. Os Workers Cloudflare consultados são CRM e Studio. Nenhum DNS comercial-hml.editoraoeste.com.br ou rota de Worker na zona foi encontrado. Os conectores disponíveis só expõem estado dos contêineres e estatísticas pontuais, sem inspeção de redes, portas publicadas ou configuração de roteamento. A topologia sem serviço adicional permanece sem comprovação. Não alterar gateway MCP, CRM ou serviços existentes.

Proposta condicionada é um único PocketBase Comercial em rede privada, volume exclusivo, Traefik com hostname HML aprovado e TLS válido. Encaminhar apenas rotas do guard, com acesso direto à origem bloqueado. Confirmar suporte do gateway existente à política e integração do guard sem serviço permanente adicional. Se não suportar, manter NO-GO e revisar topologia. Campos raw do Cloudflare podem ter normalização básica, logo testar também na origem. O guard não configura TLS, limites ou firewall.

## Supabase e armazenamento

Metadados do projeto WhatsApp mostram profiles, conversations, whatsapp_contacts e user_instance_permissions com as colunas do contrato e RLS habilitada. No Renan-ai, nenhuma dessas colunas foi encontrada. Políticas reais de conversas e contatos usam perfil, organização, atribuição e acesso à instância. O trigger estrutural protege organização e papel de perfis. A RPC candidata usa profiles.organization_id diretamente, enquanto o helper operacional usa COALESCE com id. Perfil sem organização será negado pela candidata, exigindo resolução explícita no teste. Não foram consultadas linhas de clientes ou alteradas políticas.

Alternativa mínima para HML é executar GoTrue, PostgreSQL e PostgREST descartáveis com dados sintéticos fora da VPS, conforme `integration/c28-goja-real-auth.mjs`. Prover endpoint HTTPS confiável somente com conectividade segura autorizada. Reproduzir políticas reais relevantes em fixtures isoladas e testar duas organizações, concessão, revogação e contatos. O harness C.2.8 demonstrou componentes reais com RLS sintética. A homologação em rede exige aprovação específica e acesso de teste. Renan-ai e WhatsApp são operacionais e não receberão SQL, usuários ou alterações de sessão.

Cloudflare R2 retornou 403, código 10042, solicitando habilitação. Nenhum produto foi habilitado. Hostinger lista dois backups de VPS, último em 12/12, úteis para recuperação de host e sem prova de exportação consistente da aplicação. Destino externo contratado para arquivos individuais não foi confirmado. A opção proposta é armazenamento já disponível do gestor fora da VPS, após confirmação de caminho, espaço e custódia. Cifrar com chave separada em cofre, verificar hash após transferência, testar restauração do ZIP nativo em volume novo. RPO 24 h e RTO 60 min são metas propostas.

## Requisitos e sequência futura

1. Obter leitura autorizada de `df -B1 --output=size,used,avail,target /`, `free -b`, `vmstat 1 5` e, se disponível, `iostat -dx 1 5`. Conferir redes e portas publicadas de Traefik e do futuro serviço com inspeção limitada, sem variáveis de ambiente ou segredos. Confirmar capacidade durante picos, orçamento de disco e ausência de interferência.
2. Confirmar armazenamento externo existente, acesso, retenção, cofre da chave e teste de restauração. Confirmar endpoint de autoridade de teste isolada alcançável com TLS. Aprovar domínio, certificado e origens exatas.
3. Após autorização específica, construir o runner com Go 1.25.8, `go build -mod=readonly -trimpath` em `commercial-core/pocketbase-runner`. Fixar digest. Montar somente 001 e 002, nessa ordem, em volume Comercial vazio. Configurar rede privada e entrada fechada. Desabilitar exposição de console, APIs nativas, portas e domínios alternativos.
4. Configurar TLS e guard com métodos e rotas explícitos, CORS, limite de corpo 64 KiB, timeout, concorrência e taxa por identidade validada e organização. Não registrar JWT, contatos ou segredos. Logs mínimos de status, duração, erros e contadores. Monitorar memória, CPU, I/O, disco e falhas de backup.
5. Validar externamente com requisições sintéticas de caminhos brutos e codificados, métodos alternativos, console, coleções e acesso direto à origem. Testar Auth/RPC/RLS, revogação, isolamento, concorrência, idempotência, PDF e restore. Interromper diante de qualquer desvio. Nesta etapa não executar carga na VPS.
6. Rollback da HML fecha a entrada, para somente o Comercial, preserva volume e evidências e retorna ao par imagem/volume compatível. Restaurar backup em volume novo, validar integridade e autorização antes de reabrir. BFF permanece preservado. Não executar down destrutivo.

## Decisão

**NO-GO para primeira implantação em HML e operação.** GO para código corrigido e preparação offline. Faltam comprovação de gateway e rede sem bypass, capacidade atual de I/O e espaço disponível, destino externo com custódia, autoridade isolada alcançável e aprovação específica do gestor. Nenhum merge, deploy, migration ativa, credencial produtiva, mensagem ou OS foi realizado.

Referências [JSVM HTTP](https://pocketbase.io/docs/js-sending-http-requests/), [implementação v0.36.0](https://github.com/pocketbase/pocketbase/blob/v0.36.0/plugins/jsvm/binds.go), [normalização Cloudflare](https://developers.cloudflare.com/rules/normalization/how-it-works/), [ambiente local Supabase](https://supabase.com/docs/guides/local-development).
