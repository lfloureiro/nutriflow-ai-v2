# NutriFlow AI v2 — estado de segurança e plano de reforço

Data: 9 de dezembro de 2026. Destino: ai-agents / NutriFlow AI v2.
Este documento distingue controlos implementados, evidência de testes e trabalho
pendente. Um gate verde não certifica segurança, conformidade ou adequação clínica.

## 1. O que já existe

| Área | Controlo implementado | Limite conhecido |
|---|---|---|
| Contas e famílias | Passwords com scrypt; sessões revogáveis; pertença de conta à família; autenticação obrigatória em produção | Recuperação de conta, MFA próprio e gestão completa de papéis ainda por concluir |
| Sessões e pedidos | Cookies HttpOnly, Secure em produção e SameSite Strict; rejeição de alterações cross-site; limites de login/registo no Nginx | Validar IP efetivo através de toda a cadeia de proxies e proteção contra abuso distribuído |
| Isolamento | Verificação de pertença em rotas de famílias, pessoas e recomendações; testes negativos entre contas | Falta uma matriz completa de autorização para todas as operações e identificadores |
| Rede e containers | DB/API sem portas públicas; web em loopback atrás do proxy; processos sem root; web read-only, tmpfs e capacidades removidas | Runner persistente partilha o host; não foi feito pentest ao host ou à rede |
| Segredos | Configuração privada fora do Git, permissões restritas; secret scanning e push protection GitHub | Não equivale a uma auditoria de informação pessoal em todo o histórico |
| Entregas | Verificação funcional e Security CI antes do deploy; SHA exato; entrypoint root-owned com sudo limitado; backup e health checks | Proteção central contra workflows antigos e promoção por digest ainda pendentes |
| Recuperação | Dumps privados; volume anterior preservado na transição; comparação de conteúdo no restauro | Cifra, retenção, cópia externa e exercício completo de desastre por formalizar |

## 2. Cobertura atual das Actions

| Workflow / scanner | O que verifica | Política |
|---|---|---|
| API CI | Migrações, metadados Alembic, Ruff, suite API | Falha impede aprovação funcional |
| Web CI | Testes frontend, TypeScript, imagens e build com lockfile | Falha impede aprovação funcional |
| UX E2E | Fluxos e ecrãs com API/DB sintéticas, incluindo diferentes resoluções | Nunca usa dados de produção |
| Deployment Script CI | Sintaxe PowerShell e gestão de processos/listeners Windows | Verificação sem mexer nos serviços reais |
| CodeQL | Python, JavaScript/TypeScript e GitHub Actions, queries security-extended | Findings com CVSS >= 7 bloqueiam |
| Dependências | npm audit, pip-audit e dependency review em PRs | npm high/critical; qualquer advisory pip; novas dependências high/critical bloqueiam |
| Segredos | Gitleaks no histórico, resultados redigidos | Qualquer deteção bloqueia |
| Infraestrutura e imagens | Trivy Docker config, API, web e DB; JSON e SBOM CycloneDX | High/critical bloqueiam, incluindo sem correção disponível |
| Runtime de produção | Restauro Debian/glibc para Alpine/musl, migrações e suite API no runtime novo | Obrigatório para o Security gate |
| Security gate | Agrega todos os scanners obrigatórios | Falhas, cancelamentos ou scans incompletos bloqueiam |

Actions externas estão fixadas por SHA e tokens são de leitura por defeito, com
permissões adicionais apenas onde necessárias. Relatórios de CI são conservados
por sete dias. Dependabot alerts/security updates e reporte privado foram ativados.
O agendamento semanal e a configuração Dependabot só ficam ativos ao integrar os
ficheiros na branch default; esta promoção não implica merge para main.

## 3. O que foi corrigido nesta intervenção

1. Atualizados Vite para 8.4.2, Vitest para 4.1.12 e dependências transitivas
   vulneráveis; npm audit deixou de reportar os avisos identificados.
2. Corrigida a herança dos headers no Nginx: Cache-Control nas locations retirava
   os headers de segurança do nível server. Testes verificam respostas reais,
   incluindo erros de upstream, para nosniff, same-origin e SAMEORIGIN.
3. API passou para Python 3.13 em Alpine 3.25 atualizado. pip é removido da imagem
   final após instalação; ferramentas de teste ficam numa etapa separada.
4. PostgreSQL passou de 18.4 Debian para 18.7 Alpine 3.25 atualizado, mantendo a
   major. Executa diretamente como postgres e retira gosu, cujo Go vendorizado
   continha avisos. Não se removem metadados do scanner nem se ignoram CVEs.
5. Corrigida a ordem da promoção: construir antes de interromper; parar escritas;
   exportar a base antiga antes de substituir a sua imagem.
6. Criado restauro lógico para um volume novo, com ICU en-US/UTF-8 e reconstrução
   de índices. Não se monta o cluster glibc diretamente em musl. Comparam-se hashes
   e contagens de todas as tabelas, sequências, extensões e índices inválidos.
   Um destino existente não ativo é recusado; o volume anterior fica preservado.
7. Acrescentados testes de autenticação/autorização: anónimo, cookie forjado,
   separação entre contas/famílias e alteração cross-site.
8. Introduzido Security CI obrigatório no workflow de promoção e atualizado o
   entrypoint root-owned do servidor, guardando a versão anterior.

## 4. Evidência de referência

Revisão validada antes da promoção: `b93343db84f90757967832befaf173ae3d8ff38b`.

- [Security CI 48407684613](https://github.com/lfloureiro/nutriflow-ai-v2/actions/runs/48407684613): todos os jobs aprovados; zero CVEs reportadas nas três imagens candidatas nesta execução.
- [API CI](https://github.com/lfloureiro/nutriflow-ai-v2/actions/runs/48407684700): aprovado; 480 testes API também aprovados no runtime musl pelo Security CI.
- [Web CI](https://github.com/lfloureiro/nutriflow-ai-v2/actions/runs/48407684782): 275 testes e build aprovados.
- [UX E2E](https://github.com/lfloureiro/nutriflow-ai-v2/actions/runs/48407684649): 69 testes de browser aprovados.
- [Deployment Script CI](https://github.com/lfloureiro/nutriflow-ai-v2/actions/runs/48407684778): aprovado.

Os scans anteriores eram de imagens candidatas construídas em CI, não dos antigos
containers publicados. O workflow de promoção volta a validar a revisão promovida.
Ausência de avisos conhecidos nesta execução não demonstra ausência de vulnerabilidades.

## 5. Segurança que falta corrigir ou adicionar

Prioridades: P0 antes de admitir dados pessoais reais; P1 no próximo ciclo de
reforço; P2 melhoria contínua. Responsável operacional: manutenção do projeto,
com revisão independente quando indicada. Não há exceções de CVE aprovadas.

| ID | Prioridade | Trabalho pendente | Critério de conclusão verificável |
|---|---|---|---|
| SEC-01 | P0 | Substituir credenciais de teste e definir política de passwords | Contas de teste removidas/rodadas; política aplicada; testes de passwords e rate limit |
| SEC-02 | P0 | Proteger main, workflows e ambiente production | Ruleset com checks obrigatórios; revisão de alterações sensíveis; restrição das referências promovíveis |
| SEC-03 | P0 | Impedir bypass por workflow antigo ou entrada manual | Entry point verifica independentemente a autorização e o resultado de segurança do SHA; teste negativo de tentativa de bypass |
| SEC-04 | P0 | Completar matriz de autorização por rota/operação/papel | Todas as rotas que usam IDs cobertas; testes de acesso cruzado, leitura e escrita sem alterar famílias reais |
| SEC-05 | P0 | Rever privacidade, consentimento/informação, retenção e eliminação | Política documentada e fluxos de exportação/eliminação testados; logs sem passwords/tokens/dados clínicos |
| SEC-06 | P0 | Rever fluxo de dados para fornecedores de IA | Inventário de dados enviados, minimização, condições de conservação e contratos/configuração revistos |
| SEC-07 | P0 | Cifrar e reter backups; cópia externa; testar recuperação | Restauro privado completo com RPO/RTO medidos, controlo de acessos e recuperação das chaves |
| SEC-08 | P1 | Recuperação de conta, alteração de password e gestão de sessões | Tokens de recuperação expiram e são de uso único; sessões revogadas após mudança sensível; testes de abuso |
| SEC-09 | P1 | Rever MFA/Cloudflare Access e cadeia de proxies | Política de acesso confirmada; cookies/TLS/IP efetivo e rate limit validados de ponta a ponta |
| SEC-10 | P1 | Isolar runner e atualizar host/SSH/Docker | Runner fora do host de dados ou isolamento equivalente; permissões mínimas, patching e revisão de acessos |
| SEC-11 | P1 | Fixar Python e imagens; promover o artefacto analisado | Lock Python com hashes; bases por digest; imagem publicada uma vez em CI, assinada e promovida por digest |
| SEC-12 | P1 | Scan do digest em execução e alertas de novas CVEs | Inventário de digests publicados; scan periódico; alerta com responsável e prazo de triagem |
| SEC-13 | P1 | DAST autenticado em staging, uploads, URLs e SSRF | Staging sintético; testes de URL interna/redirecionamento, tipos/tamanho de ficheiros e caminhos; relatório triado |
| SEC-14 | P1 | Inputs adversariais de IA/NLP e validação de outputs | Documentos não atribuem privilégios; propostas validadas contra regras obrigatórias; testes reproduzíveis |
| SEC-15 | P1 | CSP, HSTS e headers no ponto HTTPS | Políticas compatíveis com a app; teste automático da resposta externa e rollout sem quebrar fluxos |
| SEC-16 | P1 | Auditoria por utilizador e resposta a incidentes | Eventos mínimos sem dados sensíveis; alertas de abuso; runbook e simulação de revogação/recuperação |
| SEC-17 | P2 | Formalizar triagem de CVEs e exceções com validade | Cada exceção identifica CVE, digest, uso real, compensações, responsável, revisão e expiração |
| SEC-18 | P2 | Rever exposição pública e retenção de artifacts | Histórico/datasets/documentos revistos; artifacts só sintéticos e sem segredos; retenção justificada |

As credenciais existentes não são alteradas automaticamente nesta promoção. O
proprietário tinha solicitado credenciais simples para testes; SEC-01 continua
pendente antes da utilização com dados pessoais reais.

## 6. Operação e seguimento

Promover apenas pelo workflow “NutriFlow AI - promover para prod”, com a opção
explícita de produção ou tag `production-*`. Guardar o link da execução, SHA,
backup e resultado dos health checks no registo da entrega. Nunca anexar dumps,
fingerprints de dados, application.env ou passwords a um relatório público.

Na primeira transição, conservar o volume antigo e o backup; não limpar volumes
para resolver um bloqueio de promoção. Restaurar sobre uma base com novas escritas
exige decisão e plano específicos. A partir da troca, o volume antigo é um ponto
de recuperação histórico, não uma réplica atualizada.

Detalhe técnico: [auditoria e política de CI/CD](security-ci.md),
[operação em produção](ai-agents-production.md) e [política pública](../../SECURITY.md).

## 7. Promoção concluída em 9 de dezembro de 2026

- [Workflow de promoção 48410831429](https://github.com/lfloureiro/nutriflow-ai-v2/actions/runs/48410831429): sucesso, incluindo validação funcional, Security gate, ensaio de migração e deploy.
- Tag: `production-20261209-security-e407a7a2`.
- SHA efetivamente publicado: `e407a7a29e67c0528042b959b694b6288bb1abe5`.
- PostgreSQL 18.7 Alpine está ativo no novo volume `nutriflowai_database_alpine`;
  o antigo `nutriflowai_database` e o dump privado anterior à troca foram conservados.
- O restauro foi validado pela comparação de conteúdo das tabelas e estados das
  sequências antes de ativar a nova base. Migrações e health checks passaram.
- Verificação após publicação: aplicação e API disponíveis no origin, login da conta
  existente, abertura da família associada, isolamento face a outra família, cookies,
  logout/revogação e headers de segurança aprovados. API e DB saudáveis.
- Contagens antes/depois iguais: 3 famílias, 8 pessoas, 70 receitas e 106 refeições.
  Os smokes não alteraram receitas, restrições, planos ou compras; o teste de login
  criou e revogou apenas a sua sessão.
- A aplicação está em [nutriflow.lptd.casa](https://nutriflow.lptd.casa).
  Não foi feito merge para main como efeito da promoção.

Este registo documental foi acrescentado após o deploy; não altera o código da
release publicada. As pendências SEC-01 a SEC-18 mantêm-se abertas.
