# COMERCIAL C.2.12 — Preparação operacional sem implantação

Data: 17/12/2026. PR #2 do repositório `renan-barbosa-porto/crm-editora-oeste`. Base inspecionada: `f8007428121a0a6b435d94d59fd089490ff9db51`. Registro de preparação documental, **não é evidência de testes no destino ou aprovação independente**.

## Escopo efetivamente executado

- Verificado estado da PR #2 (rascunho) e consultados C.2.10/C.2.11, `commercial-core/goja/gateway-policy.mjs` e `commercial-core/pocketbase-runner/main.go` diretamente no GitHub.
- Confirmado no código que `gateway-policy.mjs` implementa uma **política de referência** para métodos, caminhos, query de paginação e respostas CORS/preflight, mas explicitamente **não fornece um listener, regras Traefik, TLS, limites, isolamento ou deploy**.
- Confirmado no código que o runner define `http.DefaultClient.CheckRedirect` para `http.ErrUseLastResponse`, e emite o marcador `$commercialRunner` para os hooks. O comportamento integrado foi testado anteriormente em C.2.9; **nenhuma nova validação de runtime foi feita nesta etapa**.
- Incorporada a decisão C.2.11: para HML **apenas sintética e descartável**, sem dados de clientes, pode-se dispensar backup externo periódico **com reconstrução documentada e recuperação local reproduzível**. Produção continua exigindo cópia externa cifrada e restauração comprovada.

## Topologia candidata — não implantada

`Cliente de teste → HTTPS do Traefik/EasyPanel → autorização estrita de método e caminho na borda → PocketBase Goja exclusivo em rede privada → autoridade de teste HTTPS segregada (Auth/RPC/RLS)`.

O ingresso existente só pode ser reutilizado se implementar **equivalência comprovada** às restrições de `gateway-policy.mjs`. Uma simples configuração de domínio no EasyPanel não comprova isso, e Traefik não executa automaticamente módulos JavaScript do repositório. Não integrar o guard por suposição.

PocketBase e console não devem possuir rota externa, porta publicada ou caminho lateral acessível por outros serviços. O plano deve identificar e testar o mecanismo de autorização efetivo; caso demande proxy adicional, apresentar impacto operacional e custo antes de qualquer aprovação.

## Matriz de requisitos e menor evidência aceitável

| Requisito | Evidência disponível | Evidência pendente / responsável | Estado |
|---|---|---|---|
| Código e regressões | C.2.9, CI 44/44 PASS no HEAD anterior; C.2.11 documental | Rodar teste focado somente se houver alteração de código | Preservado, sem reexecução |
| Ingresso e TLS | Traefik 80/443 observado em C.2.10; guard referencial | Arquitetura de ingress real e revisão de regras efetivas; verificação autorizada do hostname/certificado | Pendente |
| Restrição de rotas | `gateway-policy.mjs` analisado, não conectado ao Traefik | Comprovar filtro ativo na borda para métodos, URLs ambíguas, APIs nativas, console e CORS sem bypass; teste segregado pós-autorização | Pendente |
| Rede privada | Overlay Easypanel compartilhada identificada em C.2.10 | Confirmar isolamento lateral, portas não publicadas e nenhuma rota alternativa | Pendente |
| Auth/RPC/RLS segregados | C.2.8/C.2.9 ensaiaram componentes reais em instância local sintética | Confirmar máquina/endpoint HTTPS de teste acessível pelo futuro PocketBase, sem tocar Supabase operacional | Pendente |
| Capacidade | C.2.10: 13,88 GiB livres e 1.423 MiB disponíveis na amostra, CPU histórica 100% | Aprovar janela de baixa carga, limites e critério de parada antes de qualquer HML | Parcial |
| Recuperação HML | C.2.8 restore local; C.2.11 dispensa periodicidade externa para HML sintética | Reproduzir reconstrução/restore local isolado; documentar versão, hashes e saída | Parcial |
| Revisão independente | Roteiro preparado em C.2.10 | Outro revisor autorizado, identificado, emitir parecer datado e vinculado ao SHA do runner, hooks, migrations e gateway | Não realizada |
| Aprovação | Sem autorização de implantação | GO explícito do gestor depois de todas as evidências críticas | Pendente |

## Checklist para decisão da primeira HML

1. Definir domínio HML e mecanismo **efetivo** de filtragem/roteamento; documentar em configuração revisável e esclarecer como se integra ao Traefik já disponível.
2. Confirmar autoridade HTTPS de teste e duas organizações **sintéticas** com testes de concessão/revogação; não alterar projetos Supabase operacionais.
3. Obter parecer independente para runner, hooks, migrations e configuração de ingresso; mudanças corretivas apenas na PR existente e com teste focado.
4. Validar que dados HML são inteiramente sintéticos, descartáveis e restauráveis; nenhuma política de produção é enfraquecida.
5. Confirmar limites de recursos e critérios de parada no host compartilhado; não testar carga na VPS operacional sem autorização posterior.
6. Submeter ao gestor evidências rastreáveis e plano de rollback; somente então solicitar **autorização específica para criar HML isolada**.

## Decisão

**GO para preparação documental, revisão e ensaios estritamente isolados. NO-GO para implantação, merge ou operação.**

Nenhuma credencial, conta, serviço, route, DNS, gateway, banco ou arquivo do ambiente ativo foi alterado; BFF preservado e nenhuma contratação realizada.
