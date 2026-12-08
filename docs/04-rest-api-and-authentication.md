# 04 — REST API & Authentication

> **Phase 2**, extended in **Phase 3**. Covers running the API, how a request travels through
> the code, the response and error format, login and tokens, roles and scope, validation, the
> built-in protections, how the **web app** handles tokens (§12), and hands-on tasks **T-11**
> and **T-13**. The full endpoint catalogue is in
> [design/api-design.md](design/api-design.md). The live, always-accurate reference is the
> Swagger UI at <http://localhost:4000/api/docs>.

---

## Start here: Daniel's first five minutes on shift

Daniel is a guard at Harbourview Tower. He opens the guard app and logs in:

1. **Login.** The app sends his email and password to `POST /api/v1/auth/login`. The API
   checks the password and returns **two keys**:
   - an **access token**, valid for 15 minutes, which the app sends with every request;
   - a **refresh token**, valid for 7 days, used only to get a new access token.
2. **Ask for data.** The app calls `GET /api/v1/properties` with
   `Authorization: Bearer <access token>`. The API answers with **only Harbourview Tower**,
   because Daniel isn't assigned to Northbridge Plaza.
3. **Try something not allowed.** If the app (or a curious Daniel with `curl.exe`) calls
   `GET /api/v1/users`, the API answers **403 FORBIDDEN**, because only admins manage users.
   Hiding the button in the app is not what protects this. The API is.
4. **15 minutes later.** A request answers **401 `TOKEN_EXPIRED`**. The app quietly calls
   `POST /api/v1/auth/refresh` with the refresh token, gets a fresh pair of keys, and
   retries. Daniel notices nothing.

If you've used Supabase: `supabase.auth.signInWithPassword()` does steps 1 and 4 for you, and
row-level security does the filtering in step 2. Here you'll see, and own, every one of
those pieces.

---

## 1. Run it

**[Windows PowerShell]** in `C:\SecureGate` (the database must be running: `pnpm db:up`)

```powershell
pnpm dev:api
```

**What you'll see:**
```text
[00:22:38] INFO: SecureGate API listening on http://localhost:4000/api/v1  (docs: /api/docs)
    port: 4000
    env: "development"
```

`dev:api` builds `packages/shared` and then starts the API with **tsx watch**, which runs
TypeScript directly and restarts on every save (think `next dev`). Every request then prints
one log line. Stop it with **Ctrl+C**, which also shows the graceful shutdown messages.

- **Docs and playground:** open <http://localhost:4000/api/docs>. Click **Authorize** and
  paste an access token to try the protected endpoints.
- **Is it up?** `curl.exe -s http://localhost:4000/api/v1/health/ready` →
  `{"data":{"status":"ok","database":"up"}}`
- **Windows Firewall** may ask whether Node.js may accept connections. Allow it on
  **Private** networks only. The phone needs this in Phase 4.

Production-style run: `pnpm --filter @securegate/api build`, then
`pnpm --filter @securegate/api start` (= `node dist/server.js`).

## 2. How one request travels through the code

Take `GET /api/v1/properties/<id>` from Daniel:

```text
app.ts            request-id → request log → helmet → cors → JSON body → cookies → rate limit
  │
properties.routes.ts      router.get('/properties/:id',
  │                          authenticate,                     ← who are you?  (401 if unknown)
  │                          authorize('ADMIN','GUARD','RESIDENT'),  ← may your ROLE call this? (403)
  │                          validate({ params: IdParamsSchema }),   ← is :id a UUID? (400)
  │                          properties.get)
properties.controller.ts  reads the validated id, calls the service, sends { data }
  │
properties.service.ts     scope check: is this property one of Daniel's? (404 if not)
  │                       prisma.property.findUnique(...)
  ▼
PostgreSQL
```

| Layer | File pattern | Knows about | Never does |
|---|---|---|---|
| Routes | `*.routes.ts` | URL, role, which schema validates | business logic |
| Controller | `*.controller.ts` | `req`/`res`, status codes | database queries |
| Service | `*.service.ts` | business rules, scope, transactions, audit | `req`/`res` (so it's testable and reusable) |

Shared building blocks live in [apps/api/src/lib/](../apps/api/src/lib/) and
[apps/api/src/middleware/](../apps/api/src/middleware/). Errors are thrown, never sent by
hand. Express 5 forwards thrown errors **and rejected promises** to one central
[error-handler.ts](../apps/api/src/middleware/error-handler.ts), so no controller needs
`try/catch`.

## 3. What responses look like

**Success**: always under `data`. Lists add `meta`:
```json
{ "data": [ { "id": "…", "code": "HBT", "name": "Harbourview Tower" } ],
  "meta": { "page": 1, "pageSize": 20, "total": 1, "totalPages": 1 } }
```

**Error**: always the same shape, from every endpoint:
```json
{ "error": { "code": "VALIDATION_ERROR", "message": "The request is invalid.",
             "details": [ { "path": "email", "message": "Invalid email address" } ],
             "requestId": "c0a8017e-…" } }
```

- Apps branch on **`code`**, never on `message`. All codes live in
  [packages/shared/src/error-codes.ts](../packages/shared/src/error-codes.ts).
- **`requestId`** is also in the `X-Request-Id` response header and in every log line for
  that request. When someone reports "it gave me a 500", the request ID finds the exact log
  line with the stack trace. The client only ever sees a generic message.

| Status | Codes you'll meet in Phase 2 |
|---|---|
| 200 / 201 / 204 | success / created / success with no body (logout) |
| 400 | `VALIDATION_ERROR` (bad body, query, params or malformed JSON) |
| 401 | `UNAUTHENTICATED`, `TOKEN_EXPIRED`, `INVALID_CREDENTIALS`, `REFRESH_TOKEN_REUSED` |
| 403 | `FORBIDDEN` (wrong role), `ORIGIN_NOT_ALLOWED` (cookie refresh from a foreign site) |
| 404 | `NOT_FOUND`, which is **also** returned for records outside your scope |
| 409 | `EMAIL_TAKEN`, `CONFLICT` (duplicate property code, unit label, checkpoint name), `INVALID_STATUS_TRANSITION` (editing or cancelling a visit that is no longer `EXPECTED`) |
| 413 | `PAYLOAD_TOO_LARGE` (body over 100 kB) |
| 422 | `WRONG_PASSWORD`, `SELF_MODIFICATION_NOT_ALLOWED`, `BUSINESS_RULE_VIOLATION` |
| 429 | `RATE_LIMITED` (with a `Retry-After` header) |
| 500 / 503 | `INTERNAL_ERROR` / `SERVICE_UNAVAILABLE` (readiness: DB down) |

## 4. Logging in: the two keys

### What login returns

| Client | Access token | Refresh token |
|---|---|---|
| `"client": "web"` | JSON body | **`Set-Cookie: sg_refresh=…; HttpOnly; SameSite=Strict; Path=/api/v1/auth`** (plus `Secure` in production). Also `sg_session=1; Path=/`, a secret-free "probably logged in" marker for the web app's `proxy.ts` (§12). |
| `"client": "mobile"` | JSON body | JSON body (the app stores it in Expo SecureStore) |

The cookie flags each block a specific attack:
- **`HttpOnly`**: page JavaScript can't read it, so an injected script (XSS) can't steal it.
- **`SameSite=Strict`**: the browser never attaches it to requests started by another site.
- **`Path=/api/v1/auth`**: it is only sent to the auth endpoints, not with every API call.
- **`Secure`** (production): sent over HTTPS only.

The web app keeps the access token **in memory only** (a JavaScript variable, never
localStorage). Phase 3 builds that part.

### The access token (a JWT)

A JWT (JSON Web Token) is three base64url pieces joined by dots:
`header.payload.signature`. You can read the payload yourself, without sending the token to
any website:

```powershell
node -e "console.log(JSON.parse(Buffer.from(process.argv[1].split('.')[1],'base64url')))" "<paste access token>"
```
```js
{ role: 'GUARD', sid: '9b1e…', sub: '<user id>', iss: 'securegate-api', aud: 'securegate-clients',
  iat: 1796660400, exp: 1796661300, jti: '…' }
```

Anyone can **read** it, so it holds no secrets. Nobody can **change** it without
`JWT_ACCESS_SECRET`, because the HS256 signature would no longer match. The API checks the
signature, the algorithm (only HS256), the issuer, the audience and the expiry
([tokens.ts](../apps/api/src/modules/auth/tokens.ts)).

`sid` is the **session id**. One login creates one session, and logout ends exactly that
session.

**The API still loads the user from the database on every request**
([authenticate.ts](../apps/api/src/middleware/authenticate.ts)). That is why deactivating a
user, or changing their role or property assignments, takes effect on their **very next
request**, not 15 minutes later. It costs one indexed query per request.

### The refresh token: rotation and reuse detection

The refresh token is **not** a JWT. It's 32 random bytes. The database stores only its
SHA-256 **hash**, so even a stolen copy of the database contains no usable tokens.

```text
login              → token A  (session S)
refresh with A     → A is retired, token B issued (same session S)
refresh with B     → B is retired, token C issued
refresh with A     → A was already retired → someone is REPLAYING an old token
                     → the whole session S (A, B, C) is revoked → 401 REFRESH_TOKEN_REUSED
```

Why kill the whole session? The server can't tell whether the attacker or the real user is
holding the newest token. Ending both is safe: the real user just logs in again.

Rotation is guarded against races. If two requests use the same token at the same moment,
a conditional update (`... WHERE id = A AND revoked_at IS NULL`) lets exactly **one** of them
win, and the other counts as reuse. There is an automated test for this.

### Other auth endpoints

| Endpoint | Effect |
|---|---|
| `POST /auth/logout` | Ends the current session (`sid`). Clears the cookie. 204. |
| `POST /auth/logout-all` | Ends every session of the user ("log out everywhere"). 204. |
| `GET /auth/me` | Who am I: role, unit, properties. |
| `POST /auth/change-password` | Needs `currentPassword`. Keeps this session and ends all others. Wrong current password → 422 `WRONG_PASSWORD`, not 401, because 401 would make apps try to refresh. |

**Passwords** are hashed with **Argon2id**: slow on purpose, and resistant to GPU cracking.
Login gives the same answer (`INVALID_CREDENTIALS`, "Email or password is incorrect.") for a
wrong password, an unknown email and a deactivated account. It also spends the same hashing
time on an unknown email, so attackers can't use the response to discover who has an
account. Every login and failed login is written to `audit_logs`, without the password.

## 5. Authorization: role first, then scope

Two questions, asked in two places:

| Question | Where | Failure |
|---|---|---|
| "May a **GUARD** call this endpoint at all?" | `authorize(...)` in the route | **403 FORBIDDEN** |
| "May **this** guard see **this** property?" | the service, via [lib/scope.ts](../apps/api/src/lib/scope.ts) | **404 NOT_FOUND** |

Why 404 and not 403 for scope? A 403 would confirm "yes, that property exists, you just
can't see it". A 404 reveals nothing. To a guard, a property at another site looks exactly
like a random UUID.

| Endpoint (Phase 2) | ADMIN | GUARD | RESIDENT |
|---|---|---|---|
| `/auth/me`, logout, change-password | ✅ | ✅ | ✅ |
| `GET /users…`, `POST/PATCH /users`, `PUT …/property-assignments` | ✅ | 403 | 403 |
| `GET /properties`, `GET /properties/:id` | all | assigned only | own property only |
| `POST/PATCH /properties` | ✅ | 403 | 403 |
| `GET /properties/:propertyId/units` | all | assigned properties | **own unit only** |
| `POST /properties/:propertyId/units`, `PATCH /units/:id` | ✅ | 403 | 403 |
| `GET /properties/:propertyId/checkpoints`, `GET /checkpoints/:id` | all | assigned only | 403 |
| `POST …/checkpoints`, `PATCH /checkpoints/:id` | ✅ | 403 | 403 |
| `GET /visitors…`, `POST/PATCH /visitors` *(Phase 3)* | all | people with visits at assigned properties | 403 |
| `GET /visits`, `GET /visits/:id` *(Phase 3)* | all | assigned properties | **only visits they host** |
| `GET /visits/active` *(Phase 3)* | all | assigned properties | 403 |
| `POST /visits` *(Phase 3)* | any unit | units at assigned properties (404 otherwise) | **own unit only**, guest details inline |
| `PATCH /visits/:id`, `POST /visits/:id/cancel` *(Phase 3)* | all | assigned properties | own visits; only while `EXPECTED` (else 409 `INVALID_STATUS_TRANSITION`) |

Every cell of this table is checked by [test/rbac.test.ts](../apps/api/test/rbac.test.ts)
and [test/scope.test.ts](../apps/api/test/scope.test.ts).

## 6. Validation

Every body, query string and URL parameter passes through a Zod schema from
[packages/shared](../packages/shared/src/schemas/) **before** the controller runs:

```ts
router.post('/users', authenticate, authorize('ADMIN'),
  validate({ body: CreateUserRequestSchema }), users.create);
```

- Values come out cleaned. Emails are trimmed and lower-cased, property codes upper-cased,
  and `?page=2` becomes the number `2`.
- Every problem is reported at once in `details`. Query and params paths are prefixed:
  `query.pageSize`, `params.id`.
- `?sort=` accepts only whitelisted fields per endpoint (e.g. `createdAt:desc`), so nobody can
  sort by `passwordHash`.
- The web and mobile apps will import the **same** schemas for their forms, so a rule lives in
  exactly one place.

## 7. Built-in protections

| Protection | Setting | Where |
|---|---|---|
| Login rate limit | 5 per minute per **IP + email** | `RATE_LIMIT_LOGIN_PER_MINUTE` |
| Refresh rate limit | 30 per minute per IP | `RATE_LIMIT_REFRESH_PER_MINUTE` |
| Global rate limit | 300 per minute per IP | `RATE_LIMIT_GLOBAL_PER_MINUTE` |
| Security headers | helmet defaults (nosniff, frame options, HSTS, CSP…) | [app.ts](../apps/api/src/app.ts) |
| CORS | only origins in `CORS_ORIGINS` get CORS headers | [app.ts](../apps/api/src/app.ts) |
| Cookie refresh | refused if `Origin` is present and not in `CORS_ORIGINS` | [auth.controller.ts](../apps/api/src/modules/auth/auth.controller.ts) |
| Body size | 100 kB | [app.ts](../apps/api/src/app.ts) |
| Log redaction | `authorization`, `cookie`, `set-cookie`, passwords, tokens → `[REDACTED]` | [logger.ts](../apps/api/src/lib/logger.ts) |
| Env validation | missing or placeholder secrets stop startup | [env.ts](../apps/api/src/config/env.ts) |
| Audit log | logins, failures, token reuse, logouts, every admin change | `audit_logs` table |

Rate-limit counters live in memory: they reset when the API restarts and aren't shared
between instances. That's fine for one API instance (a documented trade-off).

## 8. Hands-on: T-11, the whole token lifecycle with `curl.exe`

> **The Windows PowerShell 5.1 JSON trap.** PowerShell 5.1 removes the double quotes inside
> arguments passed to native programs. So `curl.exe -d '{"email":"…"}'` reaches the API as
> `{email:…}`, and you get `400 "The request body is not valid JSON."`. The reliable fix,
> used below: write the JSON to a file and send it with `--data-binary "@file"`.

Start the API with **20-second** access tokens, so you don't have to wait 15 minutes:

**[Windows PowerShell]**, first window:
```powershell
$env:JWT_ACCESS_TTL = '20s'; pnpm dev:api
```

**[Windows PowerShell]**, second window, in `C:\SecureGate`:

**Step 1: log in as a guard (mobile client).**
```powershell
$api = "http://localhost:4000/api/v1"
$dir = "$HOME\sg-requests"; New-Item -ItemType Directory -Force $dir | Out-Null
Set-Content "$dir\login-guard.json" '{"email":"daniel.tan@securegate.test","password":"SecureGate-dev-2026","client":"mobile"}' -Encoding ascii

$login = curl.exe -s -X POST "$api/auth/login" -H "Content-Type: application/json" --data-binary "@$dir\login-guard.json" | ConvertFrom-Json
$access = $login.data.accessToken
$refresh1 = $login.data.refreshToken
$login.data.user
```
**You'll see:** Daniel's user object with `properties` = Harbourview Tower. `-s` hides
curl's progress bar. `ConvertFrom-Json` turns the reply into a PowerShell object.

**Step 2: call a protected route.**
```powershell
curl.exe -s -i "$api/auth/me" -H "Authorization: Bearer $access"
curl.exe -s "$api/properties" -H "Authorization: Bearer $access"
curl.exe -s "$api/users" -H "Authorization: Bearer $access"
```
**You'll see:** `HTTP/1.1 200 OK` (`-i` prints the status and headers, including
`X-Request-Id` and `RateLimit`). Then only HBT. Then **403 FORBIDDEN** for `/users`.

**Step 3: wait about 25 seconds, then repeat the first command.**
**You'll see:** `401` with `"code":"TOKEN_EXPIRED"`.

**Step 4: refresh.**
```powershell
@{ refreshToken = $refresh1 } | ConvertTo-Json -Compress | Set-Content "$dir\refresh1.json" -Encoding ascii
$r2 = curl.exe -s -X POST "$api/auth/refresh" -H "Content-Type: application/json" --data-binary "@$dir\refresh1.json" | ConvertFrom-Json
$access = $r2.data.accessToken
$refresh2 = $r2.data.refreshToken
$refresh2 -ne $refresh1        # True: the refresh token rotated
curl.exe -s -i "$api/auth/me" -H "Authorization: Bearer $access"
```
**You'll see:** `True`, then `200 OK` again with the new access token.

**Step 5: be the attacker. Replay the OLD refresh token.**
```powershell
curl.exe -s -X POST "$api/auth/refresh" -H "Content-Type: application/json" --data-binary "@$dir\refresh1.json"
```
**You'll see:** `401` with `"code":"REFRESH_TOKEN_REUSED"`. Now try the newest token too:
```powershell
@{ refreshToken = $refresh2 } | ConvertTo-Json -Compress | Set-Content "$dir\refresh2.json" -Encoding ascii
curl.exe -s -X POST "$api/auth/refresh" -H "Content-Type: application/json" --data-binary "@$dir\refresh2.json"
```
**You'll see:** `401 UNAUTHENTICATED`, "Session ended". The whole session was revoked.

**Step 6: log in again, then log out.**
```powershell
$login = curl.exe -s -X POST "$api/auth/login" -H "Content-Type: application/json" --data-binary "@$dir\login-guard.json" | ConvertFrom-Json
curl.exe -s -i -X POST "$api/auth/logout" -H "Authorization: Bearer $($login.data.accessToken)"
```
**You'll see:** `HTTP/1.1 204 No Content`. Refreshing with that session's token now gives 401.

**Step 7 (web flow): see the cookie.**
```powershell
Set-Content "$dir\login-web.json" '{"email":"sarah.lim@securegate.test","password":"SecureGate-dev-2026","client":"web"}' -Encoding ascii
curl.exe -s -i -c "$dir\cookies.txt" -X POST "$api/auth/login" -H "Content-Type: application/json" --data-binary "@$dir\login-web.json"
curl.exe -s -i -b "$dir\cookies.txt" -c "$dir\cookies.txt" -X POST "$api/auth/refresh" -H "Origin: http://localhost:3000"
curl.exe -s -i -b "$dir\cookies.txt" -X POST "$api/auth/refresh" -H "Origin: https://evil.example"
```
**You'll see:** `Set-Cookie: sg_refresh=…; Path=/api/v1/auth; …; HttpOnly; SameSite=Strict`
and **no** `refreshToken` in the body. `-c` saves cookies like a browser and `-b` sends them.
The refresh with the allowed origin gives 200 and a new cookie. The last command gives
**403 `ORIGIN_NOT_ALLOWED`**.

**Step 8: read the evidence in the database.**
```powershell
docker compose -f docker-compose.dev.yml exec postgres psql -U securegate -d securegate -c "SELECT id, action, metadata, created_at FROM audit_logs ORDER BY id DESC LIMIT 8;"
docker compose -f docker-compose.dev.yml exec postgres psql -U securegate -d securegate -c "SELECT family_id, client, revoked_at IS NOT NULL AS revoked, replaced_by_id IS NOT NULL AS rotated FROM refresh_tokens ORDER BY created_at;"
```

Clean up afterwards: `Remove-Item -Recurse "$HOME\sg-requests"`. In the first window, stop
the API (Ctrl+C) and remove the override, which otherwise lasts as long as that window:
`Remove-Item Env:JWT_ACCESS_TTL; pnpm dev:api`. Timestamps in responses are UTC (`…Z`),
eight hours behind Malaysian time.

## 9. Common errors and troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| `400 The request body is not valid JSON.` from curl | PowerShell 5.1 stripped the quotes | Send the JSON from a file (`--data-binary "@file"`), as in §8 |
| `401 UNAUTHENTICATED` with a token you just got | Missing `Bearer ` prefix, or a line break pasted into the token | `-H "Authorization: Bearer $access"` |
| `401 TOKEN_EXPIRED` | Normal after the access TTL | Refresh |
| `429 RATE_LIMITED` while practising login | 5 attempts per minute per IP + email | Wait for `Retry-After` seconds, or restart the API (in-memory counters) |
| API exits at startup listing env problems | `.env` missing, placeholder or invalid values | Fix the listed variables. See [03 §2](03-database-and-migrations.md#2-the-env-file-one-file-for-everything). |
| `Port 4000 is already in use` | Another API instance is running | Close it (Ctrl+C in its window) |
| `/health/ready` → 503 | Database stopped | `pnpm db:up` |
| `Cannot find module '@securegate/shared'` / `dist` | Shared package not built | `pnpm dev:api` builds it, or run `pnpm --filter @securegate/shared build` |

## 10. What happens internally

- **Argon2id parameters.** Library defaults: `m=65536` (64 MiB of memory per hash), `t=3`
  passes, `p=4` lanes. They are visible in each hash: `$argon2id$v=19$m=65536,t=3,p=4$…`.
  Higher memory cost makes GPU cracking expensive. Each login takes around 200 ms on
  purpose.
- **Why HS256?** Only the API creates and checks tokens, so one shared secret is simplest.
  RS256 (public/private keys) is for when *other* services must verify tokens without being
  able to create them.
- **Why is the refresh token opaque, not a JWT?** It must be revocable (logout, reuse,
  deactivation), so the server has to look it up anyway. A random string plus a hash lookup
  is simpler and leaks nothing.
- **Trust proxy.** `app.set('trust proxy', TRUST_PROXY_HOPS)`. Locally the value is 0, so
  `req.ip` is the socket address. Behind Nginx (Phase 8) it's 1, so `req.ip` comes from
  `X-Forwarded-For`. Trusting more proxies than really exist would let a client fake its IP
  and dodge the rate limits.
- **Graceful shutdown.** Ctrl+C or SIGTERM triggers this sequence: stop accepting new
  connections, finish in-flight requests, close the DB pool, then exit. If it takes over
  10 seconds, the process exits anyway ([server.ts](../apps/api/src/server.ts)).

## 11. Questions you should be able to answer

1. Why does the API return 404 instead of 403 when a guard asks for another property?
2. What exactly happens when a refresh token is used twice? Why revoke the *whole* session?
3. Why is the web refresh token in an HttpOnly cookie, while the access token stays in memory?
4. A user is deactivated while holding a valid 15-minute access token. When are they locked
   out, and which line of code makes that happen?
5. Why can anyone read a JWT's payload, and why doesn't that matter?
6. Why does change-password return 422 instead of 401 for a wrong current password?
7. What would go wrong if `TRUST_PROXY_HOPS` were set to 5 on a server with one Nginx in front?

---

## 12. The web app's side of authentication (Phase 3)

**Start here: Sarah presses F5 on "My visits".** A reload wipes all JavaScript memory,
including her access token. Yet she stays logged in:

```text
1. Browser → Next.js server   GET /my-visits   (cookie sg_session=1 is sent: Path=/)
2. proxy.ts                   "sg_session present" → let the page render  (absent → /login)
3. Page loads in the browser  AuthProvider: no access token in memory → POST /api/v1/auth/refresh
4. Next.js dev rewrite        forwards to http://localhost:4000/api/v1/auth/refresh
                              (the HttpOnly sg_refresh cookie goes along: Path=/api/v1/auth)
5. API                        rotates the refresh token → new access token in the JSON body
6. AuthProvider               keeps the token in memory → "My visits" loads with Bearer <token>
```

| Piece | File | Job |
|---|---|---|
| Token store + `apiRequest()` | [apps/web/src/lib/api/client.ts](../apps/web/src/lib/api/client.ts) | Holds the access token **in a module variable** (never localStorage), adds `Authorization: Bearer`, and on `401 TOKEN_EXPIRED` refreshes **once** and retries |
| Single-flight refresh | same file, `refreshSession()` | If five queries expire at once they share **one** refresh request. Five parallel refreshes with the same cookie would look like token theft to the API and end the session. Unit-tested in `client.test.ts`. |
| AuthProvider | [components/auth/AuthProvider.tsx](../apps/web/src/components/auth/AuthProvider.tsx) | Restores the session on load, exposes `login()`/`logout()`, clears all cached data on logout |
| `proxy.ts` | [apps/web/src/proxy.ts](../apps/web/src/proxy.ts) | Redirects to `/login` **before** rendering when `sg_session` is missing. UX only. |
| `(app)/layout.tsx` + `RoleGate` | [app/(app)/layout.tsx](../apps/web/src/app/(app)/layout.tsx), [components/auth/RoleGate.tsx](../apps/web/src/components/auth/RoleGate.tsx) | The layout draws the sidebar shell and always renders the page. Each page's `RoleGate` shows "Restoring your session…" until step 5 finishes, then the page (or "No access" for the wrong role). |

**Why a second cookie (`sg_session`)?** The real refresh cookie is scoped to
`Path=/api/v1/auth`, so the browser *never* sends it with a page request like `/my-visits`, and
`proxy.ts` can't see it. `sg_session=1` holds no secret, and the API never trusts it. Anyone can
create it in their browser's dev tools, but then the refresh in step 3 fails and the app sends
them to `/login` anyway. It only saves a flash of the loading screen for logged-out visitors.

**Why does the web app call `/api/v1/...` on port 3000, not 4000?** Same origin. The browser
sees one site, so `SameSite=Strict` cookies flow and no CORS is involved, exactly like
production behind Nginx (Phase 8). In development, `next.config.ts` *rewrites* `/api/*` to the
API. We verified that `Set-Cookie` headers and the `Origin` header pass through the rewrite
unchanged.

**Hiding is not protecting.** The sidebar hides "Users" from a guard, and the page shows "No
access" if he types the URL. Neither is security. The API's `authorize('ADMIN')` is. T-13
proves it.

### Hands-on: T-13, prove the API protects itself without any UI

With the API running (`pnpm dev:api`):

**[Windows PowerShell]**
```powershell
$api = "http://localhost:4000/api/v1"
$dir = "$HOME\sg-requests"; New-Item -ItemType Directory -Force $dir | Out-Null
Set-Content "$dir\login-resident.json" '{"email":"sarah.lim@securegate.test","password":"SecureGate-dev-2026","client":"mobile"}' -Encoding ascii
$sarah = curl.exe -s -X POST "$api/auth/login" -H "Content-Type: application/json" --data-binary "@$dir\login-resident.json" | ConvertFrom-Json
$auth = "Authorization: Bearer $($sarah.data.accessToken)"

curl.exe -s -i "$api/users" -H $auth                       # admin-only list
curl.exe -s "$api/visits" -H $auth                         # only HER guests
curl.exe -s "$api/properties" -H $auth                     # only HER building
```
**What you'll see:** `HTTP/1.1 403 Forbidden` with `"code":"FORBIDDEN"` for `/users`. Then
`/visits` lists only visits Sarah hosts, and `/properties` shows only Harbourview Tower.

Now try to cheat: take any visit id from `/visits` while logged in as **admin** in Swagger
UI, pick one at **Northbridge Plaza**, and ask for it as Sarah:
```powershell
curl.exe -s "$api/visits/<that-id>" -H $auth
```
**You'll see:** `404 NOT_FOUND`. Sarah can't even learn that the visit exists.

**Explain in your own words:** why does `/users` give 403 but someone else's visit gives 404?
