# COMERCIAL C.2.30 — Diagnóstico administrativo read-only da VPS

Data: 18/12/2026. Continuação exclusiva da PR #2 de `renan-barbosa-porto/crm-editora-oeste`. HEAD confirmado antes desta atualização: `a550a9611ee273548522919d80540ec88430f699`. Código Comercial validado `346735579750df551ca4b721aaf2667d5ec813e5` e CI C.2.24.1 `50185247013` permanecem preservados.

## Método

A coleta foi executada pelo Console Web do hPanel, em sessão administrativa existente, com comandos de consulta somente leitura. Não houve alteração de firewall, Docker, arquivos, serviços, configurações, credenciais ou código. Não foram executados limpeza, instalação, reinício, deploy ou sincronização de regras.

Foram consultados filesystem, memória, swap, amostras de CPU/I/O, uso agregado do Docker, logs, sockets em escuta, serviços e redes Docker, regras locais de firewall e a configuração declarada no hPanel.

## Capacidade e armazenamento

| Medida | Resultado observado | Limite |
| --- | --- | --- |
| Raiz | `/dev/sda1`, ext4, 48 GiB; 34 GiB usados, 14 GiB disponíveis (72%) | Snapshot; mounts overlay repetem os mesmos valores do filesystem e não devem ser somados |
| Memória | 3,8 GiB total; 2,3 GiB usada; 162 MiB livre; 1,8 GiB em cache; 1,5 GiB disponível | Snapshot, sem janela de carga representativa |
| Swap | 0 B | Sem reserva de swap |
| CPU/I/O | Nas amostras curtas, CPU idle ficou entre 86% e 91%, iowait entre 0% e 0,06%, e steal entre 9% e 11% nas duas amostras mais recentes | Poucos segundos; o steal pode sinalizar contenção do host, mas não mede capacidade sustentada |

### Docker e crescimento do disco

`docker system df` mostrou:

- 30 imagens: 7,606 GB, dos quais 549 MB recuperáveis.
- 51 containers: 28 ativos; 840,7 MB em camadas graváveis.
- 5 volumes locais: 2 ativos; 1,622 GB.
- Build cache: 0 B.

`du -xhd1 /var/lib/docker` informou 27 GB no total. Entre os subdiretórios listados estavam `overlay2` 8,9 GB, `buildkit` 17 MB, `containers` 70 MB, `image` 32 MB, `swarm` 124 MB e `volumes` 180 KB. A soma dos itens visíveis não reconcilia com o total informado por `du` nem com o inventário do Docker. `docker system df -v` indicou um volume de 1,571 GB e `oeste-studio-hml_pgdata` de 49,19 MB. A contabilização de volumes/overlays precisa ser reconciliada; não atribuo a diferença a dados órfãos ou removíveis.

O restante de `/var/lib`, excluindo Docker, somou 513 MB; `/var/lib/apt` ocupou 447 MB. `/var/log` ocupou 171 MB, incluindo 128 MB em journal e 14 MB em sysstat. `/var/lib/docker/containers` ocupou 70 MB; o maior log individual listado tinha cerca de 7,6 MB. Os logs observados não explicam o crescimento mensal aproximado de 13 GB, cuja causa permanece desconhecida.

## Rede, serviços e firewall

`ss -lntup` encontrou listeners em todas as interfaces IPv4/IPv6 para:

- TCP 22 (SSH), 80 e 443 (Traefik), 3000 (EasyPanel).
- TCP 2377 e 7946, UDP 4789 e 7946 (Docker Swarm).

`docker ps` confirmou Traefik publicando 80/443 e EasyPanel publicando 3000 em IPv4 e IPv6. A consulta `docker node ls` mostrou um único nó, `srv882039`, em estado Ready/Active e como Leader, com Engine 28.3.2. `docker service ls` não listou serviço Comercial; foram listados 17 serviços existentes. Durante a coleta, `eo-whatsapp-hml-api` e `eo-whatsapp-hml-redis` apareciam com 0/1 réplicas; isso é um snapshot e não foi interpretado como falha ou incidente. Como o Swarm tinha um único nó, não havia outro nó Swarm dependendo das portas de comunicação entre nós nesta amostra. Isso não comprova que seja seguro sincronizar o firewall: a aplicação das regras pode alterar o acesso externo ao EasyPanel na porta 3000 e a outros listeners. As redes listadas incluem redes Swarm do EasyPanel e WhatsApp HML, além de redes bridge do Oeste Studio HML. A existência e os nomes das redes não comprovam isolamento ou roteamento efetivo.

No firewall local, UFW informou `inactive`; `iptables` mostrou política INPUT ACCEPT, FORWARD DROP e cadeia DOCKER-USER vazia; `ip6tables` mostrou INPUT ACCEPT. O `nft list ruleset` exibiu cadeias associadas ao Docker. Esses dados não demonstram bloqueio de ingresso na borda do provedor.

A leitura somente de consulta da API Hostinger confirmou que a VPS está associada ao grupo `Editora-Oeste-Producao` (`firewall_group_id=387977`) e que `is_synced=false`. A API lista três regras explícitas: Accept TCP/22, TCP/80 e TCP/443 para Any. No hPanel, o grupo aparece ligado, com o aviso **“Alterações não aplicadas”**; a interface mostra também uma regra final Drop Any. Não cliquei em **Aplicar alterações** nem chamei endpoints de escrita/sincronização. A configuração efetiva no provedor permanece sem comprovação. Não foi feita varredura externa.

Assim, as portas 3000 e do Swarm aparecem em bind amplo enquanto o estado efetivo do firewall do provedor segue indeterminado. Este achado impede homologação até a verificação administrativa apropriada.

## Pendências

1. Reconciliar o total informado por `du` para `/var/lib/docker` com os diretórios e o inventário Docker, sem remoções.
2. Identificar a origem do crescimento de aproximadamente 13 GB, sem limpeza até atribuição comprovada.
3. Confirmar a filtragem efetiva do provedor e quais listeners são alcançáveis externamente. Não sincronizar nem alterar regras nesta etapa.
4. Verificar a configuração efetiva do Traefik, binds, redes, DNS e TLS, sem expor credenciais ou copiar `docker inspect` bruto.
5. Medir capacidade em janela representativa, incluindo CPU steal, memória disponível, disco e I/O.
6. Registrar que a revisão humana independente continua pendente. A revisão adversarial por IA C.2.28 não a substitui; o gestor é o único responsável disponível no momento.
7. A recuperação C.2.26 cobre SQLite sintético em CI, não restauração operacional integral de volumes, anexos, configurações e segredos.

## Decisão

**GO apenas para análise documental e coleta administrativa read-only adicional. NO-GO para homologação na VPS, merge, deploy, migrations ativas ou operação.** PR #2 permanece aberta, draft e sem merge; o código validado permanece intacto. A amostra não comprova capacidade segura, e a configuração efetiva de ingress continua sem confirmação.