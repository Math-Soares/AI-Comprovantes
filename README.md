# AI-Comprovantes

Controle de mensalidades PIX com ingestão via WhatsApp (Baileys) ou upload web, extração estruturada com IA (Groq), conciliação automática com fila de revisão e matriz anual (`Membro × Jan–Dez`).

Sem `.env`, o projeto sobe em **Modo Demo** com SQLite local, seed pré-populado, extrator simulado e login em um clique.

## Como rodar

Pré-requisito: **Node.js 22+**.

```bash
git clone https://github.com/Math-Soares/AI-Comprovantes.git
cd AI-Comprovantes
npm install
npm run dev

```

* Web: `http://localhost:5173`
* API: `http://localhost:3001/health`
* Acesso demo: botão **Entrar no Modo Demo** (ou `admin` / `demo1234`)

O banco (`data/local.db`) e os arquivos (`data/uploads/`) são criados automaticamente no primeiro boot. No painel, use **Simular recebimento** para testar o fluxo completo (PIX válido, pagador terceiro, duplicata e arquivo não-PIX). Para zerar o estado, apague `data/` ou use **WhatsApp & Config → Restaurar dados demo**.

## Funcionalidades

* **Ingestão de imagem e PDF:** recebe comprovantes de um grupo do WhatsApp ou por upload autenticado no painel (validação por magic bytes, limite de 10 MB, nomes por UUID).
* **Extração estruturada (Groq + Zod):** usa visão para imagens e `unpdf` + LLM de texto para PDFs. Erros reais da API (`4xx`/`429`/rede) propagam como erro — nunca são mascarados como "não é PIX".
* **Conciliação e aliases:** resolve o pagador por nome normalizado, alias de terceiros e similaridade (`≥ 0,85`). Confiança abaixo de `0,75` ou pagador desconhecido vai para a **Fila de Revisão**, onde é possível vincular ao membro e salvar o pagador como alias para os meses seguintes.
* **Idempotência:** bloqueia duplicatas por `txid`, hash SHA-256 do arquivo e competência já confirmada para o membro.
* **Painel e exportação:** matriz anual clicável com prévia autenticada do comprovante, gestão de membros/aliases, exportação CSV (UTF-8 com BOM) e pareamento do WhatsApp com QR Code gerado localmente em memória.

## Arquitetura

```mermaid
flowchart LR
  subgraph ingest["Ingestão"]
    WA["WhatsApp (Baileys)<br/>imagem + PDF"]
    WEB["Upload web /<br/>Simulador demo"]
  end
  subgraph api["apps/api — Hono (Ports & Adapters)"]
    PIPE["ReceiptPipeline<br/>dedupe → matching → status"]
    EXT{{"ReceiptExtractor"}}
    GROQ["Groq (visão / texto)"]
    MOCK["Mock (demo/testes)"]
    ST{{"FileStorage"}}
    LOC["Local FS / Cloudflare R2"]
    REPO{{"ReceiptRepository"}}
    DB[("libSQL + Drizzle<br/>SQLite local ou Turso")]
  end
  WA --> PIPE
  WEB --> PIPE
  PIPE --> EXT
  EXT --> GROQ
  EXT --> MOCK
  PIPE --> ST --> LOC
  PIPE --> REPO --> DB
  DASH["apps/web — React + Vite"] -->|Cookie HttpOnly / JWT| api

```

```text
ai-comprovantes/
├── apps/api         # Hono, Drizzle/libSQL, Baileys, Groq SDK, unpdf
├── apps/web         # React, Vite, Tailwind CSS, TanStack Query, Radix Dialog
└── packages/shared  # Schemas Zod, normalização/similaridade e DTOs

```

### Decisões técnicas

* **Ports & Adapters:** `ReceiptExtractor`, `FileStorage`, `ReceiptRepository` e `WhatsAppPort` isolam o domínio (`core/`), permitindo alternar entre Modo Demo e produção apenas trocando adaptadores.
* **Competência por fuso:** `YYYY-MM` é calculado via `Intl` usando `APP_TIMEZONE` (`America/Sao_Paulo` por padrão) para evitar virada antecipada de mês em servidores UTC.
* **Segurança por padrão:** todas as rotas de negócio, arquivos (`/api/receipts/:id/file`, com `nosniff` e CSP restrito) e o QR do WhatsApp exigem autenticação; uploads de SVG são rejeitados (`415`).

## Configuração em produção

Copie `.env.example` para `.env` e preencha apenas as integrações que for ativar:

| Variáveis | Finalidade |
| --- | --- |
| `APP_MODE=production`, `ADMIN_USERNAME`, `ADMIN_PASSWORD`, `AUTH_SECRET` | Desativa o Modo Demo e define credenciais/segredo JWT |
| `GROQ_API_KEY`, `GROQ_VISION_MODEL`, `GROQ_TEXT_MODEL` | Extração real de imagens e PDFs via Groq |
| `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN` | Banco libSQL remoto (substitui `DATABASE_URL`) |
| `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME` | Armazenamento no Cloudflare R2 (substitui disco local) |
| `WHATSAPP_ENABLED=true`, `GROUP_JID`, `AUTH_FOLDER` | Ativa a ingestão via Baileys |

## Scripts

```bash
npm run dev        # sobe API + Web em Modo Demo
npm run lint       # Biome (lint e formatação)
npm run typecheck  # tsc --noEmit nos 3 workspaces
npm test           # Vitest (unitários + integração HTTP)
npm run build      # build de shared, api e web

```
