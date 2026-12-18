# COMERCIAL C.2.27 — Diagnóstico administrativo da VPS e revisão independente

Data: 17/12/2026. PR #2 existente, aberta em rascunho. HEAD documental de referência: `bb23ac706cdcf5b1297825cfdc5993106295960f`. Código funcional preservado: `346735579750df551ca4b721aaf2667d5ec813e5`. CI C.2.26 [50191272650 — PASS](https://github.com/renan-barbosa-porto/crm-editora-oeste/actions/runs/50191272650). Nenhuma alteração operacional ou de código; não foram repetidos testes.

Consultar [C.2.19](COMERCIAL-C2.19-ENCAMINHAMENTO-REVISAO.md), [C.2.25](COMERCIAL-C2.25-CONSOLIDACAO-TECNICA.md) e [C.2.26](COMERCIAL-C2.26-CAPACIDADE-RECUPERACAO.md).

## 1. Resultado do diagnóstico read-only

### Capacidade e tendência

Hostinger VPS 882039, KVM 1, ativa, Ubuntu 24.04 com EasyPanel, 1 vCPU, 4096 MiB RAM e 51200 MB nominais de disco.

Na API Hostinger `vps_virtual-machines_metrics`, a janela diária retornou 47 pontos de 5 min entre 17/12 00:30 UTC e 18/12 00:00 UTC; a janela mensal tinha resolução de uma hora, cobrindo 18/11–17/12. A amostra mais recente foi 18/12 00:00 UTC (17/12 20:00 em Campo Grande).

| Indicador | Evidência Hostinger | Limite da evidência |
|---|---|---|
| CPU | Último ponto 10,98%; máximo da janela diária 16,71%; máximo mensal por hora 30,835%; throttling = 0 nos pontos retornados. API de snapshots de processos por CPU alto retornou lista vazia. | A lista vazia significa que não há snapshot elegível registrado, não que nunca houve pico. C.2.10 documentou amostra de CPU até 100%. |
| RAM | Último uso 2.472.001.536 B (~2,30 GiB); pico diário 2.860.609.536 B (~2,66 GiB); pico mensal `used_max` 3.333.537.792 B (~3,10 GiB) de 4 GiB. | A API não mostra MemAvailable, `free`, cache recuperável nem swap. Não prova memória livre. |
| Disco | Último uso reportado 36.584.378.368 B (~34,07 GiB); pico mensal 38.367.625.216 B (~35,74 GiB). A série subiu de 23.562.153.984 B (~21,94 GiB) em 18/11 para o ponto mais recente: +13,02 GB; houve pico ~14,81 GB acima do início e redução parcial depois. | É uso agregado do host, não espaço livre do filesystem nem consumo por serviço. Causa e composição do crescimento continuam desconhecidas. |

O último `df` direto documentado na C.2.10 mediu 50.884.108.288 B no filesystem e é antigo. Subtrair dele o uso agregado atual sugeriria aproximadamente 14,3 GB livres, mas isso **não é medição válida do espaço livre atual**. O endpoint Hostinger não entrega `df`, swap ou atribuição por arquivo. Não há leitura de tamanho de imagens, camadas, volumes, logs, diretórios temporários ou backups locais. Não houve exclusão, limpeza ou varredura de escrita.

### Containers, CPU e I/O

Snapshots read-only do Docker (amostras instantâneas sem janela histórica):

| Serviço | CPU no instante | RAM no instante | Block I/O reportado |
|---|---:|---:|---:|
| Traefik | 0,01% | 40,45 MiB | 236 MB / 0 B |
| PocketBase de teste do POD | 0,00% | 36,93 / 256 MiB | 44,6 MB / 3,08 MB |
| Financeiro | 0,06% | 70,71 / 256 MiB | 312 MB / 32,8 kB |
| Evolution API | 0,01% | 182,5 MiB | 346 MB / 33,4 MB |
| PostgreSQL Evolution | 0,52% | 165,3 MiB | 1,5 GB / 353 MB |
| n8n | 0,28% | 438,8 MiB | 507 MB / 1,33 GB |
| FFmpeg transcoder | 0,00% | 31,92 / 512 MiB | 319 MB / 41 kB |
| Hostinger media service | 0,00% | 71,46 MiB | 1,05 GB / 1,45 GB |
| MCP Gateway | 0,00% | 88,54 MiB | 199 MB / 0 B |
| MCP Auth | 0,00% | 2,47 MiB | 47,4 MB / 12,3 kB |

Os contadores Block I/O são cumulativos no ciclo de vida do container e não informam throughput, IOPS, latência ou ocupação em disco. A API de containers listou imagens/status e alguns containers encerrados, mas não forneceu tamanhos. Serviços ativos incluem EasyPanel, Traefik, Evolution, PostgreSQL/Redis, n8n, Financeiro, FFmpeg/media, MCP e PB de teste do POD; serviço Comercial não consta. As amostras não representam picos nem autorizam extrapolação.

## 2. Segurança, Docker e ingresso

### Firewall da VPS

A leitura `vps_virtual-machines_get` reporta firewall group ID `387977`; `vps_firewall_get` identifica `Editora-Oeste-Producao`, `is_synced=false`, com regras declaradas:

- TCP/22 de qualquer origem.
- TCP/80 de qualquer origem.
- TCP/443 de qualquer origem.

Como o grupo está marcado não sincronizado, as regras declaradas não provam quais regras estão efetivas no host. Se o acesso SSH amplo estiver vigente, o impacto é relevante. Não ativar, sincronizar nem alterar o firewall nesta etapa. É necessária confirmação administrativa read-only da firewall realmente aplicada e das regras do host.

### EasyPanel, Traefik, portas e redes

EasyPanel e Traefik estão ativos; o gateway MCP limitado só informa estado e lista de serviços/containers. A tentativa ao endpoint read-only Hostinger `vps_docker_list` retornou `INVALID_ARGUMENT`; assim, não foram obtidos mapeamentos publicados, binds, nomes de rede, router rules, middlewares, domínio, TLS ou conteúdo de configuração. Não ler `docker-compose` que possa expor segredos. Não foi possível provar se a API nativa, admin, portas alternativas ou IP de origem podem ser acessados externamente.

O runner C.2.24.1 provou em CI sintético que o guard bloqueia rotas nativas/admin na requisição que passa pelo próprio runner. Isso não prova filtro efetivo no EasyPanel/Traefik nem bloqueio de acesso direto ao container/origem.

### Viabilidade do PocketBase único

A topologia de menor custo segue candidata: um runner PocketBase Goja, volume/identidade/rede Comercial exclusivos, sem porta de host publicada, alcançável só pelo Traefik; hostname dedicado com HTTPS; encaminhamento apenas de caminhos/métodos permitidos; projetos Auth/RPC/RLS de homologação isolados e sintéticos. O BFF Node fica como contingência, não como segundo processo ativo.

O custo incremental previsto é R$ 0, sem contratação. A implementação e ensaio em CI são compatíveis com essa topologia, mas o ambiente real não foi inspecionado o suficiente para concluir isolamento seguro. RAM de pico e tendência de disco reforçam risco de interferência com WhatsApp, LEIA, Financeiro, POD e outros serviços. **Adequação operacional do runner único não comprovada.**

## 3. Recuperação e rollback

C.2.26 comprovou em CI `50191272650 PASS` backup/restauração consistente de SQLite sintético, hash SHA-256, `PRAGMA integrity_check` e reconstrução limpa, apenas em diretórios temporários. Não cobre anexos/arquivos, volumes da VPS, secrets, certificados, gateway, restauração operacional ou RTO. Como homologação inteiramente sintética e descartável, C.2.11 dispensa backup externo periódico se reconstrução/restauração local forem reproduzíveis; a prova C.2.26 satisfaz a parte SQLite sintética, mas não valida pacote integral de configuração/arquivos da aplicação. Para produção seguem necessários backup externo cifrado, chave separada e restauração externa testada.

Rollback futuro: desligar/remover apenas a rota/serviço Comercial segregado, reverter DNS dedicado se criado, preservar logs e volume até decisão de descarte, recuperar o schema/fixture pelo procedimento C.2.26 e confirmar saúde dos serviços preexistentes. Nada disso foi executado.

## 4. Revisão independente

A PR #2 está aberta/draft e no HEAD de referência informado. Reviews formais: **zero**; reviewers solicitados: nenhum. As 18 mensagens na discussão da PR vieram apenas de `renan-barbosa-porto`, autor da PR. C.2.19/C.2.26 não identificam responsável distinto. A integração disponível não oferece listagem completa de colaboradores para selecionar um revisor elegível. Não existe candidato autorizado comprovado, portanto nenhum pedido de review foi enviado. O pacote C.2.19 permanece pronto para encaminhamento quando o gestor indicar um login autorizado, distinto do implementador.

## 5. Leituras exatas ainda necessárias

Pelo acesso administrativo da VPS ou um canal MCP explicitamente read-only, disponibilizar (saída com tokens/envs/segredos redigidos):

1. `df -hT`, `free -h`, `swapon --show`, `vmstat 1 5` e `iostat -xz 1 5` (ou equivalente) em horário representativo.
2. `docker system df -v`; ocupação por diretório/volume em `/var/lib/docker` e caminhos de app/backup/log com `du -x` read-only; tamanhos e rotação de logs. Preservar arquivos; não executar prune/truncate/remove.
3. Portas e binds reais (`ss -lntup`), redes e endpoints Docker, published ports e associação de routers do Traefik. O `docker inspect` deve redigir variáveis de ambiente/labels secretas e manter apenas redes, mounts, portas, labels de rota e TLS necessários à revisão.
4. Estado efetivo do firewall group e firewall local, incluindo se SSH 22 está acessível publicamente e se as regras Hostinger foram sincronizadas.
5. Leitura da configuração efetiva do EasyPanel/Traefik para hostname/routers, HTTPS/certificado, middlewares de método/path/CORS/limites e porta do serviço PB. Depois, evidência não destrutiva de que host/rota nativos/admin e IP:porta do origin falham, sem publicar novo serviço.

O endpoint disponível para `vps_docker_list` falhou com `INVALID_ARGUMENT`; os demais endpoints acessíveis não substituem essas saídas do SO. A Hostinger API expõe métricas agregadas e firewall de provedor, não terminal de VPS. O shell anunciado como `hosting_shell_run` é para contas de website Shared/Cloud e não foi usado na VPS.

## 6. Decisão

**GO para pedir ao administrador as leituras acima e para encaminhar o pacote C.2.19 quando houver um revisor independente autorizado. NO-GO para solicitar autorização de implantação/homologação na VPS neste momento.**

Bloqueios críticos: causa e uso atual do disco; memória disponível/swap e I/O; configuração efetiva de firewall (grupo não sincronizado); redes, ports/binds e políticas Traefik; TLS/DNS e bypass; margem sob picos; indicação do revisor autorizado. O teste C.2.26 fecha somente a restauração sintética SQLite. Depois de fechar os gates, ainda será necessária autorização específica do gestor para qualquer implantação. PR #2 continua draft. BFF, serviços existentes e trabalhos paralelos preservados.
