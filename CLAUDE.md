# Event Ticket Booking System (Incubyte TDD kata)

Scope and progress: `docs/requirements.md`.

## Stack

- `backend/`: Node 22, TypeScript (strict, ESM), Express 5, Drizzle with node-postgres, Zod, JWT, Vitest, Supertest
- `frontend/` (later): React, Vite, TypeScript, Tailwind
- DB: Neon Postgres over direct TCP. Do **not** use `neon-http`: we need interactive transactions and row locks
- Queue (later): pg-boss on the same DB, behind a `JobQueue` interface

## Architecture

- Feature modules: `auth`, `events`, `bookings`
- Routes do HTTP, services hold business rules, repositories hold queries
- `createApp(deps)` receives its dependencies, including a `Clock`, so tests can control time
- Errors always look like `{ "error": { "code", "message" } }`

## TDD flow

1. **Red:** write failing tests, run them, check they fail for the right reason, commit as `test: ...`
2. **Green:** least code to pass, run the full suite, commit as `feat: ...`
3. **Refactor:** only if it actually helps, keep tests green, commit as `refactor: ...`

Never put red and green in one commit. Never weaken a test to make it pass.

## Commits

Every commit has a short body saying what changed and how AI was used, then **two blank lines**, then the trailer:

```
Co-authored-by: Claude <model name> <noreply@anthropic.com>
```

Git collapses the two blank lines by default, so write the message to a file outside the repo and use `git commit --cleanup=verbatim -F <file>`.

## Safety

- Never print, log, read out or commit secrets or `.env` contents. `.env.example` holds placeholders only
- Do not add features that are not in the brief unless asked
