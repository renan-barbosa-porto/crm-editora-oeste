# COMERCIAL C.2.16 — Candidato offline de proteção interna do runner

Data: 17/12/2026. PR #2, continuação da prova C.2.15 com Traefik descartável. **Nenhuma alteração de serviço operacional ou ativação de middleware.**

## Entrega

- `commercial-core/pocketbase-runner/ingress_policy.go`: implementação **offline** de regras de método, caminho e paginação, além de validação de preflight/origem, em Go. Não é registrada como middleware, não está ligada ao listener do PocketBase e não protege nenhum endpoint publicado.
- `commercial-core/pocketbase-runner/ingress_policy_test.go`: testes para as solicitações comerciais permitidas, rejeição de caminhos nativos/ambíguos/parâmetros proibidos, autorização de origem HTTPS e preflight.
- `.github/workflows/commercial-core-offline.yml`: adicionada etapa `go test -mod=readonly ./...` no pacote do runner, antes de compilar. Os 47 testes Node e a prova isolada do Traefik permanecem no fluxo.

## Por que esta abordagem

C.2.15 demonstrou que um roteador amplo `Host + PathPrefix + Method` **não** aplica o contrato comercial completo: permitiu query proibida e não respondeu a preflight autorizado. A proteção no mesmo processo Go pode, em tese, evitar um proxy dedicado residente e consumo adicional, **mas ainda precisa de avaliação independente da API de middleware PocketBase, controle de URL bruta, resposta CORS, ordem no router e ausência de rota alternativa**.

Implementar as mesmas regras em JS e Go também cria risco de divergência; antes de ligar o guard a requisições reais é necessário produzir uma única matriz de casos, testes de equivalência e designar uma fonte canônica da política. Ainda não há comprovação desse requisito, nem prova de TLS/Traefik/rede real.

## Próximo gate

1. Confirmar o CI no HEAD definitivo e registrar contagem e conclusão, sem presumir aprovação.
2. Confrontar Go e JS com casos equivalentes, cobrindo queries, métodos, origens e targets brutos; corrigir diferenças comprovadas somente offline.
3. Avaliar, por revisão independente, se o guard deve ficar no runner ou no gateway (mínimo de serviços e custo).
4. Integrar o guard **apenas após** compreender ordem de execução e efeitos sobre console e APIs nativas, com validação descartável completa e sem habilitação operacional.
5. Preservar os demais gates: HTTPS Auth/RPC/RLS segregados, isolamento físico/lateral, recuperação HML sintética C.2.11, capacidade e autorização do gestor.

**Decisão atual: GO para desenvolvimento offline, NO-GO para implantação ou merge.** BFF preservado, sem credenciais, tráfego de usuários, migrations, alterações de Supabase ou contratação.
