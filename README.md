# Jarbas Memory Core

API central do Jarbas para:

- memoria (`/memory/*`)
- estado vivo do bridge remoto (`/bridge/*`)
- fila e controle de tarefas (`/tasks/*`)

Esse servico e o ponto de verdade que o OpenClaw deve consultar.

## Objetivo operacional

Com essa arquitetura, o Jarbas consegue:

1. receber tarefas suas e dos clientes
2. manter backlog e status em aberto
3. descobrir automaticamente URL/token atuais do bridge
4. acionar CLIs no seu PC via `remote-executor` (Codex, Claude CLI, PowerShell, etc.)

## Endpoints principais

### Publico

- `GET /` health do Jarbas Memory Core

### Memoria

- `POST /memory/save`
- `POST /memory/get`
- `POST /memory/search`
- `POST /memory/list_recent`

### Bridge dinamico

- `POST /bridge/sync` atualiza URL/token/health atuais do bridge
- `POST /bridge/current` retorna bridge atual (com token mascarado por padrao)
- `POST /bridge/healthcheck` testa `health_url` salvo
- `POST /bridge/proxy` faz proxy para o bridge remoto atual (sem depender de URL do tunnel no OpenClaw)

### Tasks

- `POST /tasks/save` cria/atualiza task
- `POST /tasks/get` busca task por id/key
- `POST /tasks/update_status` muda status com historico
- `POST /tasks/list` lista com filtros (open_only, client, assignee, etc.)
- `POST /tasks/summary` resumo agregado por status

OpenAPI completo: `openapi.json`

## Setup local

```bash
npm install
npm start
```

Servidor padrao: `http://localhost:8787`

## Variaveis de ambiente

Arquivo de exemplo: `.env.example`

- `JARBAS_MEMORY_AUTH_TOKEN`: token Bearer da API
- `JARBAS_MEMORY_DIR`: diretorio de persistencia
- `PORT`: porta HTTP

## Integracao com o bridge do PC

No PC local, o script `skills/remote-executor/capture-tunnel-url.js` agora:

1. captura a nova URL do Cloudflare Tunnel
2. envia WhatsApp via Evolution API
3. chama `POST /bridge/sync` no Jarbas Memory Core

Para isso funcionar, configure no `.env` do `remote-executor`:

- `BRIDGE_TOKEN`
- `JARBAS_MEMORY_URL` (URL do Jarbas Memory Core)
- `JARBAS_MEMORY_TOKEN` (token da API do Jarbas)
- `EVOLUTION_URL`
- `EVOLUTION_KEY`
- `EVOLUTION_INSTANCE`
- `NOTIFY_NUMBER`

## EasyPanel (o que precisa fazer)

1. Deploy deste repo com volume persistente montado em `/app/jarbas_memory`
2. Definir `JARBAS_MEMORY_AUTH_TOKEN` (obrigatorio em producao)
3. Expor a porta `8787` no dominio do app
4. Validar `GET /` e depois testar `POST /bridge/current`

## OpenClaw (o que precisa fazer)

1. Atualizar a skill do Jarbas usando `openapi.json` deste repo
2. Configurar Authorization Bearer com `JARBAS_MEMORY_AUTH_TOKEN`
3. Usar `/tasks/*` para backlog e execucao
4. Antes de chamar o bridge remoto, consultar `/bridge/current`
5. Usar URL/token retornados para chamar `remote-executor` (`/run`, `/jobs/run`, etc.)

## Fluxo recomendado de trabalho

1. Usuario/cliente cria task -> `POST /tasks/save`
2. Agente lista pendencias -> `POST /tasks/list` com `open_only=true`
3. Agente marca `running` -> `POST /tasks/update_status`
4. Agente pega bridge atual -> `POST /bridge/current`
5. Agente executa comandos no PC pelo `remote-executor`
6. Agente marca `done` (ou `blocked`) e adiciona nota

## Teste rapido

```bash
node scripts/test_api.js
```

Esse script valida endpoints de memoria. Para bridge/tasks, use chamadas HTTP com token.
CODEX_ORCHESTRATOR_SMOKE_OK_4
