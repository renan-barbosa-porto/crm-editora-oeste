# COMERCIAL C.2.25 — Consolidação técnica e preparação de homologação

Data: 17/12/2026. Continuação exclusiva da PR #2, ainda em rascunho. HEAD documental de partida: `4fd64f5e65178fb0c4a4944a38301a2edb648dd4`. Código/harness validado: `346735579750df551ca4b721aaf2667d5ec813e5`. CI [50185247013 — PASS](https://github.com/renan-barbosa-porto/crm-editora-oeste/actions/runs/50185247013). Nenhum código comercial foi alterado; não houve repetição de testes.

## Estado consolidado do código e evidências C.2.20–C.2.24

A PR #2 está aberta, em rascunho, não integrada. O HEAD documental de referência confere com a PR. A lista atual de reviews formais está vazia. A revisão independente da C.2.19 continua pendente.

O ensaio C.2.24.1 concluiu no GitHub Actions descartável com PocketBase 0.36.0 protegido, GoTrue 2.199.0, PostgREST 14.18, PostgreSQL 17.6, TLS efêmero e dados sintéticos. O CI abrangeu a evolução desde C.2.20: rotas protegidas de catálogo, oportunidades e propostas; mocks de conversas/contatos; idempotência e falha/duplicação; revisões imutáveis, cálculos em centavos, PDF; Auth/RPC/RLS reais em projeto local descartável; grants, revogação, isolamento entre organizações e bloqueio de APIs nativas/admin.

Foram executados 60 fluxos sintéticos (20 por nível de concorrência 1, 5 e 10). P50/P95 por fluxo: 39/52 ms, 104/112 ms e 191/206 ms. RSS agregado amostrado: 404 MiB no executor GitHub, não extrapolável para a VPS. Os 47 testes históricos não foram repetidos. A falha inicial de readiness foi corrigida no harness; runner, guard e regras de autorização não mudaram. Ver o [relatório C.2.24.1](COMERCIAL-C2.24-ENSAIO-INTEGRADO-REAL.md).

**Integridade documental/código:** o SHA de código e o CI acima são mantidos como evidência aprovada. Esta consolidação não muda a implementação, contratos, migrations nem testes. A revisão independente deve analisar o SHA de código `346735579750df551ca4b721aaf2667d5ec813e5`, além do runner, hooks e migrations descritos no pacote C.2.19 atualizado.

## Leitura autorizada da infraestrutura — 17/12/2026

### VPS e tendência de capacidade

A API da Hostinger identificou a VPS 882039, KVM 1, ativa, com 1 vCPU, 4096 MiB de RAM e 51200 MB de disco. A série `vps_virtual-machines_metrics` foi consultada em modo somente leitura: diária (resolução 5 min, 47 pontos no retorno), semanal (1 h, 166 pontos) e mensal (1 h, 718 pontos). O ponto mais recente foi 17/12/2026 23:30 UTC (19:30 em Campo Grande).

| Recurso | Evidência recente | Tendência/limite |
|---|---|---|
| CPU | Última leitura diária 10,49%; máximas da janela diária 16,71% e da mensal 30,835% (média horária). Throttling reportado: 0 nos pontos retornados. | Não substitui o pico de 100% observado na amostra direta C.2.10. Sem séries por serviço e sem garantia de folga em pico. |
| Memória | Último uso diário 2.457.677.824 B (~2,29 GiB); máximo diário ~2,66 GiB. | Máximo mensal horário `used_max` 3.333.537.792 B (~3,10 GiB), deixando apenas ~0,90 GiB nominal de 4 GiB nesse ponto. Isso não é `free` nem reserva operacional. |
| Disco | Último uso reportado 36.581.390.336 B (~34,07 GiB); pico mensal 38.367.625.216 B (~35,74 GiB). | Série mensal começou em 23.562.153.984 B (~21,94 GiB) em 18/11 e chegou a 36.581.390.336 B em 17/12: aumento líquido aproximado de 13,02 GB; pico líquido vs. início ~14,81 GB. O uso diminuiu após o pico, mas segue muito acima do início. |

O volume nominal da API e o filesystem não são perfeitamente comparáveis. Usando apenas como aproximação o último `df` documentado na C.2.10 (50.884.108.288 B totais), o uso atual reportado pela Hostinger implicaria cerca de 14,3 GB (~13,3 GiB) restantes; **o espaço livre atual real não foi medido**. A leitura de `df` é antiga. Não foi possível atribuir a causa do crescimento: a série é agregada do host, e não há métrica por diretório, volume, imagem, serviço ou log neste acesso. `BlockIO` do Docker é I/O acumulado, não espaço ocupado em disco.

Amostras instantâneas Docker, sem histórico temporal: Traefik ~44,9 MiB; PocketBase de teste do POD ~40,2/256 MiB; Financeiro ~70,7/256 MiB; Evolution ~182,5 MiB; n8n ~437,8 MiB. A amostra confirmou serviços existentes e não deve ser tratada como pico ou soma completa. O PocketBase listado é o serviço de teste do POD; não há serviço Comercial listado. Nenhum container, volume, imagem, log ou sistema foi alterado.

### EasyPanel, Traefik, rede, DNS e TLS

O diagnóstico restrito confirmou serviços EasyPanel e Traefik ativos (Traefik 3.7.13), mas a ferramenta disponível devolve apenas estado limitado do container. Não forneceu configuração dinâmica/estática, routers, entrypoints, regras de path/method, redes, aliases, portas publicadas, bind addresses ou prova de reachability. Portanto, os achados C.2.10 de Traefik em overlay compartilhada permanecem a única referência de topologia, não uma verificação da configuração atual. A política de ingresso e o teste isolado do Traefik comprovam comportamento de software, não a configuração efetiva do gateway real.

Não foi fornecido hostname Comercial de homologação nem evidência atual de DNS, certificado/cadeia TLS ou origem. Não foi possível confirmar se a política efetiva impede host alternativo, acesso direto à origem, bypass por rota não autorizada ou tráfego lateral. Nenhuma chamada de escrita foi feita.

**Topologia proposta, ainda não comprovada:** um único runner PocketBase Goja Comercial, com volume SQLite/arquivos exclusivo, ligado somente à rede privada Comercial e ao ingresso Traefik existente; sem porta publicada no host. Traefik termina HTTPS com DNS e certificado válidos e encaminha somente caminhos e métodos do contrato de ingresso. Nenhum banco, volume, conta, token, identidade ou imagem de dados do POD é compartilhado. A autoridade Supabase da homologação deve ser segregada e acessível por HTTPS. O BFF Node permanece contingência, fora da topologia ativa para evitar processo permanente duplicado.

### Custo e adequação do runner único

Reutilizar a VPS existente e o Traefik é a opção de menor custo incremental (R$ 0 previsto), sem nova contratação ou serviço proxy. Isso é uma preferência de arquitetura, não aprovação de capacidade. O runner único reduz processos frente à manutenção simultânea de PB e BFF; contudo, a folga atual não foi comprovada por `free`, memória disponível, picos por serviço, pressão/I/O ou crescimento por volume. O pico mensal de memória reportado deixa margem nominal pequena para todos os serviços. Assim, **o PocketBase único é candidato tecnicamente plausível, mas não está demonstrado como seguro para coexistir na VPS**. Não há limite Comercial de CPU/RAM validado contra carga e reserva operacional do host; não copiar automaticamente o limite do PB de teste do POD.

## Recuperação — aplicação da decisão C.2.11

Por ser homologação exclusivamente sintética e descartável, backup externo periódico não é requisito, desde que código, schema, migrations e fixtures reconstruam integralmente o ambiente, nenhuma credencial/dado produtivo seja usado, a configuração essencial fique documentada sem segredos e a recuperação local seja reproduzível e ensaiada antes do aceite.

Essa recuperação local ainda não foi demonstrada pela C.2.24.1; é um gate aberto. Para produção, segue obrigatório backup consistente cifrado antes de sair da VPS, destino externo contratado/confirmado, custódia da chave separada e teste de restauração. C.2.11 não autoriza implantação.

## Matriz de requisitos

| Requisito | Estado | Evidência/ação mínima |
|---|---|---|
| Código offline e fluxo Auth/RPC/RLS sintético | Comprovado no CI | C.2.24.1, run 50185247013 PASS, SHA do harness acima. |
| Review independente | Pendente crítico | Zero reviews formais. Designar revisor distinto e registrar identidade, data, SHA analisado, método, achados e parecer na PR. |
| Capacidade/causa do disco | Parcial | Séries Hostinger agregadas registradas. Obter leitura administrativa autorizada atual de `df`, `free`, `vmstat`, I/O, `docker system df` e uso por diretório/volume, sem excluir nada; atribuir crescimento e medir janela/picos representativos. |
| Gateway, redes e portas | Pendente crítico | Administrador autorizado deve fornecer export/leitura da configuração efetiva EasyPanel/Traefik e inspeção read-only de redes/ports/binds. Provar inexistência de porta publicada e rotas alternativas. |
| DNS/TLS e acesso à origem | Pendente crítico | Definir hostname HML, verificar DNS, cadeia/cobertura TLS e testar host válido/inválido, rota proibida, origin IP/porta e bypass no destino sem publicar serviço. |
| Separação do POD e serviços | Parcial | Serviço comercial não consta na lista. Isolamento de rede/volume/identidade ainda não demonstrado. Verificar objetos nomeados e permissões no plano de implantação. |
| Auth/RPC/RLS segregados | Comprovado somente em CI descartável | Antes de HML, disponibilizar projeto/instância sintética autorizada e acessível por HTTPS, sem vínculo com projetos operacionais, e repetir apenas smoke tests de conectividade e identidade no destino. |
| Recuperação sintética C.2.11 | Pendente crítico | Reconstruir do código/schema/fixtures em ambiente descartável limpo, executar backup/restauração nativa/local e verificar integridade e acesso. |
| Rollback e autorização | Pendente | Documentar reversão de DNS/rota/serviço/volume sem tocar POD; obter aprovação específica do gestor antes de qualquer implantação. |

## Próxima decisão

**GO somente para encaminhar pacote à revisão independente e solicitar leituras administrativas que faltam. NO-GO para autorização de homologação, deploy, migration operacional, merge ou operação.** A implantação continua dependente de parecer independente favorável, capacidade e causa do disco verificadas, gateway/rede/TLS reais comprovados, restauração C.2.11 ensaiada e aprovação específica do gestor. A PR permanece em rascunho; BFF e sistemas existentes preservados.
