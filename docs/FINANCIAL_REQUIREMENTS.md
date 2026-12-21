# Financial and resource requirements

## Stage A

No domain, hosting plan, D1 resource, R2 bucket, provider credential, payment method or public DNS was purchased or activated. Local Node testing and Worker logic tests used no paid service.

## Cloudflare Worker constraints (checked 2026-12-18)

Cloudflare's published Workers limits currently list the Free plan at 100,000 requests/day and 10 ms CPU time per HTTP request; Paid lists no request cap and up to five minutes CPU (with a default configured duration lower than the maximum). Both list 128 MB memory. Cloudflare notes requests doing SSR/auth or parsing large payloads can reach 10–20 ms. This matters for the Access/JWT/crypto/HTML path: staging CPU measurements must decide whether Free is reliable enough. Do not promise this dynamic site will remain below 10 ms before measuring it.

Official source: https://developers.cloudflare.com/workers/platform/limits/

## D1 and recovery

D1 is the production relational store. Check the live pricing page when activating because quotas and billing can change:

- https://developers.cloudflare.com/d1/platform/pricing/
- https://developers.cloudflare.com/d1/reference/time-travel/

D1 Time Travel is documented as always on, with point-in-time recovery to any minute within 7 days on Workers Free and 30 days on Workers Paid. Time Travel restores a database state; it does not remove the need to export and test restore into a separate database.

## R2

R2 is intentionally not configured for the first Worker release because the production submission flow does not accept original documents. Add R2 only alongside a verified scan/quarantine/retrieval workflow. Check current R2 storage, Class A/B operations, egress and free-tier limits before enabling. Official pricing: https://developers.cloudflare.com/r2/pricing/

## Email

Resend is the selected first integration because the code uses its HTTP API and stable idempotency key. No plan or sender domain is activated. Check current free-tier and paid billing before use: https://resend.com/pricing. The provider can restrict sending until a domain is verified.

## Expected launch cost categories

- Domain purchase and annual renewal.
- Cloudflare plan if Worker CPU or request volume requires Paid.
- Optional D1/R2 usage beyond current free allowances.
- Resend if mail volume requires a paid plan.
- Optional independent backup/monitoring if platform recovery does not meet the project's target.

No exact total is asserted: provider pricing, currency/payment support from Ethiopia and tax/renewal charges must be checked at activation. Set a monthly spending ceiling before enabling paid resources.
