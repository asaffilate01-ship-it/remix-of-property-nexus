# Gabley maintenance review and AI routing — 5 December 2026

Baseline: main b7149e80e9a57cf88848010ab312b870234295f0 (PR #39 merged). This batch deliberately reuses the existing work-order estimate mutation rather than representing temporary comparison data as recorded quotes or approvals. No schema or provider configuration is applied.

## Implemented

- Active work-order planning includes a temporary worksheet for up to three manually entered quotations. Labour, materials, other costs and VAT/tax must each be explicitly recorded; a blank is unknown, not zero. Integer-pence totals, maximum cost limits, expiry checking, same-scope acknowledgement, and lowest reviewed total are informational. No inferred VAT, provider selection, instruction or approval. Drafts are in component memory only and discarded on record remount. Copying a total fills the existing estimate editor; its separate Save action retains server-side membership, active-state and version guards. No quote history is persisted.
- Repair appointment editors now use London wall time, consistent with the agency diary. Date changes reject ambiguous or skipped clock times. Work-order planning/state mutations invalidate the related diary and reports. Long property labels wrap.
- Existing portfolio copilot, natural-language search and listing copy share a server-only model request adapter. Unset retains existing Lovable gateway behavior; disabled makes no model calls; gemini requires an explicitly selected model and server-only credential. No cross-vendor fallback or redirected credentials. Public search keeps keyword fallback; existing authorization, rate limits, validation and reviewed-copy save remain. Direct-provider acceptance, DPA, cost, model quality and retention must be checked before enabling. No API call was made in development.

## Competitor / repository review

- [Fixflo quote workflow](https://help.fixflo.com/support/solutions/articles/61000043335-workflow-request-quotations): line-item costs, expiry, comparison, separate landlord approval and awarded work, invoice and evidence. [Arthur quote cycle](https://support.arthuronline.co.uk/support/solutions/articles/202000052220-the-quote-cycle-from-tenant-to-manager-to-contractor-to-owner): tenant -> manager -> contractor -> owner -> instruction. This implementation covers only manual pre-approval estimate review.
- [Gemini compatibility API](https://ai.google.dev/gemini-api/docs/openai): fixed authenticated REST chat-completions endpoint, function calling; test tool-call and JSON support with the specific configured model.
- [MCP TypeScript SDK](https://github.com/modelcontextprotocol/typescript-sdk), [per-tool scopes](https://github.com/modelcontextprotocol/typescript-sdk/tree/main/examples/scoped-tools), [Vercel AI SDK](https://github.com/vercel/ai): tool-level authorization, bounded typed tools and approval gates. Do not install demo auth or broadly expose production credentials. Current Gabley AI remains read-only/draft-first, no MCP server or autonomous actions added.
- [Supabase RLS](https://supabase.com/docs/guides/database/postgres/row-level-security): authorization must cover direct data API and storage, not only UI or server route.

## Prioritised remaining work

P0 — test production RLS, agency/branch ownership and current-contact access, stale writes, live scheduler and deployed SHA. Do not weaken dependency-review checks; fix repository permissions. Existing quote/approval schema absent in generated types and a local database/migration runner unavailable.

P1 — implement versioned quote requests, contractor submissions/revisions, scoped quote visibility, owner approvals tied to exact revisions, separate award and instruction receipts, invoice document access and accounting reconciliation. Use transactions, unique constraints, explicit RLS/grants, audit records, and concurrency/negative tests; do not store formal approvals as notes or cost amounts. Stage and verify a new migration before enabling.

P2 — add read-only MCP tools with verified user and agency scope, field minimization and OAuth checks; distinguish read and write capabilities. Bind action proposals to records, versions, expiry, approvals and idempotency. Validate prompt-injection and model responses; no autonomous financial, legal or safety decisions.

P3 — verify 320/375/430 px mobile (labels, input keyboard, 44px actions, no horizontal page overflow), 768/1024 px tablet, 1280/1440 px desktop, reduced motion, keyboard/screen reader, error recovery, and stale record handling. Actual browser/native devices, live credentials, production data and database policy tests remain unverified.

No Lovable build credits, dependency changes, live appointments, invoices, database migrations or external AI requests in this source batch.
