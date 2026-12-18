# COMERCIAL C.2.13 — Contrato de ingresso e autoridade segregada (preparação offline)

Data: 17/12/2026. PR #2, base `91dc8f9412d6886221ee1dd365b34eafb5dbb975`. **Somente especificação para implementação futura; nenhuma infraestrutura alterada.**

## 1. Decisão técnica — ingresso

A configuração conhecida do host usa Traefik/EasyPanel com portas 80/443 no host e overlay `easypanel` compartilhada. Não há evidência de que o JavaScript `commercial-core/goja/gateway-policy.mjs` seja executado no ingresso real. Documentação oficial de Traefik permite roteamento por Host/Path/PathRegexp e middlewares, mas **não prova equivalência com a política sobre caminho bruto, query, CORS, headers, limite de corpo, identidade ou ausência de bypass**. Portanto, **não declarar seguro** apenas por cadastrar um domínio, `PathPrefix` ou `PathRegexp`.

### Alternativa preferida condicionada

- Uma única instância Comercial PocketBase Goja, volume exclusivo e **sem porta publicada**, com rede dedicada e sem DNS alternativo; manter console administrativo restrito a canal privado.
- Reutilizar entrada HTTPS Traefik/EasyPanel **somente se** for possível configurar e demonstrar controle efetivo de todos os métodos, caminhos, query e origens relevantes da política aprovada. Uma rota `PathPrefix('/api/commercial/')` isoladamente **não** satisfaz o contrato.
- Se o Traefik existente não oferecer os controles completos, apresentar **uma alternativa concreta** (middleware existente compatível ou ponto de controle especializado de requisição) e seu custo/risco antes de qualquer provisionamento. Não reaproveitar o gateway MCP OAuth como proxy genérico.
- O nome DNS de HML deve ser aprovado pelo gestor; não criar domínio, DNS, roteador, middleware, serviço ou segredo nesta fase.

### Provas de aceite de ingresso em HML *após autorização*

| Teste | Resultado necessário |
|---|---|
| HTTPS, certificado e hostname exato | TLS confiável, sem origem pública alternativa |
| Caminhos comerciais GET/POST conhecidos | Encaminhamento apenas ao PocketBase Comercial |
| Caminhos nativos `/_/`, `/api/collections`, `/api/backups`, `/api/batch` | Negados antes da origem; acesso direto externo e lateral também negado |
| Caminhos percent-encoded, barra duplicada, traversal, diferenças de case, query estranha | Negados; testar caminho bruto e normalizado no ingresso real |
| OPTIONS, origin, CORS, headers | Preflight permitido apenas nas condições da política; não encaminhado ao backend |
| Corpo, timeout, taxa e concorrência | Limites efetivos documentados e testados; sem divulgar tokens |
| Autorização RPC indisponível/revogada | Falha fechada; não transformar falha em acesso |
| Rota direta por IP, domínio automático, socket publicado ou rede lateral | Ausência comprovada com evidência de rede e configuração |

**Guard referencial:** `commercial-core/goja/gateway-policy.mjs`. É código de referência, não configuração automática do Traefik. A migration 002 restringe as APIs nativas das coleções, mas **não** substitui a rede privada nem protege console superusuário.

## 2. Autoridade segregada — decisão de implantação futura

### Opção A (preferida se houver máquina de teste existente)

Reaproveitar `commercial-core/integration/c28-goja-real-auth.mjs` com PostgreSQL/GoTrue/PostgREST **temporários em máquina de teste isolada**, banco novo, identidades sintéticas e RPC/RLS candidatas, expostos ao futuro Comercial apenas por endpoint HTTPS de teste confiável. Confirmar alcance e TLS **antes** de iniciar HML; registrar responsáveis e desligamento ao fim do ensaio. Não há endpoint atualmente confirmado.

### Opção B (contingência)

Se não houver máquina externa já disponível, propor ensaio de autoridade descartável somente em ambiente de CI, sem conectividade HML persistente; ele verifica contrato/segurança, mas **não satisfaz** a necessidade de autoridade alcançável da futura HML. Não utilizar WhatsApp ou Renan-ai operacionais como substitutos.

A decisão entre A/B deve demonstrar custo incremental e limites. A VPS tem **1 vCPU**, com histórico de CPU a 100%; não implantar nela uma pilha adicional de Auth, Postgres e PostgREST sem reavaliar capacidade e obter autorização específica.

## 3. Custos e recuperação

- PocketBase HML proposto anteriormente: 1 réplica, teto inicial 256 MiB, 0,20 vCPU, volume próprio de referência 1 GiB; valores ainda condicionais.
- C.2.10 mediu 13,88 GiB de espaço disponível e 1.423 MiB de RAM disponível em um instante, sem garantia em picos.
- Consulta adicional em C.2.13 ao LEIA Monitor trouxe `status=partial`, série truncada, sem prova nova de capacidade do host. Consulta resumida à Hostinger retornou `not_configured`; não inferir queda do serviço.
- C.2.11: homologação **exclusivamente sintética, descartável e reconstruível** não exige backup externo periódico; restauração local verificada antes da aceitação. Produção requer backup individual cifrado em destino externo e restauração comprovada.

## 4. Revisão independente

Preparar pacote para **outro revisor identificado**, vinculado ao HEAD de código da PR: `commercial-core/pocketbase-runner/main.go`, hooks Goja, migrations 001/002, `goja/gateway-policy.mjs`, contrato da RPC e testes C.2.9. A própria documentação C.2.9 confirmou que a revisão anterior foi feita pelo mesmo implementador. **Nenhuma aprovação independente obtida nesta etapa.**

Perguntas objetivas ao revisor: o runner impede vazamento por redirecionamento sem romper chamadas legítimas? A identidade, sessão e revogação dependem exclusivamente da autoridade confiável? Há isolamento por organização, instância e conversa? O guard de ingresso no destino equivale ao contrato? A migration 002 e a rede impedem APIs nativas/console públicos? Documentar severidade, reprodução sintética, correções e parecer explícito.

## 5. Sequência para fechar a decisão de HML

1. Identificar mecanismo efetivo de filtro no Traefik/EasyPanel e seu suporte real, sem mudanças.
2. Confirmar máquina/endpoint HTTPS de teste isolado ou demonstrar impossibilidade sem novos recursos.
3. Obter parecer de revisor independente; corrigir somente achados comprovados na PR atual.
4. Confirmar limites da VPS, janela de implantação, critérios de parada e recuperação HML sintética.
5. Apresentar ao gestor **plano executável**, custos confirmados e GO/NO-GO; pedir autorização **separada** antes de provisionar HML.

## Decisão C.2.13

**GO para engenharia documental, preparação e revisão independente. NO-GO para implantar a HML ou operar.** A ausência comprovada do filtro real e de autoridade segregada alcançável permanece bloqueante. Não repetir os 44 testes C.2.9 sem mudança de código. Preservar BFF e sistemas paralelos; sem merge, deploy, DNS, credenciais, migration ou alterações na VPS.

Referências externas (documentação oficial):
- https://doc.traefik.io/traefik/reference/routing-configuration/other-providers/swarm/
- https://doc.traefik.io/traefik/v3.0/routing/routers/
- https://pocketbase.io/docs/going-to-production/
