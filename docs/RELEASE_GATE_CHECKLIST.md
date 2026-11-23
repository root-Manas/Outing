# Release Gate Checklist

Use this checklist immediately before promoting a build.

## Go/No-Go Criteria

- Go only if every hard gate is `Pass`.
- Any `Fail` on privacy, auth, chat, posting, or outing visibility is a stop.
- If a failure is reproducible twice, treat it as release-blocking.

## Checklist

| Gate | Pass criteria | Fail criteria | Status |
|---|---|---|---|
| Build | App builds cleanly for target platform(s) | Build error, missing env, broken signing, or failed packaging |  |
| Auth | Login, logout, and session restore work | Stale session loop, invalid JWT handling broken, or account lockout |  |
| Bootstrap | Home state loads without retries or empty shell | Crash, blank screen, repeated bootstrap failure |  |
| Chat | Direct chat create/send/read works | Message not delivered, duplicate conversation, or unread state wrong |  |
| Posts/comments | Create post and add comment both work | Post/comment write fails or content disappears after refresh |  |
| Outings visibility | Public/private outing visibility matches policy | Private outing leaks or public outing is hidden incorrectly |  |
| Profile discovery | Search and profile open work | Search returns empty on known users or private fields leak |  |
| Data integrity | Refresh does not lose recently written data | Data mismatch after sync or stale local overwrite |  |
| Performance | Key RPCs respond within target thresholds | Timeouts, repeated >1s latency on core flows, or server errors |  |
| Monitoring | Logs and alerts are readable during test | Missing logs, noisy false positives, or no rollback signal |  |

## Required Evidence Before Go
- One successful login/logout cycle.
- One successful chat send/read cycle.
- One successful post/comment cycle.
- One outing visibility check for public and private content.
- One profile discovery search and open.
- No unresolved `Fail` items above.

## Rollback Steps

If a release fails after promotion:

1. Stop rollout immediately.
2. Disable the new release path or revert the deployment artifact.
3. Confirm users are back on the last known good version.
4. Verify auth, bootstrap, feed, chat, and discovery flows on the rolled-back version.
5. Clear or pin the bad release in incident notes so it is not re-promoted.
6. If data migration was included, do not rerun it until reverse compatibility is confirmed.

## Rollback Decision Triggers
- Authentication regression
- Private data exposure
- Broken chat writes or reads
- Outing visibility mismatch
- Repeatable crash on startup or bootstrap
