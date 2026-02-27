=== CONTEXTO DE NEGÃ“CIO ===
# AGENTS.md â€” Contexto de NegÃ³cio para Agentes

## Quem somos
Diego Ã© empreendedor digital e desenvolvedor focado em automaÃ§Ã£o e IA aplicada a negÃ³cios. Os projetos centrais hoje sÃ£o: **Motor 100k** (meta de R$100k de lucro acumulado e priorizaÃ§Ã£o de execuÃ§Ã£o por impacto financeiro), **Radar PNCP** (produto de monitoramento de licitaÃ§Ãµes com alertas e venda ativa), **Canal GuyFolkz** (aquisiÃ§Ã£o de autoridade e leads em IA/automaÃ§Ã£o) e **SUPERBOT** (automaÃ§Ã£o de licitaÃ§Ãµes em evoluÃ§Ã£o).

## Stack TÃ©cnica
- Runtime: Node.js v22.14.0 / Python 3.10.10
- CLIs disponÃ­veis: codex 0.98.0, claude 2.1.0 (Claude Code), gemini, gh, git 2.48.1
- RepositÃ³rio principal: D:\jarbas_vida (branch master)

## Agentes DisponÃ­veis e Quando Usar Cada Um
- claude â†’ tarefas de refatoraÃ§Ã£o, arquitetura, anÃ¡lise de cÃ³digo complexo
- codex â†’ implementaÃ§Ã£o direta de features, correÃ§Ã£o de bugs pontuais
- gemini â†’ pesquisa, anÃ¡lise de dados, tarefas que precisam de contexto grande

## Regras de PR Pronto
Um PR sÃ³ estÃ¡ pronto quando:
1. Branch nÃ£o tem conflitos com master
2. node scripts/test_api.js passa sem erros
3. Commit message segue: feat/fix/chore: descriÃ§Ã£o clara
4. PR criado via gh CLI com descriÃ§Ã£o da tarefa

## Projetos Ativos
- jarbas_vida: D:\jarbas_vida (automaÃ§Ã£o, memÃ³ria, bridge)
- remote-executor: D:\jarbas_vida\skills\remote-executor (bridge HTTP para CLIs)

## ConvenÃ§Ãµes
- Sempre usar cwd no path do projeto
- Commits em portuguÃªs ou inglÃªs, consistente com o projeto
- Nunca commitar .env ou segredos


=== SUA TAREFA ===
Atualize o README.md adicionando uma seção curta chamada Orchestrator Smoke Test explicando que este commit valida execução não interativa com codex exec via bridge.

=== REGRAS ===
- Trabalhe APENAS nos arquivos necessÃ¡rios para esta tarefa
- NÃ£o altere configuraÃ§Ãµes globais ou .env
- Ao terminar, os arquivos devem estar prontos para commit
