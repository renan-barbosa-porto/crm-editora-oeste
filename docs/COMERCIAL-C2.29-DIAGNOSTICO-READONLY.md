# COMERCIAL C.2.29 — Preparação de diagnóstico administrativo seguro

Data: 18/12/2026. Continuação exclusiva da PR #2, branch `feature/comercial-c2-core-20261216`. HEAD de partida `e3c4107291d2d0f2423ec9e07228052df58d4dc1`. Código comercial funcional aprovado no histórico C.2.24.1 mantido; sem alteração de guard, handlers, SQL, migrations ou serviços operacionais.

## Resultado da investigação de acesso

Foram examinadas ferramentas disponíveis de Hostinger e MCP Central. Nenhuma fornece execução autorizada de comandos administrativos no sistema operacional da **VPS**. O MCP somente expõe status limitados de containers/serviços, e a Hostinger API permite métricas agregadas, mas não `df`, `free`, `vmstat`, `ss` nem configurações completas de redes/Traefik/volumes. A pesquisa por API de SSH/shell revelou gerenciamento de **chaves SSH**, não um terminal read-only da VPS. Não foram criadas chaves, sessões, acessos ou credenciais. Não se deve confundir o shell de hospedagem compartilhada com terminal da VPS.

**Conclusão:** sem uma sessão administrativa previamente autorizada dentro da VPS ou novo conector read-only explicitamente aprovado, não é possível obter as provas restantes apenas pelos conectores presentes. Nenhum resultado foi inventado ou extrapolado da API agregada.

## Entrega

Foi criado `commercial-core/integration/c229-vps-readonly.sh`, **somente um script de diagnóstico**, para execução manual posterior por responsável autorizado a partir de um terminal confiável **já existente**, sem instalação de pacotes. É leitura restrita de:

- `date -u`, `df -hT`, `free -h`, `swapon --show`, `vmstat 1 5`, `iostat -xz 1 5` caso já exista.
- `docker system df -v`, relação de serviços e portas publicadas em Swarm, redes com nome/driver/escopo, containers com nomes/rede/ports.
- Portas em escuta sem PID, medição agregada por raízes fixas `/var/lib/docker`, `/var/log`, `/var/backups`, `/tmp`, `/opt`.
- Estado resumido de firewall local UFW/firewalld, quando as ferramentas estiverem disponíveis.

O script usa somente comandos de consulta e nenhum `sudo`, `prune`, `rm`, `truncate`, `docker exec`, `docker inspect` irrestrito, leitura de `Env`, secrets ou configuração integral do Traefik. Não executa redirecionamento a arquivos nem transmissão de dados para fora da VPS. Algumas ferramentas podem exigir privilégios previamente conferidos; erro de acesso é reportado como indisponibilidade, não contornado. `du` pode gerar I/O e deve ser executado em momento de baixa carga. O script não foi executado na VPS nesta etapa.

**Privacidade:** antes de compartilhar qualquer saída, o gestor deve revisar e ocultar endereços privados/públicos, nomes de volumes, nomes de containers, hostnames ou caminhos sensíveis. Não encaminhar arquivos de configuração brutos, tokens, variáveis `Env`, certificados, chaves ou logs de clientes.

## Limitações

- Portas/nomes de rede não comprovam isolamento lateral: ainda será necessária avaliação das regras/roteadores efetivos Traefik/EasyPanel com projeção cuidadosamente sanitizada, além da aplicação real do firewall Hostinger `is_synced=false`.
- `docker system df -v` e `du` ajudam a localizar consumo, mas não atribuem causalidade ao crescimento de ~13 GB sem comparação temporal.
- Um snapshot não prova memória disponível sob picos. É necessária janela representativa e análise de risco para a VPS de 1 vCPU/4 GiB.
- Este script não comprova DNS, certificado TLS, bloqueio de bypass, restore de arquivos, nem autoriza HML.
- A revisão C.2.28 por IA não é revisão humana independente; qualquer exceção de processo para HML sintética exige aceite específico do gestor e gates técnicos cumpridos.

## Procedimento de uso futuro

1. Um administrador autorizado abre uma sessão já existente e confiável na VPS da Editora Oeste.
2. Obtém o script versionado da PR e o inspeciona linha por linha **antes** de executá-lo com `bash commercial-core/integration/c229-vps-readonly.sh`; não executar diretamente scripts remotos por pipe (`curl | bash`).
3. Executa em horário de baixa carga, confere erros e redige manualmente a saída antes de compartilhar apenas os trechos relevantes.
4. Após receber as leituras, correlacionar `df`/Docker/`du`, memória disponível, portas/binds e regras de gateway, mantendo NO-GO até avaliação explícita.

## Decisão

**GO para coletar informações administrativamente por canal autorizado e analisar localmente o script. NO-GO para implantação, homologação operacional, merge, migrações ativas, alterações de firewall ou limpeza de disco.** PR #2 deve permanecer draft; preservados POD, WhatsApp, Financeiro, LEIA, BFF e todos os trabalhos paralelos.
