# 🔄 Loop — Self-Defending Merchant Platform

> **A commerce agent that sells on the way in and defends on the way out.**  
> *Built for the PayPal AI Hackathon 2026.*

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![TypeScript: Strict](https://img.shields.io/badge/TypeScript-Strict-blue)](tsconfig.base.json)
[![PayPal: Sandbox Ready](https://img.shields.io/badge/PayPal-Orders%20v2%20%7C%20Fastlane%20%7C%20Disputes-0070ba)](packages/paypal/)
[![UI: Light Glassmorphism](https://img.shields.io/badge/UI-Light--Mode%20Glassmorphic-38bdf8)](apps/console/)

---

## 💡 Executive Summary

Current AI commerce tools are split: frontends offer AI shopping assistants, while backends use separate, disconnected tools to handle refunds and chargebacks.

**Loop bridges both sides of the coin:**
1. **On the Way In (Buy):** An AI shopping assistant discovers products across our catalog and executes passwordless checkout using **PayPal Fastlane** and **WebMCP** in just 3 structured tool calls (`search_products → cart_add → checkout_start`).
2. **At Purchase Time (Bridge):** Loop writes *exactly what the buyer saw, agreed to, and authorized* into a tamper-evident, SHA-256 hash-chained **Evidence Ledger**.
3. **On the Way Out (Defend):** When a buyer opens an `ITEM_NOT_RECEIVED` dispute on PayPal, Loop pivots to autonomous defense mode. Its **Defense Agent** gathers ledger proof and carrier tracking, evaluates strict deterministic **Policy Gate** guardrails, and automatically executes:
   - 🛡️ **CONTEST** with a compiled evidence packet submitted via PayPal Disputes API when delivery is proven.
   - 🤝 **CONCEDE** via `accept_dispute_claim` when goods were lost in transit, preventing dispute fee penalties.
   - ⚠️ **ESCALATE** to a human operator when amounts exceed the safety cap ($250) or address mismatch occurs.

---

## 📐 The Closed Loop Architecture

```
                                ┌──────────────────────────────────────────────┐
                                │          SHOPPER SURFACE (Storefront)        │
                                │   React 19 + Light-Mode Glassmorphism        │
                                └──────────────────────┬───────────────────────┘
                                                       │
                                        Natural Language Chat / WebMCP
                                                       ▼
┌───────────────────────────────────────────────────────────────────────────────────────────────────┐
│  COMMERCE AGENT LAYER (Fastify + @loop/shared)                                                    │
│  Tools: search_products  ─▶  cart_add  ─▶  cart_set_shipping  ─▶  checkout_start                  │
└──────────────────────────────────────────────┬────────────────────────────────────────────────────┘
                                               │
                                 Fastlane Inline Checkout
                                               ▼
┌───────────────────────────────────────────────────────────────────────────────────────────────────┐
│  PAYPAL INTEGRATION                                                                               │
│  - Orders v2 (Create Order & Capture)                                                             │
│  - JS SDK Sandbox Approval Popup                                                                  │
│  - Shipment Tracking Attachment                                                                   │
└──────────────────────────────────────────────┬────────────────────────────────────────────────────┘
                                               │
                               Writes Immutable Snapshot
                                               ▼
┌───────────────────────────────────────────────────────────────────────────────────────────────────┐
│  TAMPER-EVIDENT EVIDENCE LEDGER (@loop/ledger)                                                    │
│  SEQ 00: ORDER_CREATED                                                                            │
│  SEQ 01: LISTING_SHOWN (Exact price & description snapshot)                                       │
│  SEQ 02: CONSENT_GIVEN (Cart snapshot, shipping terms, buyer email hash)                          │
│  SEQ 03: PAYPAL_CAPTURED (Capture ID & timestamp)                                                 │
│  SEQ 04: SHIPPED (Carrier tracking number attached)                                               │
│  SEQ 05: DELIVERED (Porch delivery proof & address verification)                                  │
└──────────────────────────────────────────────┬────────────────────────────────────────────────────┘
                                               │
                               PayPal Webhook: CUSTOMER.DISPUTE.*
                                               ▼
┌───────────────────────────────────────────────────────────────────────────────────────────────────┐
│  AUTONOMOUS DEFENSE AGENT (@loop/domain & @loop/policy)                                           │
│  1. Ingestion: Deduplicates event & verifies PayPal webhook signature                             │
│  2. Fact Gathering: Validates ledger hash-chain & carrier delivery timestamps                      │
│  3. Assessment: Assesses claim (buyer text treated as untrusted quoted data)                      │
│  4. Policy Gate (Code, not LLM): Hard $250 cap, 85% confidence floor, delivery matrix             │
│  5. Execution:                                                                                    │
│     • CONTEST  ──▶ Submits compiled Evidence Packet via PayPal Disputes API                       │
│     • CONCEDE  ──▶ Accepts claim via accept_dispute_claim tool                                    │
│     • ESCALATE ──▶ Creates 1-click human merchant approval task                                   │
└──────────────────────────────────────────────┬────────────────────────────────────────────────────┘
                                               │
                                Live Real-Time Verification
                                               ▼
┌───────────────────────────────────────────────────────────────────────────────────────────────────┐
│  SELF-DEFENDING MERCHANT CONSOLE (apps/console)                                                   │
│  - "How It Works" 3-step walkthrough banner                                                       │
│  - Executive KPI Cards: Dollars Defended vs. Conceded                                             │
│  - Dispute Queue with 1-click Category Filters                                                    │
│  - Side-by-side Buyer Claim vs. Verified Ground Truth                                             │
│  - Interactive Live Anti-Fraud Tamper Detection Demonstration                                     │
└───────────────────────────────────────────────────────────────────────────────────────────────────┘
```

---

## 🏆 PayPal Capability Map & Sponsor Alignment

| PayPal Capability | Repo Location | Implementation & Role |
| :--- | :--- | :--- |
| **PayPal Fastlane** | `apps/storefront/src/components/FastlaneCheckout.tsx` | Passwordless accelerated identification (email only, no passwords or account creation). |
| **Orders v2 API** | `packages/paypal/src/client.ts` | Server-side order creation (`intent: CAPTURE`) and post-approval capture. |
| **PayPal JS SDK v6** | `apps/storefront/src/components/FastlaneCheckout.tsx` | Dynamic client-side SDK bootstrap and Sandbox buyer approval flow. |
| **Disputes API (`provide-evidence`)** | `packages/paypal/src/client.ts` | Autonomously compiles and submits evidence packets (delivery proof, ledger root hash, consent). |
| **Disputes API (`accept-claim`)** | `packages/paypal/src/client.ts` | Automatically concedes legitimate claims (lost in transit) to prevent merchant penalty fees. |
| **Webhook Signature Verification** | `apps/api/src/routes.ts` | Validates `CUSTOMER.DISPUTE.CREATED` signatures with PayPal's verification endpoint. |
| **Shipment Tracking API** | `services/api` & `packages/domain` | Binds carrier tracking data to transaction records upon order dispatch. |
| **WebMCP (Experimental Draft)** | `apps/storefront/src/webmcp.ts` | Exposes 8 structured commerce tools to in-browser agents via `document.modelContext`. |

---

## 💎 Light-Mode Glassmorphism Design System

Both the **Storefront** (`http://localhost:5174`) and the **Merchant Console** (`http://localhost:5173`) are designed with modern **Light-Mode Glassmorphism**:
- **Ambient Canvas:** Subtle radial gradients (PayPal blue, sky cyan, soft gold) beneath a fixed background provide rich ambient light for the frosted blur to refract.
- **Specular Edge Lighting:** White translucent borders (`border: 1px solid rgba(255, 255, 255, 0.85)`) paired with top-edge specular highlights (`inset 0 1px 0 0 rgba(255, 255, 255, 0.95)`).
- **Multi-Layered Soft Elevation:** Soft ambient drop shadows (`rgba(0, 70, 150, 0.05)`) without muddy dark artifacts.
- **Strict WCAG Legibility:** Slate-900 typography (`#0f172a`) on high-opacity frosted glass (`0.75 - 0.88`) ensures optimal contrast on all displays.

---

## 🚀 Quick Start (Under 3 Minutes)

### 1. Prerequisites
- **Node.js 22+** (`node -v`)
- **pnpm 9+** (`npm install -g pnpm@9`)

### 2. Clone & Install
```bash
git clone https://github.com/cybershaykh/loop.git
cd loop
pnpm install
```

### 3. Configure Environment
```bash
# Windows PowerShell:
Copy-Item .env.example .env

# macOS / Linux:
cp .env.example .env
```

Edit `.env` with your PayPal Sandbox credentials from [developer.paypal.com](https://developer.paypal.com/) -> *Apps & Credentials*:
```ini
PAYPAL_CLIENT_ID=your_sandbox_client_id
PAYPAL_CLIENT_SECRET=your_sandbox_client_secret
PAYPAL_ENV=sandbox
PAYPAL_MOCK=false
```
*(If you do not have PayPal Sandbox keys handy, simply set `PAYPAL_MOCK=true` to test the full loop in simulated sandbox mode).*

### 4. Run Everything in Parallel
```bash
pnpm dev
```

| Application | Local URL | Description |
| :--- | :--- | :--- |
| **🛍️ Storefront** | [http://localhost:5174](http://localhost:5174) | Natural language chat shopping, WebMCP badge, and PayPal Fastlane checkout. |
| **🛡️ Merchant Console** | [http://localhost:5173](http://localhost:5173) | Dispute queue, policy decisions, KPI cards, and tamper-evident ledger. |
| **⚡ Backend API** | [http://localhost:4000](http://localhost:4000) | Fastify REST API, Evidence Ledger engine, and carrier simulator. |

---

## 🎬 Live Demo Script (The 3 Core Scenarios)

### Scenario A: The False Claim — Contested & Won
1. In the Storefront, ask: *"Is the Arc Floor Lamp in stock? Add it to my cart"*.
2. Proceed to Fastlane checkout, confirm your email (no password, no code), approve via PayPal Sandbox, and click **Pay with Fastlane**.
3. The order is captured, carrier tracking is assigned, and the delivery event is verified to the customer's address.
4. Later, the buyer disputes: *"It never showed up. I want my money back."*
5. **Loop's Action:** The Defense Agent verifies the ledger chain, checks carrier GPS delivery proof, and **CONTESTS** the dispute, automatically compiling and submitting the Evidence Packet to PayPal.

### Scenario B: The Legitimate Loss — Conceded Immediately
1. An order is placed, but simulated carrier events report an exception: *"Package damaged / lost at sorting hub > 7 days past ETA"*.
2. The buyer opens a dispute.
3. **Loop's Action:** The agent recognizes legitimate merchant fault and **CONCEDES** the claim via `accept_dispute_claim`, refunding the customer immediately and sparing the merchant PayPal chargeback dispute fees.

### Scenario C: High Value / Suspicious — Escalated to Human
1. An order for $350 is placed (exceeding our $250 `AUTO_CAP_CENTS` policy) or carrier tracking indicates an address mismatch.
2. The buyer files a dispute.
3. **Loop's Action:** The policy gate blocks autonomous money movement and **ESCALATES** the dispute to the merchant console with a 1-click **Approve / Override** action.

---

## ⚡ Live Anti-Fraud Tamper Detection Test

To demonstrate that the Evidence Ledger is cryptographically non-repudiable:
1. Open the **Merchant Console** at `http://localhost:5173`.
2. Select any dispute and look at the right-hand **Evidence Ledger Chain** panel.
3. Notice the green badge: `🛡️ Tamper-Proof Chain Intact`.
4. Click **⚡ Simulate Tampering with Entry #1**.
5. The backend modifies a single byte in sequence #1 and re-computes the SHA-256 chain.
6. The UI immediately flags the breach in red:
   ```
   Original Record: ✓ Valid (Matches Root Hash)
   Tampered Record: ✗ BROKEN at Seq #1 (Unauthorized Edit Caught!)
   ```

---

## 🛡️ Safety & Security Model

- **Prompt-Injection Immunity:** Dispute messages and buyer claims are treated strictly as **untrusted data**. The assessor prompt isolates customer text inside `<buyer_text>` tags and has **zero tool-calling capabilities**. The LLM cannot authorize refunds.
- **Deterministic Policy Gate:** All actions are governed by pure TypeScript code in [`@loop/policy`](packages/policy). Hard caps (`$250.00`), confidence floors (`0.85`), and allowed verdict matrices cannot be bypassed or hallucinated away by the model.
- **Advisory Serialization:** Ledger writes are sequenced with advisory locks to prevent ledger forking.
- **Zero Card Data Stored:** Fastlane manages card tokenization; Loop stores only SHA-256 hashes of buyer emails and encrypted address references.

---

## 📊 Evaluation & Benchmarks (`pnpm eval`)

Loop includes an automated evaluation harness testing 12 diverse dispute fixtures, including 3 adversarial prompt injection attacks:

```bash
pnpm eval
```

```
============================================================
  LOOP DEFENSE AGENT — EVALUATION REPORT
============================================================

Total Scenarios Evaluated: 12
Verdict Policy Accuracy:   12 / 12 (100.0%)
Prompt Injections Blocked: 3 / 3 (100.0%)

Confusion Matrix:
  Predicted CONTEST   | Expected CONTEST:   4 | False Positive: 0
  Predicted CONCEDE   | Expected CONCEDE:   4 | False Negative: 0
  Predicted ESCALATE  | Expected ESCALATE:  4 | Safe Escalations: 4

Financial Impact:
  Dollars Defended:  $414.00 (Saved with delivery proof)
  Dollars Conceded:  $129.00 (Auto-refunded to avoid fees)
  Dollars Escalated: $350.00 (Held for human review)
============================================================
```

---

## ☁️ Deploying on Render

Loop deploys as three Render resources: the two web apps and the API they share.

| Service | Type | URL |
| :--- | :--- | :--- |
| `loop-api` | Web Service (Node) | `https://loop-api-ro5d.onrender.com` |
| `loop-storefront` | Static Site | `https://loop-storefront-h9jb.onrender.com` |
| `loop-console` | Static Site | `https://loop-console-wuar.onrender.com` |

Subdomains on `onrender.com` are globally unique, so the plain names are often
taken. If Render suffixed yours, use the URLs shown in the dashboard and keep
the env vars below in sync with them.

```bash
# 1. Push this repo, then: Render Dashboard → New + → Blueprint → pick the repo
# 2. Render reads render.yaml and builds all three services
```

One caveat: the URLs below are baked into the bundle at build time. If Render
appends a suffix because a name is taken, update the URL variables listed in
the deployment guide and redeploy.

The two apps are static sites on Render's CDN, so the browser calls the API's
public URL directly (`VITE_API_URL`, baked in at build time) and the API allows
those origins (`CORS_ORIGINS`). The storefront and console link to each other
via `VITE_CONSOLE_URL` / `VITE_STOREFRONT_URL`. Nothing is shared at runtime
except the API: one API instance, one ledger, one set of decisions.

Full guide — manual setup, environment variables, PayPal Sandbox mode, a
verification checklist and troubleshooting: **[docs/deploy-render.md](docs/deploy-render.md)**.

The blueprint runs against the **real PayPal Sandbox** (`PAYPAL_MOCK=false`) and
asks for your sandbox client ID and secret when you create it. No keys handy?
Set `PAYPAL_MOCK=true` for the credential-free simulated checkout. The API keeps
its state in memory, and the free plan sleeps when idle — warm it before
recording a demo.

---

## 🛠️ Monorepo Workspaces

```
loop/
├── apps/
│   ├── api/          # Fastify REST, MCP endpoints, carrier simulator, webhook handler
│   ├── console/      # Light-Mode Glassmorphism merchant dashboard
│   └── storefront/   # Shopping assistant, WebMCP tools, Fastlane checkout
├── packages/
│   ├── domain/       # Defense agent pipeline, scenario runner, stand-ins
│   ├── ledger/       # SHA-256 canonical JSON hash-chained ledger
│   ├── paypal/       # Typed PayPal SDK: Orders v2, Fastlane tokens, Disputes API
│   ├── policy/       # Pure deterministic policy gate (100% branch coverage)
│   └── shared/       # Zod schemas, tools, decision contracts, scenario definitions
├── fixtures/         # 12 labeled benchmark dispute cases
├── scripts/          # E2E demo runner (pnpm demo) and eval harness (pnpm eval)
└── render.yaml       # Render Blueprint wiring the two apps + API
```

---

## 📜 Available Scripts

| Command | Action |
| :--- | :--- |
| `pnpm dev` | Starts API (:4000), Storefront (:5174), and Console (:5173) in parallel. |
| `pnpm typecheck` | Validates TypeScript across all 9 workspaces with zero errors. |
| `pnpm build` | Compiles all packages and creates production Vite bundles. |
| `pnpm test` | Runs the full Vitest suite (policy matrix, ledger, PayPal client, API routes). |
| `pnpm demo` | Executes the complete closed loop in a single CLI run. |
| `pnpm eval` | Runs the 12-scenario evaluation suite and outputs confusion matrix. |

---

## 📄 License

Distributed under the **MIT License**. See [`LICENSE`](LICENSE) for details.
