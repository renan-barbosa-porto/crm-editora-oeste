# COMERCIAL C.2.30 — Diagnóstico read-only refinado e bloqueios de acesso

Data: 18/12/2026. Continuação exclusiva da PR #2 do repositório `renan-barbosa-porto/crm-editora-oeste`. HEAD de partida C.2.29: `244324bda666a7303419be020e8fbad6459ca2df`. Código Comercial já validado e CI anteriores permanecem preservados.

## Resultado

A investigação de conectores e fontes C.2.27–C.2.29 não encontrou ferramenta com terminal autorizado na VPS: os recursos Hostinger pesquisados gerenciam métricas e chaves SSH, não shell administrativo da máquina. Não iniciar SSH nem adicionar chave, criar credenciais ou abrir sessão remota por inferência. A execução do diagnóstico continua dependendo de um administrador com acesso autorizado preexistente.

O script **não executado na VPS** `commercial-core/integration/c229-vps-readonly.sh` foi refinado apenas para melhorar a qualidade das evidências futuras:

- Saída de comandos indisponíveis identifica corretamente a **seção** solicitada, e não o nome arbitrário do primeiro argumento.
- Inventário dos identificadores de redes associadas a serviços Docker Swarm, sem variáveis de ambiente, labels nem segredos.
- Inventário de sockets de escuta classificado em `wildcard`, `loopback` ou `specific-address`, com porta, **sem mostrar o endereço IP** ou PID. O resultado permite triagem, não substitui prova de firewall efetivo nem de reachability.
- Permanecem as leituras somente leitura `df`, `free`, `swapon`, `vmstat`, `iostat` quando presente, `docker system df -v`, volumes e diretórios agregados, e estados de firewall.

O script continua sem limpeza, escrita em arquivos, deploy, alterações Docker, instalação, sincronização de firewall, leitura de tokens ou `docker exec`. Consultas como `du` podem gerar I/O; uso recomendado apenas em janela de baixa carga e após inspeção pelo administrador.

## Lacunas que o script não resolve sozinho

1. Nenhuma saída administrativa da VPS foi coletada ou revisada nesta C.2.30; não declarar margem de memória, espaço efetivo livre ou causa do crescimento de ~13 GB.
2. O estado de redes/portas e os nomes de serviços **não** comprovam roteadores e middleware efetivos do Traefik, TLS, DNS, segregação do POD, acesso direto ao origin, nem regras efetivas do firewall Hostinger `is_synced=false`.
3. A coleta evita IPs e conteúdo sensível deliberadamente. Se for necessária prova de roteamento, criar uma projeção de configuração aprovada e sanitizada, não copiar `docker inspect` bruto, `Env`, certificados, chaves, logs ou conteúdo de clientes.
4. Revisão adversarial por IA da C.2.28 não equivale a revisão humana independente. O gestor único pode ponderar exceção formal **apenas** à futura homologação sintética após gates técnicos cumpridos, por autorização específica.
5. Ensaio de restauração C.2.26 comprova SQLite sintético e não restauro integral de volumes/arquivos, ingress e credenciais.

## Ação externa necessária

Responsável administrador deverá, a partir de terminal **já autorizado**, revisar o arquivo versionado `commercial-core/integration/c229-vps-readonly.sh`, executá-lo manualmente e fornecer **apenas um resumo sanitizado**: `df` (capacidade/livre e %), `free` (MemAvailable e swap), tamanhos agregados Docker e diretórios/volumes, classificação de sockets, serviços/redes, estado de firewall. Nenhum dado operacional, endereço sensível, token ou arquivo de configuração bruto deve ser enviado. Após a coleta, analisar em novo WORK as limitações da VPS e decidir se é prudente solicitar autorização de homologação.

## Decisão

**GO para coleta administrativa autorizada e análise dos resultados. NO-GO para HML, merge, deploy, migrations ativas ou produção.** PR #2 permanece draft; nenhum serviço da VPS ou código de negócio foi alterado. Custo incremental previsto de runner único ainda não é capacidade comprovada.
