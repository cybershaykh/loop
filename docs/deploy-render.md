# Deploying Loop on Render

Loop deploys as **three Render resources**: the two web apps (storefront and
merchant console) and the one API they both talk to.

| Render service | Type | What it runs | Built from | URL |
| :--- | :--- | :--- | :--- | :--- |
| `loop-api` | Web Service (Node) | Fastify API, evidence ledger, defense agent | `apps/api` | `<api>.onrender.com` |
| `loop-storefront` | Static Site | Shopper chat, catalog, Fastlane checkout | `apps/storefront` | `<storefront>.onrender.com` |
| `loop-console` | Static Site | Dispute queue, policy decisions, ledger | `apps/console` | `<console>.onrender.com` |

> **Subdomains are globally unique.** If a name is already taken, Render appends a
> suffix (e.g. `loop-storefront-h9jb`). Always copy the URLs from your dashboard and
> use those exact origins in the env vars below — the placeholder names here will not
> belong to you.

Why three and not two: the storefront and the console are browser apps — Render
serves them from its CDN and there is no server there to run Fastify. The API is
their shared backend. A static site cannot reach another Render service over the
private network, so the browser calls the API's public URL directly. That is also
what makes the two apps communicate: same API instance, one source of truth.

```mermaid
flowchart LR
  shopper["Shopper's browser"] -->|HTML + JS| storefront["loop-storefront static site"]
  admin["Merchant's browser"] -->|HTML + JS| console["loop-console static site"]
  storefront -->|"fetch VITE_API_URL"| api["loop-api web service"]
  console -->|"fetch VITE_API_URL"| api
  api -->|"optional"| paypal["PayPal Sandbox API"]
```

## Option A — Deploy the blueprint (one click)

`render.yaml` at the repo root defines all three services.

1. Push the repo to GitHub (the blueprint reads the branch you connect).
2. In the Render dashboard: **New +** → **Blueprint**.
3. Pick this repository and apply. Render creates and wires the three services.
4. Open each service and copy its real URL. If Render appended a suffix (it does
   when a name is already taken), update the URLs listed below and redeploy the
   affected services.

| Where | Variable | Value |
| :--- | :--- | :--- |
| `loop-api` | `CORS_ORIGINS` | `<storefront URL>,<console URL>` |
| `loop-storefront` | `VITE_API_URL` | `<api URL>` |
| `loop-storefront` | `VITE_CONSOLE_URL` | `<console URL>` |
| `loop-console` | `VITE_API_URL` | `<api URL>` |
| `loop-console` | `VITE_STOREFRONT_URL` | `<storefront URL>` |

`VITE_*` values are baked into the bundle at **build** time. Changing one needs a
redeploy, not just a restart.

## Option B — Create the services by hand

### 1. API — Web Service

| Setting | Value |
| :--- | :--- |
| Runtime | Node |
| Build command | `npm install -g pnpm@9.15.4 && pnpm install --frozen-lockfile --prod=false` |
| Start command | `pnpm --filter @loop/api start` |
| Health check path | `/health` |

Environment variables:

| Key | Value | Notes |
| :--- | :--- | :--- |
| `NODE_VERSION` | `22.22.0` | The repo requires Node >= 22. |
| `HOST` | `0.0.0.0` | Default; required for Render to reach the process. |
| `CORS_ORIGINS` | `https://<storefront>,https://<console>` | Comma-separated allowlist. Unset reflects any origin (local dev). |
| `PAYPAL_MOCK` | `false` | Real PayPal Sandbox calls. Set `true` for the credential-free simulated checkout. |
| `PAYPAL_ENV` | `sandbox` | Anything other than `live` stays on the Sandbox API. |
| `PAYPAL_CLIENT_ID` | your sandbox app's client ID | Set during Blueprint creation (`sync: false`). |
| `PAYPAL_CLIENT_SECRET` | your sandbox app's secret | Set during Blueprint creation (`sync: false`). |
| `PAYPAL_WEBHOOK_ID` | your registered webhook ID | Optional; only for PayPal-delivered dispute webhooks. |
| `DEMO_AUTONOMY` | `on` | Lets the gate reach the executor so the console shows the action. |

### 2. Storefront — Static Site

| Setting | Value |
| :--- | :--- |
| Build command | `npm install -g pnpm@9.15.4 && pnpm install --frozen-lockfile --prod=false && pnpm --filter @loop/storefront build` |
| Publish directory | `apps/storefront/dist` |
| Rewrite | `/*` → `/index.html` |

Environment variables: `NODE_VERSION=22.22.0`, `VITE_API_URL=<api URL>`,
`VITE_CONSOLE_URL=<console URL>`.

### 3. Console — Static Site

| Setting | Value |
| :--- | :--- |
| Build command | `npm install -g pnpm@9.15.4 && pnpm install --frozen-lockfile --prod=false && pnpm --filter @loop/console build` |
| Publish directory | `apps/console/dist` |
| Rewrite | `/*` → `/index.html` |

Environment variables: `NODE_VERSION=22.22.0`, `VITE_API_URL=<api URL>`,
`VITE_STOREFRONT_URL=<storefront URL>`.

## PayPal Sandbox mode

The blueprint runs against the **real PayPal Sandbox**, not mock mode. It asks
for `PAYPAL_CLIENT_ID` and `PAYPAL_CLIENT_SECRET` (plus an optional
`PAYPAL_WEBHOOK_ID`) when you create it, and sets `PAYPAL_MOCK=false`.

1. Create a Sandbox app at developer.paypal.com → **Apps & Credentials** →
   **Sandbox**.
2. Enter the client ID and secret in the Blueprint prompt, or later on the API
   service's **Environment** tab. `PAYPAL_WEBHOOK_ID` is only needed for PayPal
   to deliver `CUSTOMER.DISPUTE.*` webhooks.
3. Keep `PAYPAL_ENV=sandbox`. Setting it to `live` would point the server at the
   production PayPal API — do not do that for a demo.
4. Redeploy. `GET /health` should report `"paypal": "sandbox"`.
5. Checkout opens the PayPal approval popup. Log in with a **sandbox buyer**
   account, not your real PayPal account.

No keys handy? Set `PAYPAL_MOCK=true` on the API to use the simulated checkout
instead; everything except the PayPal round-trip behaves identically.

## Verifying a deployment

```bash
curl -s https://<api URL>/health
# {"ok":true,"paypal":"sandbox","credentialsConfigured":true,...}

curl -s https://<api URL>/commerce/products | head -c 200
```

Then in the browser:

1. **Storefront** — the catalog renders (proves `VITE_API_URL` + CORS are right).
   Add an item, open checkout, enter any email, click **Continue**, then pay.
2. **Console** — click **Re-evaluate 12 Scenarios**, open a case, then run the
   tamper simulation to see the chain break.

## Troubleshooting

| Symptom | Cause | Fix |
| :--- | :--- | :--- |
| Empty catalog, "Failed to fetch" | Wrong `VITE_API_URL`, `CORS_ORIGINS` missing that exact origin, or the API is asleep | `curl -i -H 'Origin: <storefront URL>' https://<api>/commerce/products` — a correct setup echoes `access-control-allow-origin` back. Fix the origin, redeploy the API; free services sleep after 15 minutes idle. |
| Browser console shows a CORS error | `CORS_ORIGINS` does not match the page's exact origin | Origins are scheme + host, no trailing slash. Update and redeploy the API. |
| Storefront/console cross-link goes to `localhost` | The `VITE_CONSOLE_URL` / `VITE_STOREFRONT_URL` were unset at build time | Set them and redeploy that static site. |
| 502 on checkout | `PAYPAL_MOCK=false` with missing/invalid credentials | Add the sandbox keys, or set `PAYPAL_MOCK=true`. |
| Data disappears after a while | In-memory state + free plan spin-down | Expected. Re-run the console scenarios; use a paid instance to keep it warm. |
| Render suffixed a service name | The `onrender.com` subdomain was taken | Update the URL env vars (table above) and redeploy. |

## Known limits of this deployment

- **State is in memory.** One instance only; a restart or deploy starts clean.
  Do not scale the API above one instance without moving the ledger to a store.
- **The console has no authentication.** It is a public demo surface. Do not
  point a deployed console at real merchant data.
- **Free web services sleep.** Warm the API before recording a demo.
- **Dispute actions are recorded, not submitted.** Checkout create/capture are
  real PayPal Sandbox calls, but the API's defense agent uses the recording
  executor (`apps/api/src/loop.ts`): fixture and live-dispute ids are synthetic,
  so the policy decision and evidence packet are shown in full rather than sent
  via `provide-evidence` / `accept-claim`.
- **Checkout identifies shoppers by email only.** The PRD's Fastlane flow uses a
  one-time passcode; this demo deliberately accepts the email directly so the
  checkout is testable without an inbox. The API still validates the address and
  stores only its SHA-256 hash.

## Suggested recording flow

1. Show the three Render services and their URLs (the "two apps + one API" shape).
2. Storefront: ask the assistant for a product, add it, checkout with an email —
   point out there is no OTP step.
3. Show the order confirmation and the evidence ledger entry count.
4. Simulate the dispute from the confirmation modal.
5. Console: the twelve scenarios, the gate decision, the ledger chain.
6. Run the tamper simulation and show the chain break.
