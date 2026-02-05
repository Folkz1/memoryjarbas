# Jarbas Memory Core 🧠

API de armazenamento de memórias para o assistente Jarbas, usando arquivos JSON locais com escrita atômica e busca full-text.

## 🚀 Features

- ✅ **Armazenamento Local**: Arquivos JSON organizados por data (YYYY/MM)
- ✅ **Busca Full-Text**: Busca simples e eficiente com ranking por relevância
- ✅ **Escrita Atômica**: Lock files para evitar corrupção de dados
- ✅ **API REST**: 4 endpoints principais (save, get, search, list_recent)
- ✅ **Autenticação**: Bearer token para proteger endpoints
- ✅ **Docker Ready**: Dockerfile otimizado para deploy

## 📦 Instalação

```bash
# Clone o repositório
git clone https://github.com/Folkz1/memoryjarbas.git
cd memoryjarbas

# Instale as dependências
npm install

# Configure as variáveis de ambiente (opcional)
echo "JARBAS_MEMORY_AUTH_TOKEN=seu-token-secreto" > .env

# Inicie o servidor
npm start
```

## 🔧 Variáveis de Ambiente

| Variável                          | Descrição                          | Padrão               |
| --------------------------------- | ---------------------------------- | -------------------- |
| `JARBAS_MEMORY_DIR`               | Diretório para armazenar memórias  | `./jarbas_memory`    |
| `JARBAS_MEMORY_AUTH_TOKEN`        | Token de autenticação (Bearer)     | _(vazio - sem auth)_ |
| `JARBAS_MEMORY_MAX_CONTENT_CHARS` | Limite de caracteres do conteúdo   | `50000`              |
| `JARBAS_MEMORY_SEARCH_TEXT_CHARS` | Limite de chars no índice de busca | `10000`              |
| `PORT`                            | Porta do servidor                  | `8787`               |

## 📡 API Endpoints

### 1. Salvar Memória

```bash
POST /memory/save
Authorization: Bearer <token>

{
  "key": "meta_2026",
  "type": "objetivo",
  "title": "Meta de 20k em 10 dias",
  "content": "Detalhes da meta...",
  "tags": ["vendas", "youtube"],
  "source": "whatsapp",
  "metadata": { "prioridade": "alta" }
}
```

### 2. Buscar Memória

```bash
POST /memory/get
Authorization: Bearer <token>

{ "id": "01HT9Z..." }
# ou
{ "key": "meta_2026" }
```

### 3. Pesquisar Memórias

```bash
POST /memory/search
Authorization: Bearer <token>

{
  "query": "20k 10 dias",
  "type": "objetivo",
  "tags": ["youtube"],
  "limit": 10
}
```

### 4. Listar Recentes

```bash
POST /memory/list_recent
Authorization: Bearer <token>

{ "limit": 20, "type": "objetivo" }
```

## 🐳 Deploy com Docker

```bash
# Build
docker build -t jarbas-memory-core .

# Run
docker run -d \
  -p 8787:8787 \
  -v /path/to/data:/app/jarbas_memory \
  -e JARBAS_MEMORY_AUTH_TOKEN=seu-token \
  jarbas-memory-core
```

### Deploy no EasyPanel

1. Conecte este repositório ao EasyPanel
2. Configure as variáveis de ambiente (principalmente `JARBAS_MEMORY_AUTH_TOKEN`)
3. Monte um volume persistente em `/app/jarbas_memory`
4. Deploy! 🚀

## 🧪 Testes

```bash
npm test
```

O script de teste (`scripts/test_api.js`) valida todos os endpoints automaticamente.

## 📁 Estrutura de Dados

### Arquivo Individual

```
jarbas_memory/
  records/
    2026/
      02/
        01HT9Z....json
```

### Índice

```
jarbas_memory/
  MEMORY_INDEX.json
```

O índice mantém metadados de todas as memórias para busca rápida sem precisar abrir todos os arquivos.

## 🔐 Segurança

- **Autenticação**: Configure `JARBAS_MEMORY_AUTH_TOKEN` para proteger a API
- **CORS**: Habilitado por padrão (ajuste em `src/index.js` se necessário)
- **Validação**: Campos obrigatórios validados (type, title, content)

## 📖 OpenAPI Spec

O arquivo `openapi.json` contém a especificação completa da API, útil para integração com ferramentas como OpenClaw, Postman, etc.

## 🤝 Integração com OpenClaw

Este projeto foi desenvolvido para ser usado como skill do OpenClaw. Use o `openapi.json` para configurar os webhooks automaticamente.

## 📝 Licença

MIT

---

Desenvolvido para o assistente **Jarbas** 🤖
