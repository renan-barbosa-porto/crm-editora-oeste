# COMERCIAL C.2.26 — Leitura restrita de capacidade e ensaio de recuperação descartável

Data: 17/12/2026. PR #2 em rascunho, com HEAD de partida C.2.25 `d89b40aa2c9f062d3481c88568cf9fb78318af9b`. Código de negócio previamente validado em `346735579750df551ca4b721aaf2667d5ec813e5`.

## Verificações de governança

A PR segue sem qualquer review formal. Nenhum responsável técnico independente foi identificado ou designado; o pacote de revisão C.2.19/C.2.25 continua disponível. Não simular parecer nem converter a PR em ready-for-review sem decisão específica.

## Capacidade e topologia — leituras permitidas

A API Hostinger consultada nesta etapa para VPS 882039 devolveu 47 pontos diários agregados entre 17/12/2026 00:30 e 23:30 UTC, com último CPU 10,49%, RAM 2,289 GiB e uso de disco 34,073 GiB, máximos observados na janela de CPU 16,71%, RAM 2,664 GiB e disco 34,073 GiB. São métricas de uso agregado, não `free`, espaço livre, picos por contêiner nem evidência de capacidade adicional. A C.2.25 documentou pico mensal de memória ~3,10 GiB e crescimento de disco ~13 GB em um mês; a causa continua não determinada.

A consulta restrita de serviços Docker confirmou EasyPanel, Traefik e serviços existentes em execução, mas nenhuma instância Comercial. O canal não revela configurações efetivas de roteamento, rede, bind, portas ou certificados. Não foi demonstrada ausência de bypass, nem foi executado shell administrativo ou acesso a configurações sensíveis. Continuam exigidas leituras administrativas autorizadas de `df`, `free`, `vmstat`, I/O, `docker system df`, ocupação por volume/diretório e configuração efetiva de Traefik e redes. **Não excluir dados nem alterar volumes para diagnosticar o crescimento.**

## Teste de recuperação local — escopo limitado

Criado `commercial-core/integration/c226-local-recovery.py` e incluído no CI após os testes focados do PocketBase. A execução cria dois schemas Comercial novos exclusivamente em diretórios temporários com migrations 001 e 002, insere um registro sintético de categoria no SQLite, faz backup consistente pela API `sqlite3.Connection.backup`, verifica hash SHA-256 da cópia, restaura em um volume novo, reconfere `PRAGMA integrity_check` e a linha sintética, e verifica reconstrução limpa independentemente do backup.

Esse ensaio é **restauração local de esquema e dados SQLite sintéticos**, não comprova recuperação de anexos, certificados, metadados operacionais, TLS, configuração de gateway, credenciais nem tempo de recuperação na VPS. Todo o conteúdo é descartado no término do processo; não usa o POD nem projetos em produção.

O resultado do CI associado à mudança deve ser conferido antes de declarar recuperação aprovada. O workflow também executa o ensaio C.2.24; não considerar a mera inclusão no CI como aprovação.

## Gatilhos de decisão

1. Revisor independente formal com nome, data, método, SHA e parecer registrado na PR.
2. Diagnóstico administrativo do consumo de disco e recursos em janela representativa, sem operações de limpeza.
3. Evidência de roteamento, TLS e isolamento efetivos, inclusive sem acesso direto/bypass.
4. Recuperação local sintética validada em CI e procedimento versionado de reconstrução.
5. Autorização específica do gestor para qualquer HML.

**GO somente para preparação e leitura restrita. NO-GO para HML, merge, deploy, migrations operacionais e produção.** Arquitetura runner único continua candidata sem comprovação de capacidade. BFF e trabalhos paralelos preservados.

## Resultado verificado em CI — conclusão da etapa offline

[GitHub Actions 50191272650](https://github.com/renan-barbosa-porto/crm-editora-oeste/actions/runs/50191272650) **PASS** para o código de recuperação no commit `c6f13194933ca442d8cc9af4f06a7929d7641525`. O log confirmou literalmente `COMMERCIAL_C226_RECOVERY=PASS`, `migrations=2; synthetic_fixture_restored=1; sqlite_integrity=ok; fresh_rebuild=ok`. Os seis testes Node focados passaram sem falhas e o ensaio real Auth/RPC/RLS também concluiu PASS com componentes descartáveis. O RSS agregado amostrado desse novo runner foi 457 MiB e **não é métrica da VPS**. A suíte histórica 47/47 não foi repetida. A etapa C.2.26 comprova restauração apenas do banco SQLite sintético e não encerra os gates de rede, memória, disco, dados anexos, revisão independente ou HML.
