# COMERCIAL C.2.11 — Política proporcional de backup e recuperação

Data da decisão: 17/12/2026. Referência: C.2.10, PR #2. **Decisão documental — nenhuma ativação, contratação, deploy, merge ou migration.**

## Decisão do gestor

**Homologação segregada, exclusivamente sintética e descartável:** backup externo *periódico* não é pré-requisito, desde que:
- não haja dados de clientes, credenciais produtivas ou informações comerciais irrecuperáveis;
- código, esquema, migrations e fixtures sintéticas permitam reconstruir o ambiente integralmente;
- configurações essenciais sejam documentadas sem versionar segredos;
- teste de restauração/recuperação local seja reproduzível e executado antes de aceitar a homologação;
- qualquer dado não sintético ou uso operacional imponha reavaliação imediata antes de prosseguir.

Essa dispensa **não libera implantação**: a prova de gateway sem bypass, TLS/rede, capacidade, autoridade Auth/RPC/RLS segregada e revisão independente continuam pendentes. Exige autorização específica do gestor.

**Produção:** backup individual consistente do PocketBase Comercial, criptografado antes de sair do ambiente sob chave separada, com armazenamento **fora da VPS** e teste de restauração. Os backups semanais gerenciados da Hostinger seguem como proteção complementar do host e não substituem cópias recuperáveis do Comercial.

## Destino e automação preferenciais

**Primeira opção:** Cloudflare R2 Standard; alternativa Backblaze B2 ou armazenamento externo já disponível, após análise real de custo, retenção, limites e acesso. O R2 estava **não habilitado** na C.2.10 (erro 403/10042); disponibilidade gratuita, conta de faturamento e uso real **não foram confirmados**. Não ativar serviços nem criar chaves sem autorização. Evitar serviço ou contêiner adicional residente: preferir agendamento nativo e execução leve de exportação/transferência.

Não colocar token de backup, JWT, segredos de cifra ou chaves de armazenamento em logs, variáveis de frontend, Git ou no mesmo arquivo do backup. Restringir acesso ao bucket e testar exclusão/retention de forma não destrutiva.

## Política inicial proposta para produção — sujeita à medição

- Backup diário, com 7 versões.
- Backup semanal, com 4 versões.
- Backup mensal, com 3 versões.
- Backup antes de alterações relevantes.
- Teste de restauração mensal inicialmente, em instância nova e isolada.
- Definir RPO/RTO conforme a tolerância real a perda de propostas e tempo de indisponibilidade; metas anteriores de RPO 24 h e RTO 60 min permanecem **propostas**, não SLA comprovado.

Confirmar tamanho completo dos ZIPs, anexos/arquivos, frequência de alterações, limite do plano e necessidade de WAL/consistência antes de definir espaço e rotina. Verificar hash e integridade do backup após transferir, custódia e recuperação da chave fora da VPS, restauração do PocketBase e permissões em volume novo. Falha em exportação, transferência ou teste não pode gerar status fictício de backup concluído.

## Gate seguinte

1. HOMOLOGAÇÃO: comprovar reconstrução do ambiente descartável, restauração local, autoridade de teste e gateway/rede seguro; solicitar autorização específica sem exigir previamente R2 periódico.
2. PRÉ-PRODUÇÃO: confirmar bucket externo, propriedade/custódia da chave, custo real e acesso de menor privilégio; executar cópia cifrada e restauração **externa real** antes de liberar operação.
3. Preservar BFF como contingência e NO-GO operacional até fechamento de todos os bloqueios.

A política não altera os achados de C.2.10 e não autoriza modificações em WhatsApp, POD, Financeiro, LEIA ou Supabase operacional.
