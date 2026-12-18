# COMERCIAL C.2.1 — Evidências offline

## Decisão

NO-GO para homologação operacional. Os testes locais permitem continuar a revisão isolada. A autorização real de sessão e a configuração da identidade técnica ainda precisam de validação específica.

## Achados e correções

| Severidade | Evidência | Tratamento |
| --- | --- | --- |
| Alta | A identidade técnica original podia consultar outras organizações sem os filtros do BFF. | Regras PocketBase vinculam a organização à identidade técnica. Testes locais de leitura e criação cruzadas negadas. |
| Alta | A validação original não garantia revogação imediata de sessão. | Verificação de expiração e contexto JWT após validação pelo Auth. Verificador confiável de sessão ativa obrigatório, com recusa por padrão. Integração real pendente. |
| Alta | Consultas e replays podiam manter acesso após perda de acesso à conversa. | Revalidação do vínculo em oportunidades, propostas e revisões, inclusive na listagem e no replay. |
| Média | A chave do chat não incluía o contexto da conversa e do usuário. | Chave derivada de organização, usuário, conversa e chave recebida. |
| Média | Um token técnico configurado incorretamente poderia ser de superusuário. | Guarda de coleção no adaptador, além da validação de assinatura pelo PocketBase. |

## Leitura do esquema

Foram consultados metadados de colunas, políticas SELECT e funções de proteção do perfil. Os campos utilizados existem. As políticas exigem validação de perfil e vínculo de instância. O acesso depende do estado e das permissões de cada sessão. A proteção estrutural observada limita a alteração dos campos de autorização pelo cliente. Nenhuma consulta com sessão real de usuário foi executada. A inspeção de metadados não comprova o comportamento de todas as políticas em execução.

## Testes

Node com testes sintéticos e PocketBase 0.36.0 em diretório temporário. Cobertura de revogação simulada, expiração, ausência de perfil comercial, isolamento, regras efetivas do serviço, bloqueio de superusuário, concorrência, falha entre gravações, limites de entrada e preços. O teste de sessão usa um provedor simulado. Execute `PB_BINARY=/caminho/pocketbase npm test` em commercial-core.

## Pendências

- Implementar e validar uma autoridade confiável de sessões e concessões, com revogação e falha fechada. A integração não está configurada.
- Provisionar somente após autorização específica uma identidade técnica por organização, sem privilégios de superusuário. Definir renovação, rotação e armazenamento seguro.
- Validar RLS com sessões reais de duas organizações e testar revogação, mesclagem e concorrência em ambiente isolado autorizado.
- Avaliar custo das verificações por registro na listagem e implementar limites de frequência antes de habilitar o serviço.
- Manter a migração candidata fora de ambientes ativos. Nenhum deploy, merge, envio, OS ou alteração de sistemas operacionais foi realizado.
