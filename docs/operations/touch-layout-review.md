# Revisão mobile e tablet — 8 de dezembro de 2026

O layout de toque deixa de herdar a composição de PC que tentava encaixar todo o
dashboard na altura da janela. Os cartões passam a ter altura definida pelo conteúdo,
texto legível e alvos de toque de pelo menos 44 px nas ações principais.

- Telemóvel: navegação com seis atalhos numa única linha; cabeçalho pode ocupar duas
  linhas e mantém sair, tema, idioma, definições e atualizar acessíveis.
- Tablet em retrato: largura útil completa, quatro refeições lado a lado quando há
  espaço e resumo familiar abaixo. Em paisagem, duas colunas para os painéis principais.
- Calendário em tablet: seleção dos sete dias e cartões do dia escolhido, sem aplicar
  o ajuste de altura do mapa compacto de PC. A escolha de outro dia mantém-se funcional.
- Receitas: duas colunas com texto e rótulos que quebram linha. A grelha e os filtros
  não podem aumentar a largura do documento e deslocar o painel lateral.
- Formulários: campos de 16 px para evitar zoom automático no Safari móvel. Margens
  seguras para as zonas reservadas do iPhone/iPad; painéis de detalhe continuam roláveis.
- PC com rato: mantêm-se o menu lateral e a composição compacta aprovada, incluindo
  janelas de 820 e 1024 px. As regras compactas ficam limitadas a rato/ponteiro preciso.

A implementação está em `apps/web/src/touch-layout.css`, carregado após as referências
de desktop. Não altera regras nutricionais, contas, receitas ou dados familiares.

## Verificação

`apps/web/e2e/touch-layout.spec.ts` usa apenas a API sintética do ambiente de testes.
São verificados 390×844, 768×1024, 820×1180, 1024×768, 1180×820 e 1366×1024 em claro e
escuro, além de compatibilidade de PC e dos formulários de conta. A largura de referência
é `document.documentElement.clientWidth`: em emulação móvel, `innerWidth` pode crescer
com conteúdo que transborda e esconder precisamente o erro que se pretende detetar.

Auditoria visual adicional em Chromium/Edge com dados sintéticos: configuração semanal,
perfil individual e detalhe de receita nas larguras 390, 820 e 1180, nos dois temas.
As capturas de revisão ficam em `artifacts/responsive-review/` e não entram no Git.
Esta validação por emulação não substitui uma passagem num iPad físico com Safari.

## Correção do CI — 9 de dezembro

O run E2E `48179411279` passou 67 testes e falhou dois, em claro e escuro, no
limite fixo de 370 px para os cartões de refeições do dashboard. A grelha fluida
produzia 373,984375 px numa janela de 1280×900, com todos os painéis dentro do ecrã.
A captura de falha confirmou que não havia corte nem sobreposição.

O teste passa a verificar as quatro refeições visíveis, contenção dos cartões na
grelha, separação entre o painel do dia e as ações e encaixe do dashboard na janela.
Não aumenta o limite arbitrário nem altera o layout aprovado. Web CI e UX E2E usam
`npm ci`, como a promoção para produção, para instalar as mesmas versões do lockfile.
Estas alterações são apenas de testes/CI; não promovem uma nova versão da aplicação.
