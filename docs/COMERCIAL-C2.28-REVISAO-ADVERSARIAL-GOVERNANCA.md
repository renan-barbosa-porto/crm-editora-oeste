# COMERCIAL C.2.28 — Revisão adversarial assistida por IA e governança de gestor único

Data: 17/12/2026. PR #2, branch `feature/comercial-c2-core-20261216`. HEAD de partida `24b9041aa39fdcba12b59ccdabcb4a3cf40d11e6`. Evidência de código e integração aprovada `346735579750df551ca4b721aaf2667d5ec813e5`, CI `50185247013` PASS; ensaio local de recuperação `50191272650` PASS. Nenhum código ou migration alterado nesta etapa.

## 1. Decisão de governança — aplicação condicionada

O gestor informou ser o único responsável pelo projeto e não possuir revisor humano distinto. A exigência de revisão independente dos documentos C.2.19/C.2.27 **não foi cumprida**: PR #2 tem zero reviews formais e nenhum parecer de terceiro. Esta C.2.28 propõe uma **exceção de processo para preparação e futura homologação estritamente sintética e segregada**, não uma declaração de equivalência entre IA e auditoria humana.

Modelo proposto:
- Avaliação adversarial por IA em registro próprio, com SHA, caminhos examinados, evidências, severidade e limitações. O próprio assistente que apoiou o desenvolvimento não é independente; não registrar `APPROVE` de outro revisor nem autorizar automaticamente merge.
- Aceite explícito do gestor, por etapa, dos riscos residuais. A autorização geral para preparar C.2.28 **não equivale** a autorização para HML, merge, deploy ou produção.
- Provas reproduzíveis de segurança e recuperação em CI como evidência objetiva; testes em runner local não comprovam topologia real, política efetiva de firewall ou capacidade da VPS.
- Produção, dados reais e comunicação com clientes **não estão cobertos por esta exceção**. Revisão externa independente continua fortemente recomendada e deve ser reavaliada antes de produção. Onde política organizacional, contrato ou regra externa tornar o terceiro obrigatório, esta proposta não pode dispensá-lo.

**Decisão presente:** GO somente para documentação, análise e coleta de evidências. NO-GO para homologação na VPS, merge, deploy, migrations operacionais e uso real.

## 2. Método e escopo da revisão adversarial

Revisão estática assistida por IA, sem assumir identidade de revisor externo. Foram lidos diretamente na PR:
- `commercial-core/pocketbase-runner/ingress_install.go` e `ingress_policy.go`;
- `commercial-core/goja/commercial-lib.js` e `commercial.pb.js`;
- `commercial-core/supabase-candidate/authority.sql`;
- `docs/COMERCIAL-C2.19-ENCAMINHAMENTO-REVISAO.md` e `docs/COMERCIAL-C2.27-DIAGNOSTICO-INFRAESTRUTURA.md`.

A avaliação examina limites de ingresso, sessão, concessões, RLS, cadeia de autorização por conversa, idempotência, paginação e PDF. Não é pentest, SAST externo, prova de rede nem revisão integral de todas as linhas/dependências. Não se repetiram testes; reutilizados logs CI verificados C.2.24.1/C.2.26.

## 3. Achados e riscos a tratar

| ID | Grau | Evidência estática | Efeito / ação |
|---|---|---|---|
| C228-01 | **Bloqueio operacional** | `ingress_install.go` compara `r.Host` com host comercial e restringe rotas. `commercialRouteAllowed` restringe caminhos/métodos. Isso protege o runner, mas um cliente fora do Traefik pode enviar Host arbitrário. C.2.27 não obteve bind/rede/roteador efetivos. | Não declarar isolamento. Antes de HML, comprovar porta não publicada, segregação de rede, regras efetivas Traefik, acesso lateral e firewall/TLS. Host header não é controle suficiente contra acesso à origem. |
| C228-02 | **Bloqueio de capacidade** | C.2.27: 1 vCPU/4 GiB, pico mensal ~3,10 GiB, disco +13,02 GB. Sem `MemAvailable`, `df`, swap, pressão de I/O, logs/volumes e uso de rede. | Medir antes de instalação. Sem folga/causa do crescimento demonstradas, NO-GO para VPS. Não executar limpeza ou ajustar firewall automaticamente. |
| C228-03 | **Médio — integridade de UX** | `commercial-lib.js` `handle(action==='list')` faz consulta paginada por organização e só depois filtra itens não autorizados via `access`. | Uma página pode conter menos itens, inclusive zero, embora existam registros acessíveis em páginas posteriores. Não parece divulgar registros, mas prejudica paginação e contagem. Registrar como limitação de UX para correção mínima antes da interface operacional. Validar consulta/autorização sem ampliar o orçamento de chamadas nem permitir vazamento. |
| C228-04 | **Médio — formato da proposta** | `commercial-lib.js` `pdf()` usa renderização ASCII/Helvetica determinística, restringe cada linha a 120 caracteres, sem marca visual final nem dados contratuais completos. | É prova funcional de geração PDF, não layout comercial pronto. Exigir validação visual, caracteres portugueses, dados legais e regras de apresentação antes de usar propostas com clientes. |
| C228-05 | **Operacional — configuração crítica** | `authority.sql` é SQL candidato com funções SECURITY DEFINER e revogações; CI real local comprovou sessão, grant/revogação e RLS com fixtures. Não há prova de compatibilidade integral da política com projeto operacional nem de autoridade HML segregada. | Proibir aplicação da migration em Supabase operacional e uso de tokens reais até validação segregada e autorização específica. |
| C228-06 | **Baixo/residual — validação do transporte** | `ingress_install.go` aceita requisições sem Origin por desenho; origens presentes são checadas contra allowlist HTTPS. `ingress_policy.go` restringe caminhos crus, mas CORS não é autenticação. | Não usar Origin nem Host como substitutos de TLS, token válido, rede privada, rate limiting e políticas de gateway. Testar cenários de acesso direto ao origin na HML. |
| C228-07 | **Recuperação parcial** | CI C.2.26 exercitou migrations, linha sintética SQLite, backup, hash, integridade e restauração. | Falta manifest de configuração sem segredos, anexos e procedimento de reconstrução completa do serviço/roteador. Não confundir restauração do banco sintético com desastre operacional. |

Os achados C228-03/04 são limitações concretas de produto; não se demonstrou exploração de segurança através deles. Não inferir vulnerabilidade crítica sem reprodução. Não houve alteração de regras de runtime.

## 4. Matriz de decisões por estágio

| Estágio | Condições | Situação |
|---|---|---|
| Preparação offline | CI protegido + recuperação sintética + documentação de riscos | **GO**, sem efeitos operacionais |
| Solicitar autorização específica de HML | Inspeção administrativa real de filesystem/RAM/I-O e logs; isolamento/binds/Traefik/firewall e DNS/TLS comprovados; recuperação/configuração local reproduzível; gestor aceita nominalmente a ausência de terceiro para HML sintética | **NO-GO hoje** |
| HML sintética segregada | Autorização específica, limites de recursos definidos, sem dados produtivos, observabilidade/rollback, testes negativos de acesso externo/lateral | **NÃO AUTORIZADA** |
| Merge/produção | Revisão de interface, operação segura, política de backup, autorização e decisão separada sobre auditoria externa | **NÃO AUTORIZADOS** |

## 5. Evidências administrativas exatas ainda necessárias

Leitura somente leitura com saída sanitizada: `df -hT`, `free -h`, `swapon --show`, `vmstat 1 5`, `iostat -xz 1 5`, `docker system df -v`, tamanhos de diretórios/volumes/logs, `ss -lntup`, redes/binds/ports e routers/TLS do Traefik, estado efetivo do firewall local e do grupo Hostinger marcado `is_synced=false`. Limitar `docker inspect` aos campos não secretos; não expor variáveis de ambiente, chaves, tokens ou contatos. Não executar `prune`, `rm`, `truncate` ou sincronização de firewall.

## 6. Resultado

Revisão adversarial documental assistida por IA concluída **sem aprovar código por terceiro**. A ausência de reviewer não deve paralisar novas pesquisas offline, mas nenhuma exceção de governança elimina os gates técnicos críticos para HML. PR #2 permanece rascunho; evidências C.2.24.1/C.2.26 preservadas; BFF contingente e trabalhos paralelos inalterados.
