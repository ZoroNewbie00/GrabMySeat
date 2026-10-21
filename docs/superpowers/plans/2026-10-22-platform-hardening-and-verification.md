# Platform Hardening and Verification Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the current GrabMySeat feature set reproducible, internally consistent, observable, and safer to operate without changing the database authority model.

**Architecture:** Keep MySQL authoritative for pricing, locking, grants, and invariants. Improve the repository around it with clean documentation, automated CI checks, explicit development-only boundaries, API contract documentation, and measurable analytics performance checks. Live database replay remains an environment-gated verification step rather than being faked locally.

**Tech Stack:** Go 1.26, Gin, React 18/Create React App, MySQL 8, Kafka, Docker Compose, GitHub Actions, shell scripts.

**Spec:** Existing project guidance in `CLAUDE.md`, `apps/api/CLAUDE.md`, `db/CLAUDE.md`, and `docs/LOCAL_INFRASTRUCTURE.md`.

## Global Constraints

- MySQL remains the source of truth for booking, pricing, seat state, and authorization.
- Do not add an ORM or bypass prepared statements.
- Do not weaken migration guardrails or privilege separation.
- Do not claim live database verification without running it against MySQL.
- Preserve the current working-tree changes and avoid unrelated refactors.

---

### Task 1: Align repository documentation and verification status

**Files:**
- Modify: `CLAUDE.md`
- Modify: `README.md`
- Modify: `apps/api/CLAUDE.md`
- Modify: `db/CLAUDE.md`
- Modify: `docs/LOAD_TESTING_AND_INTEGRITY_REPORT.md`

- [ ] **Step 1: Replace stale backend/frontend paths and toolchain claims**
- [ ] **Step 2: Add a verified-versus-unverified status table**
- [ ] **Step 3: Document the occupancy latency finding and SSE expiry limitation**
- [ ] **Step 4: Run link/path consistency searches**

### Task 2: Add CI for application and database guardrails

**Files:**
- Create: `.github/workflows/ci.yml`
- Create: `.github/workflows/database-integration.yml`
- Modify: `README.md`

- [ ] **Step 1: Add frontend build/test and Go format/vet/build/test jobs**
- [ ] **Step 2: Add SQL guardrail and shell syntax checks**
- [ ] **Step 3: Add an opt-in MySQL integration job using repository scripts**
- [ ] **Step 4: Document required secrets and the intentionally gated live job**

### Task 3: Add an explicit API contract

**Files:**
- Create: `docs/openapi.yaml`
- Modify: `apps/api/README.md`
- Modify: `README.md`

- [ ] **Step 1: Describe health, auth, catalogue, seat, booking, SSE, and admin routes**
- [ ] **Step 2: Define the shared error envelope and security schemes**
- [ ] **Step 3: Document the contract as intentionally hand-maintained**
- [ ] **Step 4: Validate YAML syntax with an available parser or a focused structural check**

### Task 4: Harden development-only endpoints and production configuration

**Files:**
- Modify: `apps/api/internal/handlers/router.go`
- Modify: `apps/api/internal/config/config.go`
- Modify: `apps/api/internal/config/config_test.go`
- Modify: `apps/api/README.md`

- [ ] **Step 1: Add a production guard for development/test routes**
- [ ] **Step 2: Add tests proving production configuration cannot expose them**
- [ ] **Step 3: Document the development-only boundary**

### Task 5: Add measurable analytics performance regression coverage

**Files:**
- Modify: `scripts/run_load_test_and_mock.mjs`
- Modify: `docs/LOAD_TESTING_AND_INTEGRITY_REPORT.md`
- Modify: `README.md`

- [ ] **Step 1: Add configurable latency thresholds**
- [ ] **Step 2: Fail the harness when a required endpoint exceeds its threshold**
- [ ] **Step 3: Mark occupancy as a known baseline failure until the query is optimized**
- [ ] **Step 4: Document the EXPLAIN/summary-table optimization path**

### Task 6: Expand frontend accessibility and loading-state tests

**Files:**
- Modify: `apps/web/src/components/Loader/Skeleton.test.jsx`
- Create: `apps/web/src/components/Loader/Skeleton.accessibility.test.jsx`
- Modify: `apps/web/package.json`

- [ ] **Step 1: Add zero-count and custom-label coverage**
- [ ] **Step 2: Add accessible-name and busy-state assertions**
- [ ] **Step 3: Add an accessibility test dependency only if the existing test setup supports it**
- [ ] **Step 4: Run the focused frontend tests**

### Task 7: Run local verification and report environment-gated gaps

**Files:**
- No source changes unless verification exposes a regression.

- [ ] **Step 1: Run Go format, vet, build, and tests**
- [ ] **Step 2: Run frontend tests and build**
- [ ] **Step 3: Run SQL guardrail tests and shell syntax checks**
- [ ] **Step 4: Run database replay only when Docker/MySQL is available**
- [ ] **Step 5: Record exact results without overstating unverified paths**
