---
id: cloudflare-workers
name: Cloudflare Workers safety and reliability
paths:
  - "workers/**/*"
---
- Verify authentication/signature validation on incoming requests and WebSocket upgrades before accessing Durable Objects, R2, or KV bindings.
- Check error handling and status codes so internal stack traces or binding details are not leaked in responses.
- Verify `wrangler.jsonc` changes do not expose secrets or misconfigure bindings/routes.
