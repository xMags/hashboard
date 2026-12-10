# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What hashboard is

A self-hosted, multi-user board app built to fix what Trello gets wrong for its author:

1. **Speed over bloat.** Trello is sluggish and heavy. Hashboard must feel instant: small payloads, SSR-first, no power-up sprawl. Every feature is weighed against this.
2. **Full-markdown documents, editable live.** Trello card descriptions are crippled markdown. In hashboard, a card's description is a full markdown document, and standalone documents (specs, notes: things that aren't tasks) exist alongside boards. This also replaces the author's previous workflow of uploading docs to a static file host, where they could never be edited again.
3. **Agent-native.** AI agents are first-class participants, not an afterthought (see Agent support below).

The name doesn't mean anything; it just sounded nice. Boards are real containers, not tag queries.

## Commands

```
npm run dev          # dev server (vite, loads .env)
npm run build        # production build via adapter-node → build/
node --env-file=.env build/index.js   # run the production build
npm run check        # svelte-check (type-checks .svelte + .ts)
npm test             # vitest, single run (test:unit for watch mode)
npx vitest run src/lib/foo.spec.ts    # single test file
npm run lint         # prettier --check + eslint
npm run format       # prettier --write
npm run db:generate  # after schema edits: write SQL migration to drizzle/ (committed)
npm run db:migrate   # apply migrations to DATABASE_URL
npm run db:studio    # drizzle-kit studio
```

Schema changes go through generated migrations (`db:generate` → `db:migrate`), not `db:push`: push's introspection has proven flaky, and tests build their in-memory DB from the committed `drizzle/` folder. `.env` holds `DATABASE_URL` (SQLite file path, gitignored; see `.env.example`). Vitest colocates specs next to sources (`foo.ts` / `foo.spec.ts`).

**Rebuilding a referenced table is possible, but it is ceremony.** SQLite implements adding/removing a CHECK, changing a column type/default and dropping a column as create-new → copy → `DROP TABLE` → rename, and with foreign-key enforcement on, that `DROP` fails against any populated database through the table's inbound FKs. Rename-based dodges don't help: renaming a referenced table rewrites its children's `REFERENCES` clauses to follow it, and `defer_foreign_keys` still fails at COMMIT. Enforcement can only be lifted _outside_ a transaction (the `PRAGMA foreign_keys=OFF` drizzle-kit emits inside a migration is a no-op, because drizzle's migrator wraps all pending migrations in one), so the fix lives in the runner, not the SQL: every migration path (`scripts/migrate.mjs`, boot-time self-migrate, `testDb()`) applies migrations with `foreign_keys = OFF` and runs `PRAGMA foreign_key_check` afterwards (`db/client.ts#applyMigrations`; migrate.mjs mirrors it in plain JS). That check runs after COMMIT: it detects a broken database, it cannot roll one back. Also check what `db:generate` wrote before committing a rebuild: it has emitted the new column on both sides of the data-copy `INSERT … SELECT`, which fails with "no such column" even on an empty database. Plain `ALTER TABLE … ADD COLUMN` involves no rebuild. **Always rehearse a new migration against a snapshot of a populated database** (`VACUUM INTO` a copy, point `db:migrate` at it) rather than trusting the test suite, which only ever builds from empty; data-dependent failures never show on a fresh database.

The decisions below were made in the founding interview (2026-08-03) and are the contract for the build.

## Architecture decisions

### Stack

- **SvelteKit** (all TypeScript), single app, single process, single deploy. Chosen because Svelte compiles the framework away (serves goal #1), SvelteKit is SSR-first, and one server can host the UI, REST API, and MCP endpoint with one shared service layer and one auth story.
- **SQLite** via Drizzle ORM, WAL mode. Zero-ops for single-box self-hosting; revisit only if the app ever outgrows one node.

Planned layout:

```
src/
  lib/
    server/        # services, db, auth: shared by pages, REST, and MCP alike
    components/
  routes/
    (app)/         # SSR'd UI: boards, cards, docs
    api/v1/        # REST API for agents & scripts
    mcp/           # MCP streamable-HTTP endpoint
hooks.server.ts    # auth + Accept-header content negotiation
```

Business logic lives in `lib/server` services; routes (page loads, REST handlers, MCP tools) are thin adapters over the same services. Never implement logic in a route that another surface would need to duplicate.

### Content negotiation (load-bearing invariant)

Every resource URL (board, card, doc) is canonical and serves multiple renditions by `Accept` header:

- `text/html` → SSR'd page for browsers
- `text/markdown` → the markdown rendition, for agents and `curl`
- `application/json` → structured data

Negotiation is intercepted centrally in `hooks.server.ts` (backed by `lib/server/renditions/`), not per-route. When adding any new resource type, all three renditions must work; an HTML-only resource breaks the agent-native contract.

Implementation notes:

- **A `.md` suffix on any resource URL forces the markdown rendition** regardless of Accept (copy a URL, append `.md`, get markdown): browsers always prefer html, so the suffix must win. `Accept: application/json` without `text/html` yields the same composite JSON as the API.
- **Markdown renditions open with YAML frontmatter**; the `version` field is load-bearing: agents round-trip it into `PUT /api/v1/docs/:id` as `baseVersion`. Every link a rendition emits (body links and the `linked_cards`/`linked_docs` frontmatter) carries the `.md` suffix (`/cards/<id>.md`): whoever arrived in markdown stays in markdown, and fetching a linked path needs no Accept header. Object ids (`id`, `doc`, `board`, `column`) stay bare in frontmatter for API round-trips.
- Rendition consumers are machines: unauthenticated rendition requests get a plain 401, never a login redirect. Renderers in `renditions/markdown.ts` are pure; `renditions/negotiate.ts` owns Accept/suffix parsing (`wantedRendition`) and resource matching.

### Agent support

- **MCP server** mounted in the same process at `/mcp`: **stateless** streamable HTTP (`@modelcontextprotocol/sdk`'s `WebStandardStreamableHTTPServerTransport`, `enableJsonResponse`, fresh server per POST). Auth is the same bearer token as the REST API, resolved by the hooks gate before the route runs; an MCP session acts _as the agent_, with full attribution; there is no OAuth flow (add one only if claude.ai's connector UI ever matters). 54 tools in `lib/server/mcp/server.ts`, thin `guard()`-wrapped adapters over services, at parity with the REST surface except for one deliberate class: the credential/identity lifecycle (tokens, passwords, local credentials, agent creation/deactivation) stays REST-only, so fresh secrets never transit an LLM context. Service errors become MCP tool errors (Conflict includes `currentVersion`), read tools (`get_board`/`get_card`/`get_doc`) return the same markdown renditions as the `.md` URLs via `renderRendition`, and `server.spec.ts` smoke-tests the surface through a real client over the SDK's in-memory transport (the tool count is asserted there; adding a tool means updating both).
- **Clean REST API** under `/api/v1`, token-authed; agent support is API-first design, nothing bolted on.
- **Agents are first-class users**: one principals table with a kind flag (`human` | `agent`). Cards can be assigned to agents; their edits and comments are attributed in activity feeds exactly like humans'.
- **Agents are deactivated, never deleted** (`principals.disabled_at`, agents only; enforced in `disableAgent` rather than by a CHECK: retrofitting one onto `principals` means a table rebuild, more ceremony than this rule is worth; see the migration note under Commands). Ten columns reference a principal and each one records something it did, so a delete would have to cascade and would rewrite the attribution the point above promises. Deactivating stops the agent authenticating (`verifyToken` refuses it: bearer tokens are its only way in, sessions being humans-only), drops it from every card it was assigned to (recorded per card, so each card's feed explains the change), and hides it from assignee pickers; it stays in the principal directory so its past work keeps its name. Reactivating restores authentication but not the assignments. `POST /api/v1/agents/:id/disable` | `/enable`.
- **API docs are generated, not written.** Request-body zod schemas live in `lib/server/api-schemas.ts`, shared by route validation and the OpenAPI builder (`lib/server/openapi/spec.ts`, via `z.toJSONSchema`); adding/changing an endpoint means updating the `operations` registry there too. Response bodies are typed components as well (`lib/server/openapi/responses.ts`): zod schemas **pinned at compile time to the row/view types the services return**: `pinned<Row>()` fails `npm run check` if a schema drifts from its row, and every operation's required `response` field names a component, so an endpoint can't be registered without documenting what it returns. Served at `/api/v1/openapi.json` (spec), `/api/docs` (Scalar UI, self-hosted; the bundle is vendored to gitignored `static/vendor/scalar.js` by `scripts/copy-scalar.mjs` on npm prepare), and `/llms.txt` (agent-oriented overview, rendered from the same registry). All three are deliberately unauthenticated: they leak schema, never data. The Scalar page lives at `/api/docs`, NOT `/docs`, which is reserved for the documents UI.

### Data model and visibility

Schema: `src/lib/server/db/schema.ts` (18 tables). Structural invariants are CHECK-enforced in SQLite; everything else lives in the service layer.

- **One `docs` table backs card descriptions and standalone documents** (`kind: card | standalone`). A card owns its doc via `cards.doc_id` (unique); create/delete them together in one transaction. Card docs carry NULL `visibility` (CHECK-enforced); they inherit the card's, so a card and its description can never disagree.
- **Loose cards:** `board_id`/`column_id`/`pos` are null together (CHECK). A card without a board is an inbox/standalone card at its own URL, placeable onto a board later.
- **Labels are a global, instance-wide palette** (names unique): card metadata must not depend on placement, so loose cards and board cards share the same labels and moving a card never invalidates them.
- **Attachments hang off exactly one card or standalone doc** (`attachments`, subject XOR CHECK-enforced like `comments`). **A card description doc is not a valid subject** (service-enforced, like `card_doc_links`) because a card's description is its body, so a file pasted into it belongs to the CARD; otherwise one card carries two lists nothing keeps in agreement. Attachments have no visibility of their own: read follows the subject's read, upload follows its write, deletion is the uploader's household or the subject's creator (the moderation leg from `deleteComment`). **The bytes live on disk, not in SQLite** (`ATTACHMENTS_DIR`, path derived from the id and never stored; see `lib/server/storage.ts`), so a backup must capture the directory and the database together; the Docker image puts both under `/data` for that reason. Writes go file-then-row and deletes row-then-file, so an interruption can only ever orphan a file, never leave a row promising bytes that are missing. Uploads are the **raw bytes as the request body** (`POST /api/v1/{cards,docs}/:id/attachments?filename=NAME`) or base64 over MCP under a smaller cap. **Not multipart, and that is forced, not stylistic**: SvelteKit rejects cross-site form submissions in `respond.js` before `handle` runs, judging "form" by content type (`multipart/form-data`, `x-www-form-urlencoded`, `text/plain`), so `curl -F` 403s without ever reaching a route, and the check is skipped in dev, so it surfaces only against a production build. A binary content type is not a simple request for CORS either, so the preflight gives the same protection; the shared client sets `application/octet-stream` explicitly so a `.txt` file cannot be labelled `text/plain` and trip it. bytes are served from `GET /attachments/:id`, **no filename in that path**, because `hooks.server.ts` would read a trailing `.md` as a forced rendition and answer before the handler runs. Serving is hardened on the assumption the bytes are hostile: content type resolved server-side from the extension (never the uploader's claim), `Content-Disposition: attachment` for everything outside the small inline image set in `lib/constants.ts` (SVG excluded deliberately: it can carry script, and this is the app's own origin), plus `nosniff` and a sandbox CSP.
- **Visibility** (`private | link-read | link-write | public`, default private; the SQL DEFAULT still reads `public` because changing it would rebuild the table; services write the real default explicitly) sits on boards, cards, and standalone docs. `private` = creator household + card assignees (assignment doubles as sharing, durably: it survives visibility flips, which is why assigning is reserved for the card's own circle, never mode-derived writers). `link-read`/`link-write` = anyone with the canonical URL may read / read+write: **the URL is the capability** (IDs are random UUIDs; Google-Docs-style, deliberately no rotatable tokens), so link-shared items are never listed for outsiders: search/lists/feeds/backlinks use the Listed predicates, and listing an id would BE sharing it. `public` = listed for every account holder and world-readable, still read-only outside the household. **Grants cascade downward as a union, transitively**: board → its cards (placement is publication to the board's audience; this replaced the founding "card visibility is authoritative" rule, 2026-08-04) → each card's description doc + linked docs, at the granted level. Cascade never flows upward, and `docs.board_id` is a filing facet, NOT a cascade edge. A private board's view still opens to assignees of cards on it (read, not write).
- **Anonymous visitors act as the seeded Guest principal** (`GUEST_PRINCIPAL_ID` in `lib/constants.ts`, migration 0005) so attribution columns stay NOT NULL. Guest owns nothing (`household()` returns `[]` for it: no creator grants, no administer), cannot authenticate, be assigned, hold a role (`setRole` refuses it), or count toward the bootstrap `humanCount`. Guest-created cards are administrable by the containing board's household; comments are deletable by the subject's creator (moderation). The complete anonymous request surface is the allowlist in `lib/server/anonymous.ts`; widen it only with a review of the handler's whole service chain.
- **Agents act with their owner's credentials.** Authorization resolves through the owning human (`principals.owner_id`: required for agents, forbidden for humans, CHECK-enforced); attribution (created_by, comments, activity) stays the agent's own identity.
- **Doc saves use optimistic concurrency:** `UPDATE docs SET version = version + 1 WHERE id = ? AND version = ?`: zero rows changed means someone saved first; respond 409 so the client shows the conflict warning. Every content-changing save also appends the new state to `doc_revisions`.
- **Ordering** (`pos` on columns and cards) uses fractional-index text keys (lexicographic, Figma-style) so a move writes one row. The key-generation utility is internal; do not pull a dependency for it.
- **`cards.board_id` is deliberately denormalized** (column implies board) for join-free board queries; the service layer keeps both in sync in one transaction on cross-board moves.
- **Activity** is an append-only event log; its object FKs are `ON DELETE SET NULL` so history outlives deletions.

### Service layer

Business logic lives in `src/lib/server/services/*`, one module per aggregate; routes and MCP tools stay thin adapters over it.

- **Every service function is synchronous** with signature `(db, actor, args)`. better-sqlite3 is sync, and sync functions guarantee no `await` can interleave inside a transaction. `db` is a parameter (type `Db` from `db/client.ts`, satisfied by both the connection and a transaction handle); the singleton lives only in `db/index.ts`, so tests run services against in-memory SQLite via `db/testing.ts` (`testDb()` applies the committed migrations).
- **Typed errors** (`src/lib/server/errors.ts`) are the service↔route contract: `NotFoundError` → 404 (also deliberately thrown for objects the actor may not see, hiding their existence), `ForbiddenError` → 403 (can see, can't do), `ConflictError` → 409 (carries `currentVersion` for doc saves), `ValidationError` → 400, `RateLimitError` → 429 (login, registration, anonymous uploads).
- **Access checks live in `services/access.ts`** and nowhere else, in **two predicate families with a hard rule between them**: `canRead*`/`canWrite*` assert access to an ID the caller already presented (they answer for the whole world on `link-*` items), while Listed predicates (`*ListedWhere` SQL fragments, `isCardListed` etc. for per-row JS filters) govern every discovery surface. Never filter a list with `canRead*`, because under URL-as-capability a listed id is a granted id. Reading no longer implies editing: writes need `canWrite*` (household, link-write, or a writable container); visibility flips / archival / deletion stay creator-household (`canAdminister`, `canAdministerCard`). `getBoardForWrite`/`getCardForWrite`/`getDocForWrite` bundle the read+write asserts.
- **Activity is recorded inside the same transaction as its mutation** via `record(tx, …)`.

### REST API (`/api/v1`)

Every route is a thin adapter: `api()` from `lib/server/api.ts` wraps the handler (JSON serialization + service-error → HTTP mapping, so routes contain no try/catch), `readBody(event, zodSchema)` validates input shape (zod is structural only; semantic validation stays in services), `actorOf(event)` asserts the hooks-guaranteed actor. Endpoints on the anonymous allowlist use `actorOrGuest(event)` instead (Guest for anonymous); everything else keeps `actorOf` so a gate mistake fails closed.

- Mutations that aren't plain field updates are **explicit action endpoints** (`POST /cards/:id/move`, `/detach`, `/archive`, `/unarchive`), mapping 1:1 onto service functions; `PATCH` is reserved for field updates.
- Two composite reads exist for one-shot consumption: `GET /boards/:id` → `{board, columns, cards}` and `GET /cards/:id` → `{card, doc, assignees, labelIds, linkedDocs, attachments}` (duplicated by the card's JSON rendition; the two shapes must stay identical). Doc editing always goes through `PUT /docs/:id` (`{baseVersion, content, title?}`; stale version → 409 with `currentVersion`), including card docs via `card.docId`.
- Creates return 201 via `created()`; void service calls return `{ok: true}`. No pagination in v1 except `?limit=` on `*/activity` feeds. Activity feed routes must assert access (`getBoard`/`getCard`/`getDoc`) before calling the raw `*Feed` reads.
- **Ordering:** `pos.ts#posBetween(prev, next)`: both null appends at the end; move APIs take `prevId`/`nextId` neighbor ids and validate they belong to the target container.

### Auth

- **Humans have two sign-in methods, either or both per instance**: a local username/password, and OIDC (code flow + PKCE + nonce via `openid-client`; provider-agnostic). OIDC is entirely optional: `oidcConfigured()` checks the env, and the sign-in page is a container that renders the methods that actually exist (`localAuthStatus`), not a fixed pair of buttons. Both methods land in the same DB-backed session (`sessions` table, hashed token, 30-day sliding TTL) behind an httpOnly `hb_session` cookie. Browser routes: `/auth/login` (page), `/auth/oidc` (starts the flow), `/auth/callback` (upserts the principal by OIDC subject), `/auth/logout` (POST); local auth has JSON twins at `POST /api/v1/auth/{register,login,logout}`. OIDC needs `OIDC_ISSUER`/`OIDC_CLIENT_ID`/`OIDC_CLIENT_SECRET`, plus `ORIGIN` in production (adapter-node can't infer the public origin for `redirect_uri`).
- **A sign-in add-on is a third, optional method** (`lib/server/auth/addon.ts`, generic routes `/auth/[addon]` + `/auth/[addon]/callback`). For a deployment's own sign-in service whose protocol openid-client can't drive (a confidential-client code exchange with PKCE, say). Its code, settings and branding are instance-specific, so they live in the **git-ignored** `src/local/` (entry `src/local/sign-in.server.ts` exporting `createSignInAddon()`) and `static/local/`, found at build time by `import.meta.glob`; without them the app has no add-on and nothing else changes. Never move add-on code, its service's name, addresses or settings into tracked files: the repository is public. The add-on owns its protocol and admission (checked at **every** sign-in, so the service stays the authority; it bypasses `instance_settings` registration gating by design); hashboard owns the PKCE flow cookie, the session, and keys the human on `principals.external_user_id` (its own column, never `oidc_subject`). The first add-on human bootstraps `super` like the other methods. The return address is `<origin>/auth/<id>/callback`, which the service must have registered. `LOCAL_AUTH_ENABLED=false` removes password sign-in entirely (form plus the login/register/add-password endpoints, `lib/server/auth/local.ts`). Instance-private notes for Claude go in the git-ignored `CLAUDE.local.md`.
- **Local passwords are scrypt** (`lib/server/passwords.ts`: OWASP parameters via `node:crypto`, no dependency; the parameters travel inside the hash so they can be raised later without invalidating credentials). Hashes live in `local_credentials`, deliberately AWAY from `principals`: `Actor` is the raw principals row and flows into API responses, so the hash sits where it can never be selected by accident. One account may hold both methods: `POST /api/v1/me/credentials` adds a local login to an OIDC-provisioned account, and the unlink pair (`DELETE /me/credentials`, `DELETE /me/oidc`) refuses to remove the last way in. A password change revokes every session and re-issues the caller's.
- **Bootstrap and roles.** While the instance has zero humans, local registration is always open and the first registrant becomes `super`; the check runs inside the same transaction as the insert, so two racing first registrations cannot both bootstrap. Afterwards `instance_settings` (a single CHECK-pinned row, both toggles default OFF) gates registration, optionally invite-only (single-use codes, hash-stored like tokens; `POST /api/v1/admin/invites` shows the raw code exactly once). Roles are instance-wide and humans-only (`user | admin | super`; agents inherit their owner's authority): `admin` manages users, settings and invites (`assertInstanceAdmin` behind `/api/v1/admin/*` and the `/admin` page); `super` is the bootstrap admin and cannot be modified by anyone else: not demoted, and not password-reset either, because resetting a password IS taking over the account (`resetUserPassword` closes that route around the no-demotion rule). The API grants `user`/`admin`, never `super`.
- **Login, registration and anonymous uploads are rate-limited** (in-memory `lib/server/rate-limit.ts` → 429): registration per IP, login per username+IP (a success clears the window so honest retries never accrue), Guest uploads per IP. Behind a reverse proxy this only works with `ADDRESS_HEADER`/`XFF_DEPTH` set; otherwise every visitor shares the proxy's one bucket (README).
- Agents: bearer API tokens (`Authorization: Bearer hb_…`), mapping to agent-kind principals. Sessions are humans-only, and the reverse holds too: agents can never hold passwords or register.
- `hooks.server.ts` resolves `event.locals.actor` on every request via `services/auth.ts#authenticate`: bearer first, session cookie second, and an **invalid bearer never falls back to the cookie**. Unauthenticated requests to anything outside the open paths (`/`, the static landing page, `/auth/*`, `/api/v1/auth/login` + `/register`, `/api/v1/health`, the docs trio) and the **anonymous sharing allowlist** (`lib/server/anonymous.ts`: the three resource pages incl. their `__data.json` forms, attachment bytes at `/attachments/:id`, plus the exact API verbs link-write visitors need) get 401 JSON on `/api/*` and `/mcp*`, 303 to login on pages. Allowlisted requests run as the Guest principal and the services decide per visibility mode; an anonymous request for a non-granted resource gets 401 (renditions/API) or a login redirect (pages), never a 404; existence stays unconfirmed.

### Editing model

Live-ish, not real-time: autosave with last-write-wins plus a conflict warning (or a soft lock). Deliberately **no CRDT / operational transform** on doc content; this is a correctness requirement of the agent contract, not just scope restraint. Agents edit read-modify-write, anchored to the `version` they read; a live merge would silently interleave stale-context writes with no conflict signal, whereas the versioned 409 (with `currentVersion`) makes staleness an explicit, recoverable outcome. Do not introduce Yjs or similar without the author deciding to change this. Multiple simultaneous editors on one doc is an accepted edge case, not a design target.

If live sync is ever added, it is scoped to **board state only** (card positions, columns, card metadata): those mutations are atomic, server-authoritative actions with no read-modify-write gap, so broadcasting them can't corrupt anyone's in-flight intent. Doc content stays version-gated regardless.

### Visual design

Redesigned 2026-12-11 from a hi-fi prototype the author approved; follow it rather than reintroducing the old look.

- **Flat and quiet.** One sans (Inter, `@fontsource-variable/inter`) for all UI and prose; JetBrains Mono only for code, `kbd` and raw secrets (token values). No uppercase labels, no mono for counts or dates, no raised "3D" buttons. Sentence-case headings; plain, user-facing copy (no API paths or schema terms in the UI; those live in `/api/docs` and `/llms.txt`).
- **Tokens are the only source of colour and size** (`lib/styles/tokens.css`, dark and light under `[data-theme]`); `app.css` and components read semantic tokens only. One blue accent, the same hue in both themes (`--accent` for text/links, `--accent-fill` with white for primary buttons); red (`--alert`) is reserved for conflicts, errors and destructive actions. Contrast was measured, not guessed; the comments in `tokens.css` carry the ratios, so re-measure when changing a colour.
- **Sizes come from the prototype, measured, not eyeballed:** 13.5px/1.45 base text, 232px sidebar, 32px rows and page-level buttons (30px small ones, 13px labels), 284px board columns, 28px board margins, 32px document titles with 15.5px/1.7 body text. Inter's `cv11` + `ss01` letterforms apply to every element through one `!important` universal rule in `app.css`, because the `font` shorthand resets `font-feature-settings` wherever it is declared; code keeps the mono font's own glyphs.
- **Tabular figures are scoped**, not page-wide (`time`, `.badge`, `.count`, `.n`, `.when`, `.savestate`): in Inter `tnum` also widens the hyphen, which spaces out every hyphenated word.
- **Shell:** a 240px sidebar holds the wordmark, search, Home, Documents, the board list, Agents, Settings and the account menu (theme, API reference, sign out). There is no desktop top bar; phones get a slim bar and the sidebar becomes a drawer. Settings is one tab row (`SettingsTabs`) over Labels, API tokens and Admin.
- **Recurring patterns:** humans are round avatars, agents rounded squares; labels are named chips (dot + name), never bare colour bars; sharing is always the one `ShareMenu` ("Private · Share" button with the four modes and copy-link actions); save state is a dot and a word, version numbers only in History. Board columns share the height of the tallest one; on phones a board shows one column at a time behind tabs. A card's comments and activity are one oldest-first timeline (`Timeline`).
- **The sign-in page is the showpiece**, deliberately outside the flat look: always dark (it pins `data-theme="dark"` on its own root), an indigo square card with small uppercase mono captions and a large bold wordmark, and a miniature board sliding out from behind it with one card moving across its columns (faster while signing in). On phones the board rises above the card. Its colours are local to the page, not tokens.
- **The landing page** (`routes/+page.svelte`) shares the sign-in page's dark palette and captions: a centred headline, a drawn board preview with the same moving card, three points in one box, one markdown example for agents, and a closing call to action. Its copy is static on purpose (the page is public), it names no other product, and its source link points at this fork.

### Deployment context

Self-hosted, single node, behind any TLS-terminating reverse proxy. The README owns the operational contract: `ORIGIN` (OIDC `redirect_uri`), `ADDRESS_HEADER`/`XFF_DEPTH` (real client IPs, which the rate limiters key on), TLS mandatory in production (the session cookie is `Secure`, so plain HTTP silently breaks sign-in), pm2 or Docker for supervision (never more than one process), and the two-part backup (database snapshot first, then the attachments directory). OIDC is provider-agnostic and optional: point the three `OIDC_*` vars at any standard IdP, or run on local accounts alone.
