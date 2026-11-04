# Single-stage transactions Implementation Plan

> **For agentic workers:** Use superpowers:executing-plans and test-driven-development. Existing approved design is the 2026-10-28 engineering transaction report and the user's instruction to implement its first single-stage release. No new approval gate.

**Goal:** Ship authenticated contract confirmation, payment capability gating, formal deliveries, acceptance, refund/dispute handling, protected evidence and operator review; never simulate real funds.
**Architecture:** Keep existing frontend and business JSON data intact. Introduce an isolated ACID transaction database and private evidence store. Payment-provider execution is explicitly out of scope until signup, as clarified by the user; durable state interfaces cannot manufacture funding.
**Tech Stack:** Node 24 built-ins, node:sqlite WAL/FULL, native JS/CSS; payment capability disabled with no provider override.
**Spec:** docs/business/2026-10-28-工程交付与资金结算/觅解AI_工程交付与资金结算技术报告.md in live project.

## Global Constraints
- Preserve production users, tasks, rooms, messages, existing orders and SMTP; never copy candidate databases to production.
- No fake payment, bypass webhook, manual paid flag, or live synthetic accounts.
- Contract price/terms/version accepted by both parties; only verified provider responses change financial facts.
- Before actual merchant credentials and HTTPS are configured, contracts are usable but payment is visibly unavailable; work cannot start as if funded.
- Backend authority, integer fen, idempotency, object permissions, origin checks; immutable events and delivery files survive task deletion.
- Single instance SQLite is an implementation choice; multiple hosts require PostgreSQL migration, documented explicitly.
- Default platform fee is zero; do not silently turn an old demonstration 8% into a live commercial fee.

## Review Focus
Unfunded work progression; concurrent refund versus settlement; forged/replayed/mismatched payment facts; unauthorized file access; restart or deleted task losing evidence.

### Task 1: Transaction database and contract domain
- [x] RED: tests for immutable terms/hash, both-party acceptance, money validation, permissions and idempotency.
- [x] GREEN: WAL/FULL schema, domain state guards, event journal, transaction helper and protected delivery metadata.

### Task 2: Payment capability boundary and durable financial model
- [x] RED: unconfigured provider denies payments and notifications; duplicate/mismatched facts and financial state guards are tested in isolated databases. Signing and actual recovery workers are deferred under the explicit user clarification.
- [x] GREEN: unconfigured payment capability fails closed; durable financial state and journal interfaces are tested with isolated facts. No production adapter or callback injection; full signing, jobs and reconciliation are next-phase provider integration.

### Task 3: API integration and legacy protection
- [x] RED: authenticated real contract flow, Origin/IDOR, legacy advance blocked, protected task deletion, private evidence, refunds and staff review.
- [x] GREEN: transaction endpoints before legacy routes; read-only legacy history; no JSON business migration.

### Task 4: User workspace
- [x] RED: XSS/roles/status/capability and fake-payment absence rendering tests.
- [x] GREEN: order centre and responsive project workspace; new contract from chat, structured terms, acceptance, evidence files, delivery/revisions, actual payment status, refund and dispute; operator desk.

### Task 5: Verification and release
- [x] Build and run full tests; browser two roles and six widths with isolated fixtures, actual file download, empty/unconfigured payments and review flows.
- [x] Fresh whole-change reviewer, fix material findings with RED→GREEN.
- [x] Backup live code/data, coordinate timers, deploy whitelist and dist, restore timer, verify live no synthetic writes.
- [x] Report shipped capability and specific external prerequisites for real funds honestly.
