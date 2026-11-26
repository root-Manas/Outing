# Docs Index

- [Active app and release status](CURRENT_STATE.md) covers the current code paths, archived prototype and outstanding release checks.

- `API_REFERENCE.md` - authoritative API contracts (Auth, RPC, Edge Function, DB write contracts), payloads, and error semantics.
- `FLOW_AUDIT.md` - CTA-by-CTA backend parity status and request reduction findings.
- `DEVELOPER_GUIDE.md` - architecture, security posture, scale and query optimization strategy, and operational runbook.
- [Android release guide](ANDROID_RELEASE.md) covers public downloads and manual signing.
- Historical `ENVIRONMENT_STRATEGY.md` - isolated dev/staging/prod model, promotion pipeline, required secrets, rollback strategy, and deployment guardrails.
- Historical `SECRETS_CHECKLIST.md` - exact GitHub environment secret names and where each is consumed in workflows.
- `HANDOFF_2026-03-28.md` - full implementation handoff for this session: migrations, seeded data, fixes, known risks, and exact resume plan.
- `DB_ACTUAL_SCHEMA.md` - generated snapshot of the live database schema (tables, columns, policies, indexes, RPC presence/missing).
- `DB_LIVE_AUDIT_2026-03-30.md` - live audit findings from remote DB queries, including system-table guidance (`instance_id`, SSO state).
- `DB_OVERHAUL_STATUS_2026-03-30.md` - implemented vs pending status for the database hardening roadmap.
- `FRIDAY_GO_NO_GO_QA_MATRIX.md` - multi-user release QA matrix for chat, posts/comments, outing visibility, and profile discovery.
- `QA_RUN_REPORT_2026-03-30.md` - automated QA run output for March 30, 2026 (pass/blockers).
- `RELEASE_GATE_CHECKLIST.md` - pass/fail release gate with rollback steps.
- `LOAD_TEST_PLAN.md` - lightweight load plan with concrete RPC targets.
