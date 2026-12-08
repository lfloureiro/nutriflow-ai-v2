# NutriFlow AI no ai-agents

Destino: `192.168.1.210` (Debian 12). O `.20` e o Home Assistant, nao o ai-agents.

## Promocao explicita

GitHub Actions > **NutriFlow AI - promover para prod** > Run workflow.
Escolher a referencia e marcar `promover_para_prod`. Sem a caixa marcada, corre apenas
a verificacao. API/migracoes usam PostgreSQL descartavel de CI; o frontend usa o lockfile.
O job de publicacao recebe o SHA exato aprovado, num runner dedicado, e invoca uma copia
root-owned do script de promocao. Um push normal nao publica automaticamente.

O workflow novo so aparece na lista geral de Actions depois de existir na branch default;
enquanto estiver na branch de trabalho pode ser executado por GitHub CLI/API com `--ref`.
Nao se faz merge para main como efeito lateral de publicar.

Alternativa disponivel sem alterar main: executar `deploy.cmd -PromoteToProd` (ou
`deploy.cmd -PromoverParaProd`). Apos o deploy local, com alteracoes de codigo comitadas,
publica a branch e uma tag `production-*`. A tag explicita dispara verificacao e promocao
do mesmo SHA. Sem esse parametro, o deploy local nunca publica em producao.

## Instalacao

- Repositorio: `/opt/nutriflowai/repository`; releases imutaveis por SHA em `releases/`.
- Configuracao privada: `/etc/nutriflowai/compose.env` e `application.env` (0600).
- Base: volume Docker `nutriflowai_database` (PostgreSQL 18.4), sem porta publica.
- API: rede Docker, `APP_ENV=production`, sem debug nem seeds automaticos.
- Imagens de receitas: `/var/lib/nutriflowai/recipe-images`.
- Web: `127.0.0.1:18080`; proxy HTTPS existente conserva o endereco da v1.
- Autenticacao HTTP na Web e API, pois a v2 nao implementa login de utilizador.
  O ficheiro `/etc/nutriflowai/htpasswd` e privado e nao entra no Git.
- Backups antes de migrar: `/var/backups/nutriflowai/`.

## Copia inicial e recuperacao

A base local e copiada por `pg_dump -Fc`, transferida por SSH e restaurada apenas numa
base v2 nova. Nunca se restaura automaticamente por cima de uma base de producao existente.
As chaves de fornecedores sao transferidas em privado, nao por Git nem nos logs.

Antes de trocar o proxy, guardar configuracao Nginx, unidade systemd, codigo, publicacao
estatica e backup consistente SQLite da v1. A v1 sai do servico depois dos smokes da v2;
o backup nao e apagado. Para regressar a v1, repor a configuracao Nginx guardada, iniciar
`nutriflow-backend` e validar `nginx -t` antes do reload.

A promocao v2 faz build antes de interromper servicos, backup DB, pausa escritas,
migra e verifica a API. Em falha tenta repor imagens da release anterior, mas nao faz
restore automatico da DB: migracoes podem exigir intervencao especifica. Backups e
compatibilidade de esquema sao obrigatorios para um rollback de dados.

## Estado desta preparacao

Consultar o registo de instalacao desta sessao antes de considerar instalado ou publicado.
Estes ficheiros descrevem o mecanismo; a sua presenca, por si so, nao comprova um deploy.
