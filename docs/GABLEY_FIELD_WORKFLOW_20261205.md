# Gabley field workflow and search follow-up — 5 December 2026

Baseline: merged PR #38, 03a639c3ac91cb4ba401c6ac44ab6057559cb521. This change adds UK wall-clock appointment editing independent of device location, rejects ambiguous/nonexistent DST times, preserves the exact existing appointment instant on duration-only edits, and provides an individual active viewing ICS export for authorised editors. The file has a stable opaque event UID, UTC timestamps, explicit tentative/confirmed status and private classification; no applicant name, email, phone, address, notes, invitation or external calendar connection. Import is a snapshot, not synchronization. No external network requests or new dependencies.

Workspace search: property search covers title/address/city with existing RLS and role resource checks, and available record results survive a failed independent resource request. Remote hits are not filtered out by the client command widget. Result descriptions wrap on smaller screens. Error and pending states are shown explicitly. This is a bounded search, not a complete full-text index.

## Competitor and open-source references

- [Reapit Go](https://www.reapit.com/platform/reapit-go): mobile diary, viewing feedback, linked records and office sync. Next: explicit calendar sync consent and conflict handling, not just file export.
- [Fixflo quote workflow](https://help.fixflo.com/support/solutions/articles/61000043335-workflow-request-quotations) and [landlord review](https://landlord-help.fixflo.com/support/solutions/articles/61000272500-landlord-guide): request/compare quotes, record independent approvals, award work, record invoice and closure. Gabley currently has assignment, planning, estimates, actual costs, notes and operational reporting, not an approved quote/invoice lifecycle.
- [MCP TypeScript SDK](https://github.com/modelcontextprotocol/typescript-sdk) and [Vercel AI SDK](https://github.com/vercel/ai): evaluate scoped read-only property/diary tools, server-side OAuth, provider-neutral model adapters and explicit human approval for writes. No new provider credentials, SDK or agent execution is enabled.
- [RFC 5545](https://datatracker.ietf.org/doc/html/rfc5545): interoperable calendar format; no live calendar sync or invitation claims.

## Priorities and verification

1. P0: production RLS, legacy RPC access, branch/agency isolation, scheduler and deployed commit smoke. Dependency graph permission remains a GitHub configuration issue.
2. P1: transactional quotes and revisions, landlord approval, awarded contractor, cost/invoice evidence, separate payment reconciliation; verify concurrency and audit events. Do not store approvals as free-text notes.
3. P2: agency calendar provider consent, event identity, update/cancel receipts and notification opt-in; mobile offline queue and native device tests.
4. P3: AI action proposals tied to tenant/agency scope and evidence, model evaluation, human approval, idempotency, redacted logs; no autonomous financial, legal or tenancy decisions.
5. Test 320/375/430px phones, 768/1024px tablets and 1280/1440px desktops; check keyboard, screen readers, focus, download handling on iOS/Android and import into actual calendars. Unit tests cover UK clock changes and calendar privacy; live browser/native acceptance and production data not exercised in this batch.

No live data, schema, credentials, provider integrations, or deployment settings changed.
