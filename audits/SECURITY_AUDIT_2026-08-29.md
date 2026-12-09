# Full Security, Performance & Reliability Audit — Lucky Scratch

**Date:** 2026-08-29
**Scope:** `lucky_scratch_server`, `lucky_scratch_admin`, `lucky_scratch_app`
**Method:** Manual code review of auth flows, every route/controller, models, config, middleware, and the two frontends' token/secret handling. A subset of safe fixes was implemented and verified live against the running server (see **What was fixed** / **What was only flagged**).

> **Legend for "Changes business logic?"** — `NO` = behaviour identical for legitimate users; safe to apply. `RISK` = could alter a flow; must be reviewed/tested before applying (not auto-applied).

---

## 0. Executive summary

The single most serious problems are **broken access control (IDOR)** and **two completely unauthenticated money endpoints** that together allow crediting arbitrary wallet balances, plus **live secrets committed to git history** and **plaintext admin passwords**. The JWT secret being in git history means admin tokens can be forged offline — which makes every other admin control bypassable. **Rotate all secrets first; nothing else matters until that is done.**

| Severity | Count | Headline items |
|---|---|---|
| Critical | 5 | Secrets in git history · unauth `add-transaction-msg`+`verify-transaction` money chain · forgeable admin JWT · plaintext admin passwords · public KYC documents |
| High | 7 | IDOR across user routes · unauth `ticket/create` · no rate limiting · OTP brute-force · localStorage tokens · error/info leakage · no pagination on admin list endpoints |
| Medium | 9 | NoSQL type-confusion · CORS/cookie misconfig · redemption double-credit · no account lockout · missing atomicity · debug route exposure · OTP plaintext storage · duplicate indexes · sensitive fields in responses |
| Low | 6 | User enumeration · console logging of PII · dead code · missing HSTS preload · verbose Mongoose warnings · large payloads |

---

## 1. Critical vulnerabilities

### C1 — Live secrets committed to git history · `lucky_scratch_server/.env`
- **Problem:** `.env` is currently git-ignored, but `git log -- .env` shows it was committed in past revisions (`4130145 ".env edited online with Bitbucket"`, and earlier). It contains **live** credentials: `TWILIO_AUTH_TOKEN`, `SENDGRID_API_KEY`, `SMTP_PASSWORD`, and the **`JWT_SECRET`**. Additionally `.env.example` contains a **real-looking `MSG91_TOKEN`**.
- **Impact:** Anyone with repo/history access (or a leaked clone) can send SMS/email on your account, and — critically — **forge JWTs** (see C3). This is full compromise.
- **Severity:** Critical.
- **Fix (user action — cannot be done from code):**
  1. **Rotate every secret**: JWT_SECRET, Twilio auth token, SendGrid API key, SMTP/app password, MSG91 token.
  2. Purge history (`git filter-repo --path .env --invert-paths`) or, more realistically, treat all historical secrets as burned and rely on rotation.
  3. Replace the real token in `.env.example` with a placeholder.
  4. Rotating `JWT_SECRET` invalidates all current sessions (acceptable one-time logout).
- **Changes business logic?** NO (rotation only).

### C2 — Unauthenticated "create + verify transaction" money chain  ✅ FIXED (2026-08-29 follow-up)
> **Resolved:** both endpoints now require the `x-api-key` header (`verifyMessageAppKey` middleware, fails closed if `MSG_APP_API_KEY` unset). Verified: no key → 401, wrong key → 401, valid key → passes. **Action required:** configure the same `MSG_APP_API_KEY` in the Android message app and send it as `x-api-key`, or the transaction-from-SMS flow will return 401.

- **Files:** `routes/admin/appMetaData.js:144` (`POST /api/admin/add-transaction-msg`, **no auth**) and `routes/user/auth.js:828` (`POST /api/user/verify-transaction`, **no auth**).
- **Problem:** `add-transaction-msg` creates an arbitrary `Transaction` from raw `req.body` with no auth and no validation. `verify-transaction` then marks any matching transaction `VERIFIED` and does `User.amount_wallet += transaction.amount` plus multi-level referral payouts — also with no auth.
- **Impact:** An attacker can mint a transaction for any amount and credit any user's wallet (and trigger referral payouts). **Direct financial loss.**
- **Severity:** Critical.
- **Recommended fix (RISK — needs the Android message-app integration):** These endpoints are called by the message app, which cannot send a user JWT. Protect them with a **shared secret / API key** middleware (`x-api-key` header compared to `process.env.MSG_APP_API_KEY`), validate `amount` is a positive number, and validate the body against the schema. Do **not** leave them open.
- **Changes business logic?** RISK — flagged, not auto-applied (would break the message app until it sends the key).

### C3 — Forgeable admin tokens (shared, leaked JWT secret + claim-only admin check)
- **File:** `routes/admin/admin.js:16-36`, `55`.
- **Problem:** Admin authorization trusts a self-asserted `isAdmin: true` claim signed with the **same `JWT_SECRET`** that is exposed in git history (C1).
- **Impact:** With the leaked secret, anyone can sign `{isAdmin:true}` and gain full admin access — bypassing every admin control.
- **Severity:** Critical.
- **Fix:** Rotate `JWT_SECRET` (C1). Consider a separate secret for admin tokens and an `admins`-collection lookup on each admin request rather than trusting the claim alone.
- **Changes business logic?** NO (rotation); the collection-lookup hardening is RISK.

### C4 — Admin passwords stored & compared in plaintext · `models/admin.js`, `routes/admin/admin.js:49`
- **Problem:** `password !== admin.password` — no hashing anywhere. DB compromise = all admin passwords exposed; also enables timing attacks.
- **Impact:** Critical credential exposure.
- **Fix (RISK — needs migration):** `bcrypt.hash` on create, `bcrypt.compare` on login, plus a one-time migration to hash existing rows. Not auto-applied because it requires a data migration and coordinated deploy.
- **Changes business logic?** RISK (login comparison + migration).

### C5 — KYC documents publicly downloadable · `server.js`, `routes/user/auth.js:692-698`  ✅ FIXED (2026-08-29 follow-up)
> **Resolved:** `/uploads/documents` (and `/api/uploads/documents`) are now gated by `authorizeDocumentAccess` (admin **or** the owning user, token via cookie/Bearer; path-traversal safe) before the public static mount. Other `/uploads` assets (QR codes, images) stay public. Admin and user frontends updated to fetch documents as authenticated blobs (no token in URL). Verified: anon → 401, admin → 200, QR code → 200, traversal → 401.

- **Problem:** Aadhaar/PAN uploads are written to `uploads/documents/` and served by `express.static` at `/uploads` and `/api/uploads` with **no authentication**. Filenames are `aadhar_card-<timestamp>-<random>.<ext>` — guessable/enumerable and leaked via API responses.
- **Impact:** Exposure of government-ID PII. Regulatory + privacy breach.
- **Severity:** Critical (PII).
- **Fix (RISK — infra/route change):** Serve documents through an authenticated route that checks ownership (or move them off the public static mount to signed-URL/object storage). KYC images should never sit under a public static directory.
- **Changes business logic?** RISK (changes how documents are served).

---

## 2. High-risk vulnerabilities

### H1 — Systemic IDOR / broken access control on user routes  ✅ FIXED (safe subset)
- **Files:** `routes/user/auth.js` (`GET /:userId`, `PATCH /update-profile/:userId`, `GET /:userId/referral-summary`), `routes/user/cart.js` (all), `routes/user/order.js` (`/user/:userId`), `routes/user/referralEarnings.js` (all), `routes/redemptionRoutes.js` (`/create`, `/user/:user_id`).
- **Problem:** Endpoints authenticate the caller but then trust a `userId`/`user_id` taken from the URL param or request body — never compared to `req.user.id`. Any logged-in user could read/modify/redeem another user's cart, orders, profile, referral earnings, and wallet.
- **Impact:** Full cross-account read/write, including redeeming another user's gold/silver to an attacker-controlled address.
- **Fix applied:** Added an `authorizeSelf(getResourceUserId)` guard (`utils/usersUtils.js`) that returns **403** unless the targeted id equals the token's `id`, and wired it into all the routes above. Verified live: own-cart → 404 (passes ownership), other-user cart → **403**.
- **Changes business logic?** NO — legitimate users always act on their own id.
- **Still to review:** `getOrderDetails`, `updatePaymentDetails`, `cancelOrder`, `getRedemptionDetails` resolve the resource by its own id; add an in-controller `resource.user_id === req.user.id` check (needs a controller read — flagged).

### H2 — Unauthenticated admin `ticket/create` · `routes/admin/ticket.js:52`  ✅ FIXED (2026-08-29 follow-up)
> **Resolved:** `isAdminLoggedIn` added. Verified: no token → 401, admin token → passes (400 "tournamentId required" = business logic intact). **Note:** the sibling `GET /api/admin/ticket/claim` is also unauthenticated — review whether it should be protected too.

- **Problem:** `POST /api/admin/ticket/create` has no `isAdminLoggedIn` (unlike its siblings). It builds the tournament ticket/prize structure from user input.
- **Impact:** Anyone can create/seed tickets and prize distributions — game/economy manipulation.
- **Fix (RISK):** Add `isAdminLoggedIn`. Not auto-applied only because you should confirm no non-admin caller depends on it; behaviour for the admin UI is unchanged once confirmed.
- **Changes business logic?** RISK (should be safe; verify caller).

### H3 — No rate limiting / brute-force protection  ✅ FIXED
- **Problem:** No throttling on login, OTP, or the API generally → credential/OTP brute force, SMS/email flooding, scraping, app-level DoS.
- **Fix applied:** Added `express-rate-limit` (`middleware/security.js`): general limiter (1000/15 min/IP on `/api`), `authLimiter` (30/15 min) on login/register/verify-otp/admin-login, `otpLimiter` (8/10 min) on resend-otp. `trust proxy` set to 1. Verified live (`RateLimit` headers present).
- **Changes business logic?** NO (limits are far above legitimate usage).

### H4 — OTP brute-force & weak OTP handling · `routes/user/auth.js`, `models/user.js:146`
- **Problem:** OTP is a short numeric code stored in plaintext with **no per-account attempt counter or lockout**; `verify-otp` could be hammered. (Now partially mitigated by H3's IP limiter, but not per-account.)
- **Fix (RISK):** Add an `otp_attempts` counter, lock after N failures, and invalidate OTP after use (already nulled on success). Store a hash of the OTP rather than plaintext.
- **Changes business logic?** RISK (adds lockout state).

### H5 — Tokens stored in `localStorage` (both frontends) · `lucky_scratch_app/src/utils/axiosInstance.ts`, `lucky_scratch_admin/src/utils/axiosInstance.ts`
- **Problem:** JWTs are kept in `localStorage` and attached via `Authorization` header. Any XSS → token theft. Logout only clears localStorage; the token stays valid server-side until expiry (no revocation).
- **Impact:** XSS becomes full account/admin takeover; stolen tokens are valid 7 days (user) / 2 days (admin).
- **Fix (RISK):** Prefer the httpOnly cookie already issued (fix its `domain`, see M2) and stop mirroring the token into localStorage; add short-lived access tokens + refresh rotation and server-side revocation. Flagged because it changes the auth transport.
- **Changes business logic?** RISK.

### H6 — Internal error details leaked to clients · many route `catch` blocks
- **Problem:** Numerous handlers return `error: error.message` (and some `details`) — e.g. `routes/user/auth.js`, `controllers/redemptionController.js`, `controllers/orderController.js`. Leaks schema/stack info.
- **Fix applied (partial):** Added a **central error handler** in `server.js` that hides internals when `NODE_ENV=production` and gives multer/body-parser errors a consistent shape. **Note:** it only covers errors passed to `next()`/thrown outside try/catch; the per-route `catch` blocks still return `error.message`.
- **Fix (RISK — remaining):** Replace `res.status(500).json({error: err.message})` in route catches with a generic message (log detail server-side). Mechanical but touches many files.
- **Changes business logic?** NO for the central handler; the per-route cleanup is low-risk.

### H7 — No pagination on admin list endpoints (data + perf)
- **Files:** `routes/admin/admin.js:75` (`User.find()` returns **all** users, including `otp`), `controllers/redemptionController.js:164` (`getAllRedemptions` returns all).
- **Impact:** Unbounded payloads/memory as data grows; also over-exposes fields.
- **Fix (RISK):** Add `limit`/`skip` pagination and `.select()` to drop `otp`/`otp_expiry`. Flagged because response shape changes (frontend must handle paging).
- **Changes business logic?** RISK (response shape).

---

## 3. Medium-risk issues

### M1 — NoSQL operator / type-confusion injection  ✅ FIXED
- **Problem:** Query values came straight from `req.body` (`identifier`, etc.). Passing `{"$gt":""}` reached queries and also crashed `phone.replace` (500 + info leak).
- **Fix applied:** `express-mongo-sanitize` globally strips `$`/`.` keys, **plus** `typeof … === 'string'` guards on `login`/`verify-otp`/`resend-otp`/`register`. Verified: injection payloads now return clean **400** instead of 500. (Mongoose schema casting was already mitigating true operator injection; this is defense-in-depth + robustness.)
- **Changes business logic?** NO (legit clients always send strings).

### M2 — Cookie & CORS misconfiguration · `routes/user/auth.js:507-514`, `routes/admin/admin.js:60-67`, `server.js`
- **Problem:** Auth cookies are set with a **hardcoded `domain: 'localhost'`** — in production the cookie is never sent, forcing reliance on localStorage tokens (H5). Admin cookie uses `secure: false`. CORS whitelist hardcodes several dev domains.
- **Fix (RISK):** Drive cookie `domain`/`secure`/`sameSite` from env per environment; trim CORS to real origins. Flagged because it changes cross-domain cookie behaviour and must be tested per environment.
- **Changes business logic?** RISK (auth transport/CORS).

### M3 — Redemption status double-credit (idempotency) · `controllers/redemptionController.js:260-267`
- **Problem:** `updateRedemptionStatus` credits the wallet **every time** it's set to `cancelled`/`failed`, with no check that it wasn't already in that state → repeated calls repeatedly credit. Admin-only (so lower likelihood), but a real correctness/abuse bug.
- **Fix (RISK):** Only refund when transitioning **into** cancelled/failed from a non-refunded state (guard on previous status). Touches money logic — flagged.
- **Changes business logic?** RISK.

### M4 — Missing atomicity / race conditions in money flows
- **Files:** `verify-transaction` (wallet credit + referral inserts not in a session), `createRedemption` (check-then-deduct with manual rollback), cart mutations, order creation.
- **Impact:** Partial failures leave inconsistent balances; concurrent requests can race the balance check. (`verify-transaction`'s `findOneAndUpdate({status:{$ne:'VERIFIED'}})` is atomic and prevents double-verify — good — but referral inserts after it are not idempotent.)
- **Fix (RISK):** Wrap multi-document money mutations in a Mongo transaction (`session`), and use atomic `$inc` with balance preconditions. Flagged (logic-adjacent).
- **Changes business logic?** RISK.

### M5 — Debug route exposes partial credentials & outbound IP  ✅ FIXED
- **File:** `routes/debug/msg91Debug.js` (mounted at `/debug/msg91-status`, no auth; leaked partial MSG91 key + public IP).
- **Fix applied:** In `server.js` the debug router is now mounted **only** when `ENABLE_DEBUG_ROUTES=true` (never in production by default).
- **Changes business logic?** NO.

### M6 — No account lockout / progressive delay on auth — see H4. **Medium.**

### M7 — OTP stored in plaintext in the user document · `models/user.js:146` — hash it; also `select:false`. **Medium.** (RISK — small.)

### M8 — Sensitive fields returned in responses  ✅ PARTIALLY FIXED
- `GET /api/user/:userId` now uses `.select('-otp -otp_expiry')`. Still to do (RISK, response-shape): `update-profile` returns the full `user` (incl. otp fields); admin `User.find()` returns otp. Add `.select()`/serializer.
- **Changes business logic?** NO for the applied part.

### M9 — Duplicate Mongoose indexes (startup warnings) · multiple models
- Both `index: true` on a field **and** `schema.index()` are declared (email_id, mobile_number, user_id, upi_transaction_id, name, orderId), plus a custom `_id` index on `App_meta_data`. Harmless but noisy and slightly slows index build. **Low/Medium.** Remove the duplicates. NO business-logic impact.

---

## 4. Low-risk issues

- **L1 — User/account enumeration:** login/register return distinct "not registered" vs "already exists" messages, enabling enumeration. Use generic messages. RISK (UX change).
- **L2 — PII in server logs:** `console.log` prints identifiers, phone, register payloads (`routes/user/auth.js`). Scrub logs. NO.
- **L3 — Dead/commented code:** large commented blocks (wallet update route, verify-otp) — remove to reduce confusion/attack surface. NO.
- **L4 — Body size:** ✅ added `1mb` JSON/urlencoded limit in `server.js` (oversized-payload DoS). NO.
- **L5 — Frontend XSS sinks:** `chart.tsx` `dangerouslySetInnerHTML` and `cool-mode.tsx` `innerHTML` are library-internal with controlled input — low risk; keep user data out of them. NO.
- **L6 — Deprecated Mongo driver options** (`useNewUrlParser`/`useUnifiedTopology`) in `config/db.js` — remove. NO.

---

## 5. Performance findings

- **P1 — Redundant `AppMetaData.findOne` calls:** login/register/resend query app metadata up to 3× per request. Fetch once and reuse. NO.
- **P2 — Sequential referral loop:** `verify-transaction` awaits DB writes one-by-one in a loop; batch or `Promise.all` where safe. NO (perf only).
- **P3 — No pagination (H7)** on `User.find()` / `getAllRedemptions` — unbounded scans/payloads. RISK (shape).
- **P4 — Missing `.lean()`** on read-only queries in several routes — allocates full Mongoose docs. NO.
- **P5 — Duplicate indexes (M9)** slow index build. NO.
- **P6 — Static uploads** served by Node (`express.static`) rather than a CDN/reverse proxy — fine at low scale, offload later. NO.

## 6. Memory / resource & reliability

- No obvious event-listener/timer leaks server-side. Twilio/SendGrid clients are created once at module scope (good).
- **R1 — Unhandled rejections:** several `await sendEmail(...)` are wrapped, but background sends after response (referral emails) can reject unhandled. Ensure `.catch`. Low.
- **R2 — `process.exit(1)` on DB connect failure** with no retry/backoff — acceptable for container restart policies; consider a retry. Low.

## 7. Frontend (app + admin)

- **No server secrets in frontend bundles** — only `VITE_API_URL` / `VITE_IMAGE_UPLOAD_URL` are used. ✅ Good.
- Token in localStorage (H5); 401/403 interceptor redirects to login (good UX, but relies on client state).
- Admin route protection is client-side; **all real enforcement must be server-side** (it is, via `isAdminLoggedIn`) — keep it that way.

---

## What was fixed in this pass (safe, verified, no business-logic change)

| # | Change | File(s) |
|---|---|---|
| 1 | Helmet security headers (HSTS, X-Frame-Options, X-Content-Type-Options; CSP off + CORP cross-origin so images still load) | `middleware/security.js`, `server.js` |
| 2 | Rate limiting: general + auth + OTP limiters; `trust proxy` | `middleware/security.js`, `server.js` |
| 3 | `express-mongo-sanitize` global + string-type guards on auth inputs | `server.js`, `routes/user/auth.js` |
| 4 | JSON/urlencoded body size limit (1mb) | `server.js` |
| 5 | `authorizeSelf` ownership guard + applied to user cart/order/referral/profile/redemption routes (IDOR → 403) | `utils/usersUtils.js` + 5 route files |
| 6 | `otp`/`otp_expiry` excluded from `GET /user/:userId` | `routes/user/auth.js` |
| 7 | Central error handler (hides internals in prod) | `server.js` |
| 8 | Debug route gated behind `ENABLE_DEBUG_ROUTES` | `server.js` |

**Verified live:** public route 200; helmet + ratelimit headers present; unauth protected route 401; cross-user access 403; own access passes; NoSQL/type-confusion payloads now 400 (were 500). Server boots and connects to Mongo cleanly.

## Second follow-up pass (2026-08-29) — now FIXED & verified

| Item | Change | Files |
|---|---|---|
| **C2** money chain | `x-api-key` shared-secret guard on `add-transaction-msg` + `verify-transaction` (fails closed) | `middleware/messageAppAuth.js`, `routes/admin/appMetaData.js`, `routes/user/auth.js`, `.env(.example)` |
| **C5** KYC docs | `authorizeDocumentAccess` (admin-or-owner) gates `/uploads/documents`; frontends fetch authenticated blobs | `middleware/documentAccess.js`, `server.js`, admin `Users.tsx`/`UsersDialog.tsx`/`utils/fetchDocument.ts`, app `update-profile.tsx`/`utils/fetchDocument.ts` |
| **H2** ticket/create | added `isAdminLoggedIn` | `routes/admin/ticket.js` |

**Action required for C2:** set `MSG_APP_API_KEY` in the server env **and** in the Android message app (sent as `x-api-key`), or the SMS→transaction flow returns 401. `.env.example` redacted (removed real MSG91 token) and documents the new keys.

## Still only flagged (NOT changed — needs your decision / migration)

1. **Rotate all secrets & purge git history (C1/C3)** — user action, do this first.
2. **Hash admin passwords (C4)** — needs data migration.
3. **Per-account OTP lockout (H4)**, **cookie/CORS per-env (M2)**, **redemption idempotency (M3)**, **money-flow transactions (M4)**, **pagination/response-shape (H7/M8)**, **stop mirroring token to localStorage (H5)**, **`ticket/claim` auth review**.

---

## Recommended remediation order

1. **Rotate secrets + purge history (C1/C3).** Everything else is moot until done.
2. **Lock down the money endpoints (C2)** with a message-app API key.
3. **Serve KYC behind auth (C5).**
4. **Hash admin passwords (C4).**
5. Deploy the already-applied hardening (IDOR guards, rate limits, helmet, sanitize) — done here, just needs review + deploy.
6. Add per-env cookie config, redemption idempotency, money-flow transactions, pagination.
