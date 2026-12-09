# NutriFlow AI no ai-agents

Destino: `192.168.1.210` (Debian 12). O `.20` e o Home Assistant, nao o ai-agents.

## Promocao explicita

GitHub Actions > **NutriFlow AI - promover para prod** > Run workflow.
Escolher a referencia e marcar `promover_para_prod`. Sem a caixa marcada, corre apenas
a verificacao. API/migracoes usam PostgreSQL descartavel de CI; o frontend usa o lockfile.
O job de publicacao recebe o SHA exato aprovado, num runner dedicado, e invoca uma copia
root-owned do script de promocao. Um push normal nao publica automaticamente.

O workflow novo pode nao aparecer no seletor manual enquanto nao existir na branch
default. A promocao por tag `production-*` ja foi executada e verificada nesta branch.
Nao se faz merge para main como efeito lateral de publicar.

Alternativa disponivel sem alterar main: executar `deploy.cmd -PromoteToProd` (ou
`deploy.cmd -PromoverParaProd`). Apos o deploy local, com alteracoes de codigo comitadas,
publica a branch e uma tag `production-*`. A tag explicita dispara verificacao e promocao
do mesmo SHA. Sem esse parametro, o deploy local nunca publica em producao.

## Instalacao

- Repositorio: `/opt/nutriflowai/repository`; releases imutaveis por SHA em `releases/`.
- Configuracao privada: `/etc/nutriflowai/compose.env` e `application.env` (0600).
- Base atual: volume Docker `nutriflowai_database_alpine` (PostgreSQL 18.7), sem
  porta publica. Volume original `nutriflowai_database` preservado como recuperacao.
- API: rede Docker, `APP_ENV=production`, sem debug nem seeds automaticos.
- Imagens de receitas: `/var/lib/nutriflowai/recipe-images`.
- Web: `127.0.0.1:18080`; proxy HTTPS existente conserva o endereco da v1.
- Contas da aplicacao, com palavras-passe scrypt e sessoes revogaveis de sete dias.
  Cookie HttpOnly, SameSite=Strict, Secure em producao. Cada conta so acede as suas
  familias; os endpoints de pessoas e recomendacoes tambem verificam pertença.
  O Cloudflare Access existente mantem-se. O antigo Basic Auth e substituido pelo
  formulario da aplicacao, evitando dois logins NutriFlow independentes.
- Backups antes de migrar: `/var/backups/nutriflowai/`.

## Copia inicial e recuperacao

A base local e copiada por `pg_dump -Fc`, transferida por SSH e restaurada apenas numa
base v2 nova. Nunca se restaura automaticamente por cima de uma base de producao existente.
As chaves de fornecedores sao transferidas em privado, nao por Git nem nos logs.

Antes de trocar o proxy, guardar configuracao Nginx, unidade systemd, codigo, publicacao
estatica e backup consistente SQLite da v1. A v1 sai do servico depois dos smokes da v2;
o backup nao e apagado. Para regressar a v1, repor a instalacao e publicacao estatica
guardadas nos caminhos originais, reinstalar a unidade systemd guardada, executar
`systemctl daemon-reload`, iniciar `nutriflow-backend`, repor Nginx e validar
`nginx -t` antes do reload. Esta operacao e manual e nao se aplica sobre dados v2.

A promocao v2 faz build antes de interromper servicos, pausa escritas, backup DB,
migra e verifica a API. Em falha tenta repor imagens da release anterior, mas nao faz
restore automatico da DB: migracoes podem exigir intervencao especifica. Backups e
compatibilidade de esquema sao obrigatorios para um rollback de dados.

### Atualizacao de seguranca preparada em 9 de dezembro

API e PostgreSQL passam a imagens Alpine 3.25 atualizadas; PostgreSQL 18.7 mantem
a major 18. O novo DB executa como postgres, sem o utilitario gosu. O volume
`nutriflowai_database` da instalacao inicial nao e reutilizado por musl: a primeira
promocao exporta a base antiga e restaura num novo `nutriflowai_database_alpine`,
recriando os indices com ICU en-US. Todos os registos e sequencias sao comparados
antes da troca. O volume anterior e o dump ficam preservados, sem limpeza automatica.
Uma tentativa anterior com volume de destino existente bloqueia em vez de sobrescrever.

O Security gate exige tambem um ensaio desta transicao em CI com dados ficticios
e a suite API completa no novo runtime. Ver detalhes e limites em
[Seguranca do CI/CD](security-ci.md). Atualizar a copia root-owned de `promote.sh`
antes da primeira promocao. A instalacao do script nao publica uma nova versao.

Promocao concluida em 9 de dezembro: tag `production-20261209-security-e407a7a2`,
SHA `e407a7a29e67c0528042b959b694b6288bb1abe5`,
[execucao 48410831429](https://github.com/lfloureiro/nutriflow-ai-v2/actions/runs/48410831429).
Gate e deploy aprovados. Login, familia associada, isolamento, headers e saude dos
servicos verificados; contagens mantidas (3 familias, 8 pessoas, 70 receitas,
106 refeicoes). Ver [estado de seguranca e backlog](security-status-and-backlog.md).

## Instalacao verificada em 8 de dezembro de 2026

- URL conservado da v1: `https://nutriflow.lptd.casa`.
- O Nginx tambem aceita `nutriflowai.lptd.casa`, mas esse alias nao tinha registo DNS
  na verificacao. Nao foi alterado o DNS nem o Cloudflare Access existente.
- Codigo de producao: `3c4af203f20927b83cc31f55b66143f03f7d1f80`, frontend v2.1.23.
- Runner: `ai-agents-nutriflowai`, utilizador sem privilegios `nutriflowci`; sudo
  limitado ao entrypoint root-owned de promocao. Runner v2.338.2 descarregado com
  digest SHA-256 verificado; atualizar explicitamente antes do limite de suporte.
- GitHub Actions estavam desativadas no repositorio e foram reativadas para cumprir
  a promocao. Nao e necessario alterar main.
- Primeira tentativa de pipeline falhou no quoting do healthcheck PostgreSQL;
  corrigido sem alterar dados. A segunda promocao passou integralmente:
  https://github.com/lfloureiro/nutriflow-ai-v2/actions/runs/48165010352
- Verificacao em PostgreSQL isolado: 470 testes API passaram. Frontend: 275 testes,
  TypeScript e build passaram. O deploy foi executado pelo runner no servidor e
  guardou backup antes da migracao. Nao ha restore da base local em deploys futuros.
- E2E completo, workflow separado: 51 passaram e 2 falharam em verificacoes visuais
  de altura (cerca de 374px vs limite 370px). Nao e falha de creditos nem foi relaxada
  a assercao. O gate de promocao atual cobre API, frontend, build e smoke de producao;
  nao deve ser descrito como aprovacao integral de todos os E2E.
- Dump local/restaurado com SHA-256 coincidente. Contagens principais verificadas:
  2 familias, 8 pessoas, 70 receitas, 106 refeicoes. Nenhum seed de desenvolvimento
  foi executado em producao. Imagens estaticas estao no build; nao existiam imagens
  adicionais no diretorio runtime local configurado.
- API e frontend de producao responderam com autenticacao; acesso anonimo a API
  devolve 401. O acesso Internet continua sujeito ao login Cloudflare Access. Sem
  essa sessao, a verificacao HTTPS externa termina na pagina de login existente,
  pelo que nao e prova de navegacao autenticada integral pelo exterior.
- V1 parada, desativada e retirada dos caminhos ativos. Instalacao, ficheiros web e
  unidade systemd foram movidos para `/var/backups/nutriflowai/v1-before-v2-20261208/`.
- Credenciais e IDs para abrir familias: ficheiro local privado
  `backups/prod-bootstrap/acesso-producao.txt`. Nao comitar nem copiar para logs.

## Contas e familias (atualizacao posterior a instalacao inicial)

Criar conta e familia e uma transacao unica. Uma familia abre automaticamente; varias
familias podem ser escolhidas no seletor. Criar outra familia com sessao iniciada
associa-a a essa mesma conta. Nao existe listagem global nem adesao por UUID publico.
O administrador associa familias preexistentes com `python -m app.manage_account
UTILIZADOR FAMILY_UUID`, fornecendo a palavra-passe por stdin. A operacao e idempotente
e nao altera uma palavra-passe existente nem os dados da familia. A conta de testes
do proprietario e associada a familia existente, sem duplicar pessoas ou planos.

A migracao e apenas aditiva. O entrypoint root-owned de promocao precisa de ser
atualizado nesta transicao: o smoke anonimo passa a `/api/auth/me` (401), pois
`/api/health` e publico. Copias do entrypoint sao guardadas antes da substituicao.
Login/registo limitados no Nginx; alteracoes com origem cross-site rejeitadas.
Autenticacao sempre ativa em producao. Para testar o mesmo fluxo localmente, usar
`NUTRIFLOW_AUTH_ENABLED=true` numa base com migracoes aplicadas e contas associadas.
Os ambientes de testes e desenvolvimento conservam compatibilidade sem essa flag.

Convites, recuperacao e alteracao de palavra-passe sao trabalho futuro; nao se
deve apresentar esta primeira gestao de contas como um sistema completo de convites.
