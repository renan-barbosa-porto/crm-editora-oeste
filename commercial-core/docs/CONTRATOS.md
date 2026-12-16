# Contratos C.2

Todos os caminhos exigem Bearer Supabase válido. Respostas usam no-store. Organização e papéis são resolvidos no servidor. Escritas exigem Idempotency-Key de até 100 caracteres. O mesmo identificador com conteúdo diferente retorna 409. O corpo é limitado a 64 KiB. Falha de identidade ou armazenamento retorna erro sem detalhes internos.

## Rotas implementadas no handler offline

| Método e caminho | Operação |
| --- | --- |
| GET /api/commercial/v1/{kind}?page=1&limit=20 | Lista paginada, limite máximo 50 |
| GET /api/commercial/v1/{kind}/{id} | Consulta por organização |
| POST /api/commercial/v1/categories | name, parentId opcional |
| POST /api/commercial/v1/items | name, categoryId, unit, priceMode, priceCents para preço fixo |
| POST /api/commercial/v1/templates | templateKey, version, name, categoryId, fields |
| POST /api/commercial/v1/opportunities | title, contactId, conversationId verificados |
| POST /api/commercial/v1/quotes | opportunityId, cria rascunho |
| POST /api/commercial/v1/revisions | quoteId, revisionNo, templateId, answers, items com itemId e quantity |
| POST /api/commercial/v1/conversations/{conversationId}/quote-drafts | title, cria oportunidade e rascunho idempotentes |

kind aceita categories, items, templates, opportunities, quotes e revisions. A criação de catálogo e modelos exige admin. O preço manual em uma linha exige reviewedPriceCents e admin. O modo pod_engine retorna 409 até integração homologada. Modelos aceitam campos text, number, integer, choice, boolean e date, com key, label, required e options para choice. A versão de modelo é única por organização. A revisão é única por proposta e número. Cada revisão guarda os preços e descrições usados no momento da criação.

O fluxo de chat verifica a conversa e o contato canônico através de consultas com o token do usuário e exige vínculo com a instância na organização. Uma falha parcial entre oportunidade e proposta pode ser retomada com a mesma chave. Nenhuma rota envia mensagens, cria OS ou altera o PDF. Envio, leitura, aceite, acompanhamento, métricas e revisão visual do PDF ficam para fases posteriores. A interface deve continuar lazy e preservar o chat.

## Homologação futura

1. Aprovar instância comercial isolada e política de backup, sem reaproveitar o volume POD. Confirmar disponibilidade de recursos e TLS antes de provisionar.
2. Em ambiente descartável autorizado, instalar a migração candidata e provisionar identidade técnica sem superusuário. Configurar renovação segura do token e restringir acesso de rede.
3. Validar sessão real, RLS de profiles, conversations, whatsapp_contacts e user_instance_permissions. A configuração inicial exige organization_id no perfil e vínculo explícito da instância. Ausência de dados nega acesso. Confirmar regra de acesso a todas as propostas da organização com o gestor.
4. Testar dois usuários e duas organizações, revogação, contato mesclado, token expirado, conflito simultâneo, indisponibilidade e limites. Testar restauração de backup.
5. Integrar o PDF existente mediante contrato de dados revisado. Integrar o motor POD somente por contrato versionado autorizado, preservando cálculo e total exato no servidor. O endpoint público de solicitação não substitui um contrato de cálculo autenticado.
6. Só após aprovação específica conectar a interface do chat. Envio manual e evidência durável de mensagem ficam para etapa própria.

## Riscos

A autoridade candidata de sessões e concessões ainda precisa de homologação. Sem a RPC o acesso é negado. O serviço técnico tem alcance entre organizações e depende do isolamento no BFF. A verificação Supabase usa uma RPC autenticada e RLS, com latência e disponibilidade externas. O perfil pode não ter organização e as políticas atuais podem impedir a leitura necessária. Não foram feitas chamadas autenticadas com usuário real. A criação do rascunho é recuperável por idempotência, com duas gravações independentes. Limites de frequência, observabilidade, gestão de segredos e política CORS precisam ser definidos na implantação.

## Contatos e PDF

whatsapp_contacts possui id, remote_jid, phone_number, merged_into, is_canonical e instance_id. Não há coluna email observada nessa tabela. Recomenda-se avaliar inclusão futura de email nullable, com validação, acesso RLS e sem preenchimento automático. O campo não será usado para identificar ou unir contatos. O PDF do CRM legado em src/lib/pdf-generator.ts permanece referência visual. Nenhuma fórmula de preço ou gerador foi copiado. O contrato público POD exige contato e consentimento e retorna protocolo com preço recalculado no servidor.
