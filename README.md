# Ritmo API (`ritmo-metas-api`)

API RESTful do **Ritmo**, plataforma de acompanhamento de metas semanais com foco em consistência diária, isolamento multi-tenant por usuário e feedback imediato de progresso.

---

## Stack & Arquitetura

* **Runtime:** [Bun](https://bun.sh) (`v1.4.5+`)
* **Framework HTTP:** [Hono](https://hono.dev) (`v4`)
* **Banco de Dados:** PostgreSQL 16 (via Docker Compose)
* **ORM & Migrations:** [Drizzle ORM](https://orm.drizzle.team) + `drizzle-kit`
* **Validação:** [Zod](https://zod.dev) (`v4`) + `@hono/zod-validator`
* **Autenticação & Segurança:**
  * JWT (`HS256`, expiração de 7 dias) via `hono/jwt`
  * Hash de senhas com **Argon2id** nativo (`Bun.password`)
  * Login social via Google OAuth (`idToken` verificado no endpoint oficial Google TokenInfo)
  * Fluxo de recuperação de senha com token de uso único e expiração de 1 hora

---

## Estrutura de Pastas

src/
├── db/
│   ├── index.ts           # Instância do Drizzle + pool PostgreSQL
│   └── schema.ts          # Tabelas: users, password_reset_tokens, goals, goal_completions
├── middlewares/
│   └── auth.middleware.ts # Verificação Bearer JWT e injeção de userId no contexto
├── modules/
│   ├── auth/              # Cadastro, login, Google SSO e recuperação de senha
│   ├── goals/             # CRUD de metas semanais
│   ├── weeks/             # Consolidação do resumo da semana atual (Dom–Sáb)
│   └── completions/       # Marcação e desfazer de conclusões
├── env.ts                 # Validação de variáveis de ambiente com Zod
└── server.ts              # Entrypoint Hono, CORS, logger e registro de rotas

---

## Regras de Negócio

1. **Isolamento Multi-Tenant:** Todas as consultas, edições, exclusões e conclusões filtram explicitamente pelo `userId` extraído do token JWT.
2. **Unicidade de Metas:** Não é permitido criar ou renomear uma meta com título idêntico (case-insensitive) a outra meta ativa do mesmo usuário (`409 Conflict`).
3. **Janela Semanal:** A semana corrente é calculada de **Domingo (`00:00:00.000`)** a **Sábado (`23:59:59.999`)**.
4. **Trava Diária & Semanal:**
   * Cada meta pode ser concluída no máximo **1 vez por dia** (`409 Conflict` em tentativa duplicada no mesmo dia).
   * Não é permitido ultrapassar a `desiredWeeklyFrequency` (1 a 7) dentro da mesma semana (`409 Conflict`).
5. **Desfazer Conclusão:** Apenas conclusões registradas dentro da semana atual podem ser desfeitas (`DELETE /completions/:id`).

---

## Como Executar Localmente

### Pré-requisitos
* [Bun](https://bun.sh) instalado
* [Docker Desktop](https://www.docker.com/products/docker-desktop/) em execução

### Passo a passo

1. Instalar dependências:
   bun install

2. Configurar variáveis de ambiente:
   cp .env-example .env

3. Subir o container PostgreSQL (porta 5433):
   docker compose up -d

4. Aplicar as migrations no banco:
   bun run db:migrate

5. Iniciar o servidor em modo watch (porta 3333):
   bun run dev

### Scripts Disponíveis

| Script | Descrição |
| :--- | :--- |
| `bun run dev` | Inicia o servidor com hot-reload em `http://localhost:3333` |
| `bun run start` | Inicia o servidor em modo produção |
| `bun run typecheck` | Executa a checagem de tipos TypeScript (`bun check`) |
| `bun run db:generate` | Gera novas migrations SQL a partir de `src/db/schema.ts` |
| `bun run db:migrate` | Aplica as migrations pendentes no PostgreSQL |
| `bun run db:studio` | Abre o Drizzle Studio para inspeção visual do banco |

---

## Visão Geral dos Endpoints

Documentação detalhada de payloads e respostas em [`docs/API_CONTRACTS.md`](./docs/API_CONTRACTS.md).

### Saúde & Autenticação (Públicas)
| Método | Rota | Descrição |
| :--- | :--- | :--- |
| `GET` | `/health` | Healthcheck da API |
| `POST` | `/auth/register` | Cadastro de usuário com e-mail e senha |
| `POST` | `/auth/login` | Autenticação e emissão de token JWT |
| `POST` | `/auth/google` | Autenticação/vinculação via Google `idToken` |
| `POST` | `/auth/forgot-password` | Solicita token de redefinição de senha |
| `GET` | `/auth/reset-password/validate` | Valida se o token de redefinição ainda é válido |
| `POST` | `/auth/reset-password` | Redefine a senha e invalida o token |

### Metas, Conclusões & Semana (Protegidas — `Authorization: Bearer <token>`)
| Método | Rota | Descrição |
| :--- | :--- | :--- |
| `GET` | `/me` | Retorna o `userId` autenticado |
| `GET` | `/weeks/current` | Retorna o resumo consolidado da semana atual |
| `POST` | `/goals` | Cria uma nova meta semanal |
| `PUT` | `/goals/:id` | Atualiza título ou frequência semanal de uma meta |
| `DELETE` | `/goals/:id` | Exclui uma meta e suas conclusões em cascata |
| `POST` | `/goals/:id/completions` | Registra a conclusão da meta no dia atual |
| `DELETE` | `/completions/:id` | Desfaz uma conclusão da semana atual |