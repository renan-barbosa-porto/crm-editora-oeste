# COMERCIAL C.2.15 — Prova real descartável de roteamento Traefik

Data: 17/12/2026. PR #2, continuidade de C.2.14. Sem modificação de VPS, EasyPanel, DNS, gateway operacional, Supabase ou dados comerciais.

## Hipótese

Uma regra básica Traefik `Host && PathPrefix && Method` não equivale à política `commercial-core/goja/gateway-policy.mjs`. O roteador decide com base no caminho e método, mas **não impõe por si só** todos os critérios de query, CORS/preflight, caminho bruto, limites e isolamento.

## Teste reproduzível

Foi adicionado `commercial-core/integration/c215-traefik-probe.sh` ao repositório e registrado no workflow GitHub Actions `.github/workflows/commercial-core-offline.yml`.

O script cria, **apenas no runner descartável**, um mock HTTP local e um contêiner Traefik `v3.6` na rede do runner, com regra básica `Host(commercial.example.test) && PathPrefix(/api/commercial/v1/) && Method(GET)`, sem chaves ou serviços externos. Executa verificações de status por HTTP local:
- GET válido: 200;
- `/api/collections` e `/_/` fora do prefixo: 404;
- GET com `?unknown=1`: **200 (limitação observável esperada)**, mas a referência JS retorna false;
- OPTIONS no caminho: **404**, enquanto o guard referencial responde localmente ao preflight autorizado 204.

Os últimos dois resultados são *divergências esperadas* da configuração intencionalmente simplificada. O teste só é considerado aprovado se demonstrar as divergências, **não** se provar um gateway pronto para publicação.

O script não testa nem substitui a prova de TLS, raw path, firewall, rede lateral, proteções de console, limite de corpo, taxa, autenticação ou autoridade real no destino. Mesmo uma versão mais nova do Traefik pode ter sanitização específica de caminhos: a versão efetiva do EasyPanel deve ser identificada e validada independentemente.

## Consequência para a arquitetura

**NO-GO** para publicar PocketBase Comercial usando apenas `Host + PathPrefix` no Traefik. É necessário definir controle de ingresso que implemente o contrato integral — por exemplo, um mecanismo nativamente suportado e comprovável ou proteção equivalente no runner do PocketBase — **sem presumir** que um arquivo JS seja executado pelo Traefik. Qualquer proposta de serviço ou custo adicional exige aprovação antes da implantação.

Autoridade Auth/RPC/RLS de teste HTTPS segregada e revisor independente ainda pendentes. Backup externo periódico dispensado apenas para HML 100% sintética e reconstruível, conforme C.2.11. Os resultados de CI e a decisão final devem refletir o status real, não ser presumidos.

## Controle de mudanças

- Arquivos de teste e CI somente na PR #2 ainda em rascunho.
- Nenhuma migration, merge, deploy, rota DNS ou alteração operacional.
- O BFF de contingência permanece preservado.
