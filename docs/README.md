# Docs Index

- [Active app and release status](CURRENT_STATE.md) covers the current code paths, archived prototype and outstanding release checks.

## Active Docs

- `API_REFERENCE.md` - authoritative API contracts (Auth, RPC, Edge Function, DB write contracts), payloads, and error semantics.
- `DEVELOPER_GUIDE.md` - architecture, security posture, scale and query optimization strategy, and operational runbook.
- `ENVIRONMENT_STRATEGY.md` - isolated dev/staging/prod model, promotion pipeline, required secrets, rollback strategy, and deployment guardrails.
- `SECRETS_CHECKLIST.md` - exact GitHub environment secret names and where each is consumed in workflows.
- `DB_ACTUAL_SCHEMA.md` - generated snapshot of the live database schema (tables, columns, policies, indexes, RPC presence/missing).
- `DB_KEEPALIVE.md` - database keepalive configuration and operational notes.
- `RELEASE_GATE_CHECKLIST.md` - pass/fail release gate with rollback steps.
- `LOAD_TEST_PLAN.md` - lightweight load plan with concrete RPC targets.

## Archived Docs

Historical/informational reports have been moved out of the repository to `../outing-rn-docs-archive/`:

- `HANDOFF_2026-03-28.md` - full implementation handoff for the March 28, 2026 session: migrations, seeded data, fixes, known risks, and resume plan.
- `DB_LIVE_AUDIT_2026-03-30.md` - live audit findings from remote DB queries, including system-table guidance (`instance_id`, SSO state).
- `DB_OVERHAUL_STATUS_2026-03-30.md` - implemented vs pending status for the database hardening roadmap.
- `FRIDAY_GO_NO_GO_QA_MATRIX.md` - multi-user release QA matrix for chat, posts/comments, outing visibility, and profile discovery.
- `QA_RUN_REPORT_2026-03-30.md` - automated QA run output for March 30, 2026 (pass/blockers).
- `FLOW_AUDIT.md` - CTA-by-CTA backend parity status and request reduction findings.
