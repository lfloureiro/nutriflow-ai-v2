# Segurança do CI/CD — auditoria de 9 de dezembro de 2026

## Inventário verificado

| Workflow | Cobertura anterior | Reforço nesta revisão |
|---|---|---|
| API CI | Migrações, metadados Alembic, Ruff, testes API | Actions por SHA; mais testes negativos de autenticação/autorização |
| Web CI | Testes, imagens geradas, TypeScript e build | Actions por SHA; dependências corrigidas e lockfile preservado |
| UX E2E | Fluxos funcionais e ecrãs com PostgreSQL sintético | Mantido; usa ambiente isolado, sem informação real |
| Deployment Script CI | Parser PowerShell e gestão de processos em Windows | Actions por SHA e setup-node atualizado |
| Promover para prod | Validação funcional, backup, migrações, health checks e runner dedicado | Depende também de Security CI para o SHA validado |
| Security CI (novo) | Não existia | SAST, dependências, segredos, configuração Docker, containers, SBOM e gate agregado |

O repositório é público. Na auditoria inicial: token de Actions de leitura por
defeito, sem aprovação automática de PR; secret scanning e push protection ativos;
Dependabot desativado; sem análise CodeQL; sem rulesets de branches e sem regras de
proteção no ambiente production. O runner de produção é self-hosted no servidor da
aplicação; os restantes jobs correm em GitHub-hosted runners.

Foram ativados os alertas Dependabot, as propostas de correções de segurança e a
comunicação privada de vulnerabilidades. As atualizações de pacotes, Docker e Actions
ficam configuradas em `.github/dependabot.yml`, sem auto-merge.

## Resultados iniciais e correções

- O npm audit encontrou 4 pacotes com avisos: Vite, Vitest, @vitest/mocker e
  source-map-js (dois high, dois moderate). São sobretudo ferramentas de desenvolvimento/
  build, não prova de exploração da aplicação publicada. As atualizações do lockfile
  para Vite 8.4.2, Vitest 4.1.12 e dependências corrigidas produziram zero avisos no
  novo npm audit. Os avisos da branch main só desaparecem após integrar a correção.
- Gitleaks 8.30.1, com checksum verificado e valores redigidos, analisou 3299 commits
  locais e não detetou segredos. Isto não é uma análise de dados pessoais nem garante
  a inexistência de credenciais que o scanner desconheça.
- Primeira execução Security CI: `48402125364`. Dependências, revisão de dependências,
  CodeQL nas três linguagens, segredos e configuração passaram. As três imagens
  reprovaram por CVEs e o gate agregado falhou corretamente.
- Contagens são ocorrências pacote/CVE, não vulnerabilidades únicas nem provas de
  explorabilidade: API 61 high (14 com correção indicada); web 13 high (todas com
  correção indicada); DB 215 high e 14 critical. Há repetições da mesma CVE em vários
  pacotes e bibliotecas usadas por utilitários, exigindo análise de aplicabilidade.
- A primeira correção atualizou os pacotes do sistema das imagens API/web no build;
  a revisão seguinte substitui as bases Debian vulneráveis da API e PostgreSQL por
  Alpine 3.25 atualizado. A API usa Python 3.13; a base continua na mesma major,
  PostgreSQL 18, atualizada de 18.4 para 18.7. Não foi relaxada a política do scanner.
- Na execução seguinte (`48403368619`), a imagem web ficou sem high/critical; a API
  ficou com 47 ocorrências de sistema sem correção indicada e 5 ligadas a bibliotecas
  vendorizadas do instalador pip. A imagem final deixa de incluir pip após instalar
  a aplicação; o CI confirma os imports da API e Alembic sem essa ferramenta.
- Foi identificada uma falha de herança de headers Nginx: `add_header Cache-Control`
  nas locations retirava a herança dos três headers declarados no server. As
  locations passam a declarar explicitamente esses headers e o CI verifica o Nginx
  real, incluindo respostas de erro, com um upstream fictício sem dados.
- O scan `48406126947` confirmou zero high/critical na API Alpine e no frontend.
  O PostgreSQL Alpine também ficou sem high/critical nos pacotes do sistema; restavam
  26 ocorrências no Go vendorizado pelo utilitário gosu. A imagem passa a executar
  diretamente como `postgres`, com o volume novo preparado para esse UID, e retira
  esse utilitário de mudança de utilizador, que deixa de ser necessário. Não se
  apagam metadados de pacotes nem se escondem resultados do scanner.

## Transição segura da base de dados

O volume glibc antigo **não pode ser montado diretamente na nova imagem musl**.
O Compose usa um novo volume, `nutriflowai_database_alpine`, mantendo
`nutriflowai_database` intacto. A promoção constrói as três imagens antes de parar
web/API; exporta a base antiga com as escritas paradas e antes de substituir o DB.
Faz restauro lógico numa instância temporária, sem portas publicadas, inicializada
com ICU en-US e UTF-8. O restauro reconstrói índices com a biblioteca de destino.

Antes de trocar, compara contagens e hashes do conteúdo de todas as tabelas,
estados de sequências, extensões e quantidade de índices inválidos. Os fingerprints
ficam privados junto do backup, nunca nos artifacts públicos. Extensões adicionais
exigem revisão explícita; um volume de destino já existente e não ativo bloqueia
a promoção para evitar sobrescrever uma tentativa anterior. Em falha, conserva os
volumes e tenta repor os serviços anteriores; não restaura dumps sobre escritas ativas.
Depois de uma transição bem-sucedida, os deploys seguintes reutilizam o volume ativo.

O job obrigatório `Production runtime and database migration` ensaia esta transição
com PostgreSQL Debian 18.4 e dados inteiramente fictícios, incluindo UTF-8, JSON,
relações e sequências. Verifica também a recusa de um destino já existente. Executa
migrações, `alembic check` e a suite completa da API na nova imagem musl com a nova
base. A imagem de testes é uma etapa separada; pip e dependências de testes não
fazem parte da imagem de produção.

O entrypoint root-owned foi atualizado antes da primeira promoção destas imagens,
com cópia privada da versão anterior. A promoção explícita de 9 de dezembro foi
concluída com sucesso na execução `48410831429`, publicando
`e407a7a29e67c0528042b959b694b6288bb1abe5`. O novo volume está ativo e o antigo
permanece preservado. Login, isolamento, headers e contagens foram verificados.
Ver [estado consolidado e backlog](security-status-and-backlog.md) para o registo
da entrega e os critérios de conclusão das 18 tarefas de reforço.

Relatórios/SBOM ficam nos artifacts de Security CI por 7 dias. Os ficheiros locais
em `artifacts/security-20261209/` e `security-reports/` são ignorados pelo Git.

## Política e limites

`Security gate` reprova se qualquer scanner obrigatório falhar ou não terminar. A
revisão de novas dependências é obrigatória em PRs e é omitida nos outros eventos.
Secrets bloqueiam sempre; npm bloqueia high/critical incluindo build/dev; pip-audit
bloqueia qualquer aviso; CodeQL bloqueia CVSS >=7; Trivy bloqueia high/critical,
incluindo vulnerabilidades sem correção disponível. Não há exceções automáticas.

O scan semanal e Dependabot só ficam agendados depois de integrar os ficheiros na
branch default. A promoção usa o workflow reutilizável e só instala o SHA verificado.
A tag explícita `production-20261209-security-e407a7a2` publicou esta revisão;
não foi feito merge para main como efeito da publicação.
Imagens são construídas em runners isolados, sem os ficheiros privados de produção.
São imagens candidatas da revisão, não uma leitura dos containers em execução.
O servidor ainda reconstrói as imagens no deploy e as dependências Python usam
intervalos de versões: falta um lock Python, build único com proveniência/assinatura
e promoção por digest, além de scan periódico do digest efetivamente publicado.

Ainda é necessário proteger main e os workflows/ambiente de produção. Versões antigas
do workflow de promoção e a execução manual do entrypoint root não são abrangidas
retroativamente pelo novo `needs: security`. O script instalado no servidor continua
root-owned, com sudo limitado; proteção central de releases e validação independente
dos resultados de segurança no entrypoint devem fechar essa possibilidade de bypass.

## Prioridades antes de dados pessoais reais

1. Manter a análise de CVEs em cada revisão e semanalmente; atualizar componentes
   e analisar novos resultados por vetor, uso real, privilégio e exposição.
   Não usar `ignore-unfixed` nem uma lista geral de exceções para obter um badge verde.
2. Substituir credenciais de teste, estabelecer política de palavras-passe,
   recuperação segura, revogação/limpeza de sessões e MFA/Access adequado. Há hashing
   scrypt e cookies HttpOnly/Secure/SameSite, mas isso não protege uma palavra-passe fraca.
3. Proteger main e revisões dos workflows; exigir Security gate e os checks funcionais;
   limitar releases a revisões aprovadas. Isolar/atualizar o runner de produção e o host.
4. Completar autorização por operação/papel e testes de todas as rotas que usam IDs
   em URL/corpo; manter a separação de famílias. Os testes atuais não equivalem a um pentest.
5. Definir retenção, exportação e eliminação de dados, consentimento/informação aplicável,
   trilho de auditoria por utilizador e política de logs sem passwords/tokens/corpos clínicos.
6. Confirmar cifra e retenção dos backups e fazer um restauro em ambiente isolado.
   A existência de dumps privados não prova recuperabilidade nem proteção em caso de cópia.
7. Rever o envio de textos/documentos aos fornecedores de IA, minimização de dados,
   contratos e configuração de conservação; testar inputs adversariais e validação
   das propostas. Dados extraídos de documentos nunca devem conferir privilégios.
8. DAST autenticado em staging (por exemplo ZAP), controlo de uploads/URLs externas
   e SSRF, CSP, HSTS no ponto HTTPS, cadeia de proxies/IP efetivo do rate limit,
   alertas operacionais e resposta a incidentes. DAST em produção não foi executado.
9. Completar a cadeia de fornecimento: lock Python, digests das imagens base, imagens
   publicadas/assinadas em CI, promoção do artefacto analisado e scan do digest em execução.

## Fontes primárias

- [GitHub: uso seguro de Actions](https://docs.github.com/en/actions/reference/security/secure-use)
- [CodeQL e linguagens suportadas](https://docs.github.com/en/code-security/concepts/code-scanning/codeql/codeql-code-scanning)
- [Trivy: scanners](https://trivy.dev/docs/latest/guide/)
- [pip-audit: modelo e limites](https://github.com/pypa/pip-audit#security-model)
- [Nginx: herança de add_header](https://nginx.org/en/docs/http/ngx_http_headers_module.html#add_header)
- [Vite: advisory encontrado](https://github.com/advisories/GHSA-587h-7wmj-h5pm)
- [source-map-js: advisory encontrado](https://github.com/advisories/GHSA-68fv-2mgg-jv7q)
