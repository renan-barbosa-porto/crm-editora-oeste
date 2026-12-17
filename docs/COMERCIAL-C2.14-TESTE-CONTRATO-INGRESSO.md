# COMERCIAL C.2.14 — Contrato de ingresso verificável (offline)

Data: 17/12/2026. Continuação exclusiva na [PR #2](https://github.com/renan-barbosa-porto/crm-editora-oeste/pull/2), preservada em rascunho.

## Entrega desta etapa

Criado `commercial-core/test/c214-ingress-contract.test.mjs`, suite offline de **3 testes de contrato** para a política de referência `goja/gateway-policy.mjs`. Verifica:
- Permissão estrita de GET/POST das rotas comerciais e query de paginação dentro de limites;
- Negação de caminhos nativos, ambíguos, codificados, incorretos, parâmetros repetidos ou desconhecidos e verbos proibidos;
- Preflight CORS condicionado a origem HTTPS exata, métodos, rota e headers autorizados; OPTIONS nunca encaminhado ao PocketBase.

A suíte utiliza o `node:test` nativo e a política real versionada, sem servidor externo, segredos, credenciais de clientes ou tráfego para a VPS. Ela será incluída pelo `npm test` do workflow `commercial-core-offline.yml` quando o novo HEAD executar.

**Limitação essencial:** esses testes provam apenas a execução da **política de referência em Node**, não que o Traefik/EasyPanel consiga executar ou impor regras equivalentes. A equivalência precisa ser implementada e comprovada na borda real antes de homologação, sem atalhos de segurança.

## Próximos gates

1. Comprovar como gateway efetivo aplicará o contrato incluindo query, path bruto, rate limits, corpo e ausência de porta pública/lateral.
2. Confirmar endpoint HTTPS segregado Auth/RPC/RLS acessível por máquina de teste autorizada.
3. Obter parecer técnico independente do runner, hooks, migrações e gateway.
4. Confirmar recursos no momento da implantação e obter autorização específica.
5. Aplicar C.2.11: somente dados sintéticos, recuperação local reproduzível e sem backup externo periódico obrigatório em HML; cópia externa cifrada permanece requisito de produção.

**Decisão: GO para preparação offline; NO-GO para deploy/merge/HML operacional.** BFF intacto, sem alterações em serviços ativos, Supabase operacional ou DNS.

## Resultado do CI

[GitHub Actions 50063536013](https://github.com/renan-barbosa-porto/crm-editora-oeste/actions/runs/50063536013) **PASS: 47/47 testes, zero falhas e zero ignorados**, na revisão de código `eca66790701442920d1fd47adc978bb2e9235354`. São os 44 testes anteriores mais três testes novos de contrato. A atualização documental posterior não alterou o código testado. Esse resultado não valida o gateway real.
