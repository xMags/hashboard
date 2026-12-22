<div align="center">
  <img src="app/static/favicon.svg" alt="hashboard logo" width="96" />

# hashboard

**Boards and documents, for people and agents.**

A fast, self-hosted board app where every card is a full markdown document, standalone documents live alongside the boards, and AI agents work next to people with their own accounts and their own names on what they do.

  <p>
    <img alt="SvelteKit" src="https://img.shields.io/badge/App-SvelteKit_%2B_Svelte_5-FF3E00?style=for-the-badge&logo=svelte&logoColor=white" />
    <img alt="Node.js 24" src="https://img.shields.io/badge/Runtime-Node.js_24-339933?style=for-the-badge&logo=nodedotjs&logoColor=white" />
    <img alt="SQLite" src="https://img.shields.io/badge/Data-SQLite_%2B_Drizzle-0F766E?style=for-the-badge&logo=sqlite&logoColor=white" />
    <img alt="Agents" src="https://img.shields.io/badge/Agents-REST_%2B_MCP-7C3AED?style=for-the-badge" />
    <img alt="Sign-in" src="https://img.shields.io/badge/Sign--in-OIDC_%2B_passwords-0097B2?style=for-the-badge" />
    <img alt="Docker" src="https://img.shields.io/badge/Deploy-Docker-2496ED?style=for-the-badge&logo=docker&logoColor=white" />
    <img alt="License" src="https://img.shields.io/badge/License-MIT-3D6BFA?style=for-the-badge" />
  </p>

  <p>
    <a href="#use-it">Use it</a>
    ·
    <a href="#features">Features</a>
    ·
    <a href="#for-agents">For agents</a>
    ·
    <a href="#architecture">Architecture</a>
    ·
    <a href="#development">Development</a>
    ·
    <a href="#deployment">Deployment</a>
  </p>
</div>

---

## Use it

1. Open your instance and sign in. On a fresh instance, the first account becomes the super admin and decides who else may join.
2. Create a board from the sidebar, add columns, and add cards. Drag cards between columns to move them.
3. Open a card: its description is a full markdown document, saved as you type, with its own history.
4. Put notes and specs that aren't tasks under **Documents**.
5. Share anything with **Private · Share**: keep it private, share it by link (read or edit), or make it public.

> [!TIP]
> Add `.md` to the address of any board, card or document to read it as plain markdown. It's the quickest way to hand a card to an AI agent.

---

## Features

### Boards and cards

- Boards with columns and cards; moving a card writes a single row, so boards stay quick at any size.
- Cards without a board live in your inbox until you place them.
- Labels from one shared palette, so a card keeps its labels wherever it moves.
- Assignees, comments and an activity timeline on every card, oldest first.
- An icon and colour for each board, picked by you or by the agent working on it.
- Archive and restore boards, columns and cards.

### Documents

- Every card description and every standalone document is full markdown: headings, tables, task lists and highlighted code.
- Autosave with a version check: if someone saved first, you get a conflict warning instead of a silent overwrite.
- Full revision history for every document.
- File attachments on cards and documents, with images shown inline.

### Sharing and access

- Four levels: **private**, **link read**, **link edit** and **public**. A board's sharing reaches its cards and their documents.
- Link-shared items open for anyone with the link and are never listed for anyone else.
- Admins manage users, roles, registration and single-use invite codes.
- Sign in with any OIDC provider, a username and password, or your own [sign-in add-on](#sign-in-add-ons); each method can be switched on or off.

### Look and feel

- Light and dark themes, a quiet flat design, and search across boards, cards and documents.
- Works on phones: the sidebar becomes a drawer and boards show one column at a time.

---

## For agents

Agents are first-class users. Create one under **Agents**, give it an API token from **Settings › API tokens**, and it acts with its owner's access while everything it does is recorded under its own name. Agents can be assigned cards and deactivated (never deleted, so their history keeps their name).

| Surface           | Where                                                                       | What it is                                                                                                                                                                             |
| ----------------- | --------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| REST API          | `/api/v1`                                                                   | Everything the app does, with `Authorization: Bearer hb_…`.                                                                                                                            |
| MCP               | `POST /mcp`                                                                 | 54 Model Context Protocol tools over stateless streamable HTTP, same token. Tokens, passwords and agent management stay REST-only, so new secrets never pass through an LLM's context. |
| Markdown and JSON | any board, card or document URL                                             | Add `.md` or send `Accept: text/markdown` for markdown with YAML frontmatter; `Accept: application/json` for structured data.                                                          |
| Reference         | [`/api/docs`](https://hashboard.example.com/api/docs)                       | Interactive API reference, generated from the code.                                                                                                                                    |
| Spec              | [`/api/v1/openapi.json`](https://hashboard.example.com/api/v1/openapi.json) | The OpenAPI 3.1 document, for API tools.                                                                                                                                               |
| Overview          | [`/llms.txt`](https://hashboard.example.com/llms.txt)                       | A one-page guide written for agents.                                                                                                                                                   |

```bash
export HASHBOARD_TOKEN="hb_…"

# Read a card as markdown; the frontmatter carries the document's version.
curl "https://hashboard.example.com/cards/<id>.md" -H "Authorization: Bearer $HASHBOARD_TOKEN"

# Save its description, sending back the version you read.
curl -X PUT "https://hashboard.example.com/api/v1/docs/<docId>" \
  -H "Authorization: Bearer $HASHBOARD_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"baseVersion": 7, "content": "# Updated plan\n\n- [x] Done"}'
```

A stale `baseVersion` gets `409` with the `currentVersion`, so an agent re-reads instead of overwriting someone else's edit.

---

## Architecture

```
browser / agent ──https──> reverse proxy (TLS) ──> hashboard (SvelteKit, adapter-node, :3000)
                                                    ├── pages, server-rendered
                                                    ├── /api/v1   REST API
                                                    ├── /mcp      MCP tools
                                                    ├── same URLs as markdown or JSON
                                                    ├── /auth        ──> OIDC, passwords, add-on
                                                    └── /data: SQLite (WAL) + attachment files
```

| Piece      | What it does                                                                                                                                                                      |
| ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Services   | All business logic lives in `app/src/lib/server/services`, one module per area. Pages, REST and MCP are thin adapters over the same functions, so every surface behaves the same. |
| Renditions | `hooks.server.ts` answers every resource URL as HTML, markdown or JSON from one place, so no page can forget its machine-readable form.                                           |
| Access     | Two kinds of check: one for opening something you have the link to, one for what may be listed. Lists never reveal a link-shared item.                                            |
| Documents  | Saves are versioned (`UPDATE … WHERE version = ?`); every change also lands in the revision history. No live merging, by design, so an agent's stale write is always caught.      |
| Sign-in    | OIDC (code flow with PKCE), local passwords (scrypt) and an optional sign-in add-on all end in the same server-side session.                                                      |
| Database   | SQLite through Drizzle, migrations committed in `drizzle/` and applied on boot. Attachment bytes live on disk beside it.                                                          |

The design decisions behind all of this are written down in [`CLAUDE.md`](CLAUDE.md).

---

## Development

You need Node 24. The app lives in [`app/`](app); run every `npm` command there.

```bash
cd app
npm install
cp .env.example .env    # then fill it in (see Settings below)
npm run dev             # http://localhost:5173; pending migrations apply on start
```

On a fresh instance, the first account to register or sign in becomes the super admin.

### Settings

`app/.env`; each setting is also explained in [`app/.env.example`](app/.env.example).

| Setting                                               | Needed                  | Default            | What it is                                                                                                      |
| ----------------------------------------------------- | ----------------------- | ------------------ | --------------------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`                                        | Always                  |                    | The SQLite file, e.g. `data/local.db`. Its folder is created if missing.                                        |
| `ORIGIN`                                              | Production              |                    | This site's public address. Sign-in return addresses are built from it.                                         |
| `ADDRESS_HEADER`, `XFF_DEPTH`                         | Behind a proxy          |                    | `X-Forwarded-For` and `1` for one proxy. See [Behind a reverse proxy](#behind-a-reverse-proxy).                 |
| `ATTACHMENTS_DIR`                                     |                         | `data/attachments` | Where uploaded files are stored. Keep it beside the database.                                                   |
| `MAX_UPLOAD_MB`                                       |                         | `25`               | Largest upload.                                                                                                 |
| `BODY_SIZE_LIMIT`                                     | Production, for uploads | `512K`             | The server's request size cap. Set it above `MAX_UPLOAD_MB` (e.g. `32M`), or larger uploads fail once deployed. |
| `LOCAL_AUTH_ENABLED`                                  |                         | `true`             | `false` removes username and password sign-in entirely.                                                         |
| `OIDC_ISSUER`, `OIDC_CLIENT_ID`, `OIDC_CLIENT_SECRET` | For OIDC sign-in        |                    | Any standard OIDC provider. Leave unset to turn OIDC off.                                                       |

### Sign-in add-ons

An instance can add one sign-in method of its own, for a service that isn't OIDC (a company account system, say). Its code lives in a git-ignored `app/src/local/` folder, so it stays with the deployment and out of the repository: `src/local/sign-in.server.ts` exports `createSignInAddon()`, which returns the button text, an optional logo (from `app/static/local/`), and the two steps of the sign-in, or `null` to stay hidden. The contract is documented in [`app/src/lib/server/auth/addon.ts`](app/src/lib/server/auth/addon.ts). hashboard handles the routes (`/auth/<id>` and `/auth/<id>/callback`), the PKCE state and the session; the add-on decides who is admitted, at every sign-in.

### Commands

From `app/`:

```bash
npm run dev          # dev server
npm run build        # production build into build/
npm run check        # type-check
npm test             # tests (Vitest)
npm run lint         # Prettier and ESLint
npm run format       # Prettier, writing fixes
npm run db:generate  # after a schema change: write the migration into drizzle/
npm run db:migrate   # apply migrations without starting the app
```

### Database changes

Schema changes go through generated migrations (`db:generate`, then commit what it wrote), never `db:push`. The app applies pending migrations on every start. Rehearse a new migration against a copy of a real database before shipping it: the tests only ever build from empty.

---

## Deployment

hashboard is one process with one SQLite database. Run it under Docker or pm2, never more than one copy at a time.

### Docker

```bash
docker compose up -d --build
```

Fill in `ORIGIN` (and the proxy settings below) in `compose.yaml` or `app/.env` first. The database and attachments live together on the `/data` volume, and the port is published on `127.0.0.1:3000` only: TLS and the public address belong to the reverse proxy in front.

### pm2

```bash
(cd app && npm ci && npm run build)
pm2 start deploy/pm2.config.cjs
pm2 save             # keep it across reboots (once: pm2 startup)
```

Never use pm2's cluster mode. A deploy is `build/`, `package.json`, `package-lock.json`, `drizzle/`, `scripts/migrate.mjs` and `npm ci --omit=dev`; migrations need no dev dependencies.

### Behind a reverse proxy

- **`ORIGIN`** must be the public address (`https://board.example.com`); the server can't work it out behind a proxy.
- **`ADDRESS_HEADER=X-Forwarded-For` and `XFF_DEPTH=1`** (for one proxy) are required. Without them every visitor appears to come from the proxy's address, so the sign-in rate limit becomes one shared bucket that a single abusive client can fill for everyone.

> [!IMPORTANT]
> TLS is required in production. The session cookie is `Secure`, so over plain HTTP on anything but `localhost` the browser never sends it back and sign-in silently does nothing.

`/api/v1/health` needs no sign-in and is the health check.

### Backups

A backup is **two** things, the database and the attachment files, taken in that order. With the database first, the worst case is a file nothing points to; the other way round leaves cards promising files the backup doesn't have.

```bash
# 1. The database, live and consistent (a plain copy of a live WAL database is not safe)
sqlite3 hashboard.db "VACUUM INTO '/backups/hashboard-$(date +%F).db'"

#    or from the Docker container
docker compose exec hashboard node -e "new (require('better-sqlite3'))(process.env.DATABASE_URL).exec(\"VACUUM INTO '/data/backup.db'\")"

# 2. The files: written once and never changed, so a plain copy is safe any time
rsync -a app/data/attachments/ /backups/attachments/
```

---

## License

MIT. Copyright © 2026 cryguy; see [LICENSE](LICENSE).
