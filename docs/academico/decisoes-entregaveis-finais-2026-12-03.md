# NutriFlow AI / Casa à Mesa — decisões para os entregáveis académicos finais
Data de registo: 2026-12-03
Estado: âmbito confirmado pelo autor, anterior à produção final dos documentos.
Repositório: lfloureiro/nutriflow-ai-v2. Este documento é exclusivamente académico: **não constitui instrução para alterar o código nem os dados familiares**.

## Entregáveis atualmente solicitados

Segundo a instrução mais recente transmitida pelo aluno, a entrega final contém **apenas**:
1. **Case Study** — até 10 páginas;
2. **Pitch** — até 5 minutos, em MP4 ou ligação para visualização;
3. **Relatório final** — entre 15 e 50 páginas.

**Não é exigida agora a entrega do código-fonte nem de um ZIP técnico em separado**. Um descritor curricular anterior mencionava um ZIP de implementação; usar o âmbito atual comunicado pelo aluno como regra de trabalho, sem incluir automaticamente esse ZIP. Descrever arquitetura, implementação, GitHub, decisões técnicas e testes dentro dos três entregáveis, com imagens, diagramas, capturas e evidências apropriadas. Não publicar dados ou informações familiares privadas.

## Princípio de maturidade: demonstrar o existente, projetar o futuro

**Não se espera que todas as funcionalidades estejam já implementadas.**
- Para o que **está implementado**, explicar e demonstrar o funcionamento, a evidência disponível, as limitações e os resultados observados.
- Para o que **está parcialmente implementado**, identificar o que funciona e o que permanece previsto, sem misturar ambos.
- Para o que **ainda não está implementado**, descrever **como se pretende desenvolver**, com arquitetura, metodologia, dependências, fases, mecanismos de validação e métricas planeadas.
- Não afirmar que uma experiência, modelo, entrevista, avaliação, teste ou funcionalidade foi realizado quando ainda é proposta.

Esta distinção deve ser visível ao longo dos três documentos, recorrendo se necessário às etiquetas **Implementado / Em evolução / Planeado**.

## Centralidade de IA e Machine Learning

O projeto insere-se numa pós-graduação de IA e ML; o uso extensivo e crítico de IA faz parte do método de desenvolvimento: exploração do desafio, entrevistas/personas simuladas, ideação, desenho e prototipagem, suporte à implementação, análise, testes com utilizadores sintéticos e produção audiovisual do pitch. Documentar ferramentas, prompts representativos, decisões, intervenções humanas, resultados e limitações.

A componente de **Machine Learning deve receber especial destaque**, mesmo quando o modelo próprio ainda não foi treinado:
- Explicar e demonstrar os motores de regras, recomendações, avaliações e fluxos existentes, sem chamar-lhes modelos próprios treinados quando não o são.
- Formular o plano de evolução para um **modelo próprio de recomendação/ranking de refeições**: problema, objetivo, variáveis e características, dados necessários, consentimento e pseudonimização, eventos de feedback, rotulagem, qualidade e enviesamentos.
- Descrever o pipeline proposto: construção/versão de datasets, separação temporal e por agregado para treino/validação/teste, baselines de regras/popularidade, modelos candidatos, treino, afinação, avaliação offline, eventual avaliação controlada, explicabilidade, inferência e rollback.
- Definir métricas **a medir no futuro** (por exemplo NDCG@K/Recall@K, cobertura, diversidade, cold start, adequação e latência), sem fabricar resultados numéricos.
- Indicar como as regras obrigatórias de elegibilidade alimentar, alergias, FODMAP dependente de dose e validação humana se mantêm **fora do controlo autónomo do modelo**, antes e depois do ranking.
- Desenvolver plano de MLOps: versionamento de dados/modelos/código, registo de experiências, qualidade, testes, monitorização, drift, auditoria, re-treino e governação.
- Distinguir também a proposta futura de NLP/embeddings para extração/associação de receitas dos mecanismos atualmente funcionais.

A qualidade do trabalho académico deve ser avaliada pela clareza da proposta técnica e da fundamentação, **não por simular uma implementação inexistente**.

## Ângulo e âmbito de cada entregável

### Case Study (até 10 páginas)
Estudo de caso de **resolução de problemas**, focado num percurso funcional completo e ilustrativo: criar contexto familiar sintético, selecionar refeição/receita, identificar conflitos, adaptar várias substituições, validar por pessoa/porção, planear e chegar às compras. Tomar o caso de adaptação de almôndegas como cenário candidato; confirmar os passos realmente demonstráveis e rotular o que for uma simulação ou desenho futuro. Enquadrar com problema, pesquisa, ideação, prototipagem, escolhas, demonstração, avaliação e recomendações. **Não** reduzir a um manual de navegação ou a um plano de negócios.

### Pitch (até 5 minutos)
Narrativa audiovisual em português europeu, demonstrando problema, processo, papel da IA, aplicação real, cenário exemplar, valor, limitações e próximos passos. Preferência criativa: avatar digital do próprio autor, mediante materiais e consentimento, voz portuguesa e capturas reais da aplicação, identificando transparentemente o uso de IA generativa. Respeitar o formato exigido na tarefa final.

### Relatório (15–50 páginas)
Documentar **todo o projeto e todas as fases, desde o primeiro Design Challenge até aos resultados e plano de evolução**: pesquisa/ideação, personas, matrizes, low/high fidelity, implementação funcional, arquitetura/dados, aplicações de IA e ML, testes/validação, métricas/evidência, limitações, bibliografia APA 7 e conclusões. Usar material e decisões já registados em conversas, documentos e GitHub.

Adicionar secção autónoma de **Reflexão crítica sobre MLOps, Agentic Ops e o projeto**, com:
1. Nível de maturidade do projeto;
2. Ciclo Perceive–Reason–Decide–Act;
3. Guardrails e responsabilidade;
4. Avaliação e evidência;
5. Ética, privacidade e responsabilidade;
6. Referências bibliográficas.

Discutir em cada ponto a situação atual versus estado pretendido, decisões e trade-offs, com referências fundamentadas.

## Validação: distinguir agentes sintéticos de pessoas

A pós-graduação incentiva IA para gerar personas, simular utilizadores e realizar testes exploratórios. É legítimo incluí-los **devidamente identificados como sintéticos**, especificando prompts, tarefas, mecanismos de observação, evidência, resultados e limites da simulação. Testes automatizados de UX/API/CI são outra categoria. Não classificar comportamento simulado como observação empírica de pessoas reais. Testes reais, se existirem, são identificados separadamente.

## Disciplina editorial

- Os três entregáveis são versões complementares e consistentes do mesmo projeto, sem obrigação de implementar tudo antes de escrever.
- Usar estatutos **Implementado / Parcial / Planeado** nos factos técnicos e **Observado / Simulado / Proposto** na evidência.
- Citar fontes verificáveis, explicitar desconhecidos, não inventar dados clínicos, métricas ou resultados.
- A documentação académica não altera funcionalidades, base de dados nem aprova automaticamente merges.
- Só iniciar produção final depois de consolidar o plano e a evidência por fase.
